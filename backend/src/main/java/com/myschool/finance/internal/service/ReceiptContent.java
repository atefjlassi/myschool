package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.OpeningBalances;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.student.FamilyChild;
import com.myschool.student.PersonNames;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.json.JsonMapper;

/**
 * What the receipt says, frozen when the payment is saved (F-105 AC-44, AC-46, AC-48, ADR-0019 point 5): both languages
 * side by side, with the id of everything that has a name, so that a missing one can be added later (AC-52). The number
 * is beside it, in {@code receipt}. Amounts are text with 3 decimals. The layout, the amount in words and "sous réserve
 * d'encaissement" are made at print. Never change a published shape: add a version.
 *
 * <p>Holds names of adults and minors: never logged.
 *
 * @param recordedOn the day in Tunisia
 * @param credit what paid no installment that day
 */
record ReceiptContent(
        School establishment,
        Organization organization,
        String yearLabel,
        Payer payer,
        LocalDate paymentDate,
        LocalDate recordedOn,
        String total,
        List<Means> means,
        List<Child> children,
        String credit,
        Person receivedBy) {

    static final short VERSION = 1;

    private static final JsonMapper JSON = JsonMapper.builder().build();

    record School(
            UUID id,
            String nameFr,
            @Nullable String nameAr,
            @Nullable String addressFr,
            @Nullable String addressAr,
            @Nullable String phone) {}

    /** @param taxId null = the line is not printed (AC-51) */
    record Organization(
            UUID id,
            String legalNameFr,
            @Nullable String legalNameAr,
            @Nullable String taxId) {}

    record Payer(
            UUID guardianId,
            @Nullable String lastNameFr,
            @Nullable String firstNameFr,
            @Nullable String lastNameAr,
            @Nullable String firstNameAr) {}

    /** @param lineNo finds the means again: "Rejeté" and "Rendu" are read at each print (AC-50) */
    record Means(
            int lineNo,
            String method,
            String amount,
            @Nullable String bank,
            @Nullable String number,
            @Nullable LocalDate date,
            @Nullable String holderName) {}

    record Child(
            UUID studentId,
            String matricule,
            @Nullable String lastNameFr,
            @Nullable String firstNameFr,
            @Nullable String lastNameAr,
            @Nullable String firstNameAr,
            List<FeeLine> lines) {}

    /**
     * One line of the paper: one installment, or months in a row of the same fee and amount (AC-46).
     *
     * @param feeId null for an opening balance (F-110)
     * @param firstPeriod period key, equal to {@code lastPeriod} for one installment
     * @param periods how many installments
     * @param amount of one period
     * @param total of the line
     * @param installmentAmount what each installment costs when only a part is paid, else null
     */
    record FeeLine(
            @Nullable UUID feeId,
            String kind,
            String yearLabel,
            String nameFr,
            @Nullable String nameAr,
            String firstPeriod,
            String lastPeriod,
            int periods,
            String amount,
            String total,
            @Nullable String installmentAmount) {}

    /** @param displayName staff have one name, not two */
    record Person(UUID userId, @Nullable String displayName) {}

    String toJson() {
        return JSON.writeValueAsString(this);
    }

    static ReceiptContent fromJson(String json) {
        return JSON.readValue(json, ReceiptContent.class);
    }

    /** By matricule, then fee, then period. {@code lines}: what the user saw, one per installment. */
    static List<Child> children(List<Line> lines, Map<UUID, AccountRow> rows, List<FamilyChild> students) {
        record Paid(AccountRow row, BigDecimal amount) {}
        Comparator<AccountRow> order = Comparator.comparing(
                        (AccountRow row) -> row.installment().feeOrder())
                .thenComparing(row -> row.installment().startDate())
                .thenComparing(AccountRow::id);
        List<Child> children = new ArrayList<>();
        for (FamilyChild student : students) {
            List<Paid> paid = lines.stream()
                    .map(line -> new Paid(rows.get(line.installmentId()), line.amount()))
                    .filter(item -> item.row().installment().studentId().equals(student.id()))
                    .sorted(Comparator.comparing(Paid::row, order))
                    .toList();
            if (paid.isEmpty()) {
                continue;
            }
            List<FeeLine> printed = new ArrayList<>();
            for (Paid item : paid) {
                FeeLine line = line(item.row(), item.amount());
                Optional<FeeLine> longer = printed.isEmpty() ? Optional.empty() : joined(printed.getLast(), line);
                longer.ifPresent(l -> printed.removeLast());
                printed.add(longer.orElse(line));
            }
            PersonNames names = student.names();
            children.add(new Child(
                    student.id(),
                    student.matricule(),
                    names.lastNameFr(),
                    names.firstNameFr(),
                    names.lastNameAr(),
                    names.firstNameAr(),
                    printed));
        }
        return children;
    }

    private static FeeLine line(AccountRow row, BigDecimal amount) {
        var installment = row.installment();
        String paid = FeePlanViews.money(amount);
        return new FeeLine(
                installment.feeId(),
                installment.opening()
                        ? OpeningBalances.KIND
                        : installment.kind().name(),
                row.year().label(),
                installment.feeNameFr(),
                installment.feeNameAr(),
                installment.periodKey(),
                installment.periodKey(),
                1,
                paid,
                paid,
                amount.compareTo(installment.amount()) < 0 ? FeePlanViews.money(installment.amount()) : null);
    }

    /** The two as one line when {@code next} is the month after, same fee, amount and part. */
    private static Optional<FeeLine> joined(FeeLine line, FeeLine next) {
        Optional<YearMonth> last = FeePeriods.parse(line.lastPeriod());
        boolean joins = last.isPresent()
                && FeePeriods.parse(next.firstPeriod())
                        .filter(last.get().plusMonths(1)::equals)
                        .isPresent()
                && java.util.Objects.equals(line.feeId(), next.feeId())
                && line.amount().equals(next.amount())
                && java.util.Objects.equals(line.installmentAmount(), next.installmentAmount());
        return joins
                ? Optional.of(new FeeLine(
                        line.feeId(),
                        line.kind(),
                        line.yearLabel(),
                        line.nameFr(),
                        line.nameAr(),
                        line.firstPeriod(),
                        next.lastPeriod(),
                        line.periods() + 1,
                        line.amount(),
                        FeePlanViews.money(new BigDecimal(line.total()).add(new BigDecimal(next.amount()))),
                        line.installmentAmount()))
                : Optional.empty();
    }

    @Override
    public String toString() {
        return "ReceiptContent[redacted]";
    }
}
