package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.PaymentMeansInput;
import com.myschool.api.model.PaymentMethod;
import com.myschool.api.model.PaymentRequest;
import com.myschool.api.model.SharingLineInput;
import com.myschool.finance.internal.domain.AllocationStore.Received;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePlanRepository;
import com.myschool.finance.internal.domain.FeePlanStatus;
import com.myschool.finance.internal.domain.OwedInstallment;
import com.myschool.finance.internal.service.AccountRow.SchoolYear;
import com.myschool.finance.internal.service.SharingChecks.Typed;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.student.FamilyChild;
import com.myschool.student.PersonNames;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;

/** F-105: what is checked without data, the dates, and the lines of the receipt. */
class PaymentRulesTest {

    private static final UUID ESTABLISHMENT = UUID.randomUUID();
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

    // ------------------------------------------------------------------------------------- means

    // AC-3, AC-4, AC-5: what each kind needs
    @Test
    void means_missingFields_required() {
        assertThat(errors(() -> PaymentRules.means(List.of(
                        means(PaymentMethod.CHEQUE, "1.000"),
                        means(PaymentMethod.BILL_OF_EXCHANGE, "1.000"),
                        means(PaymentMethod.TRANSFER, "1.000").number("  ")))))
                .containsExactly(
                        "means[0].bank validation.required",
                        "means[0].number validation.required",
                        "means[0].date validation.required",
                        "means[1].date validation.required",
                        "means[2].number validation.required",
                        "means[2].date validation.required");
    }

    // AC-3: cash once, above 0.000, amount only; gap 8: the same cheque twice in one request
    @Test
    void means_wrong_refused() {
        assertThat(errors(() -> PaymentRules.means(
                        List.of(means(PaymentMethod.CASH, "0.000"), means(PaymentMethod.CASH, "1.000")))))
                .containsExactly("means[0].amount validation.invalid", "means[1].method validation.invalid");
        assertThat(errors(() -> PaymentRules.means(
                        List.of(means(PaymentMethod.CASH, "1.000").bank("BIAT")))))
                .containsExactly("means[0].bank validation.invalid");
        assertThat(errors(() ->
                        PaymentRules.means(List.of(cheque("BIAT", "12"), cheque("STB", "12"), cheque(" biat ", "12")))))
                .containsExactly("means[2].number validation.invalid");
        assertThat(errors(() ->
                        PaymentRules.means(List.of(means(PaymentMethod.CASH, "999999999.999"), cheque("BIAT", "1")))))
                .containsExactly("means validation.invalid");
        assertThat(PaymentRules.means(List.of(cheque(" BIAT ", " 12 ")))
                        .getFirst()
                        .bank())
                .isEqualTo("BIAT");
    }

    // AC-8
    @Test
    void sharing_shape() {
        UUID id = UUID.randomUUID();
        assertThat(errors(() ->
                        SharingChecks.checkShape(List.of(typed(id, "1.000"), typed(id, "0.000")), money("9.000"))))
                .containsExactly("sharing[1].installmentId validation.invalid", "sharing[1].amount validation.invalid");
        assertThat(errors(() -> SharingChecks.checkShape(List.of(typed(id, "9.001")), money("9.000"))))
                .containsExactly("sharing payment.sharingMismatch");
        SharingChecks.checkShape(List.of(typed(id, "9.000")), money("9.000"));
        SharingChecks.checkShape(List.of(), money("9.000"));
    }

    // AC-13: the confirmation is not part of the content; everything else is
    @Test
    void hash_sameContent_sameHash() {
        String hash = PaymentRules.hash(ESTABLISHMENT, request());

        assertThat(hash).hasSize(64);
        assertThat(PaymentRules.hash(ESTABLISHMENT, request().confirmPossibleDuplicate(true)))
                .isEqualTo(hash);
        assertThat(List.of(
                        PaymentRules.hash(UUID.randomUUID(), request()),
                        PaymentRules.hash(ESTABLISHMENT, request().paymentDate(TODAY.minusDays(1))),
                        PaymentRules.hash(ESTABLISHMENT, request().payerGuardianId(UUID.randomUUID())),
                        PaymentRules.hash(ESTABLISHMENT, request().means(List.of(cheque("BIAT", "13")))),
                        PaymentRules.hash(ESTABLISHMENT, request().sharing(List.of()))))
                .doesNotContain(hash)
                .doesNotHaveDuplicates();
    }

    // ------------------------------------------------------------------------------------- dates

    // AC-43
    @Test
    void receiptYear_containing_elseLastBegun_elseFirst() {
        AcademicYearRef first = year(2025);
        AcademicYearRef second = year(2026);
        List<AcademicYearRef> years = List.of(second, first);

        assertThat(PaymentDates.receiptYear(years, LocalDate.of(2026, 9, 15))).isEqualTo(second);
        assertThat(PaymentDates.receiptYear(years, LocalDate.of(2026, 6, 30))).isEqualTo(first);
        // summer: the book does not change before the new year begins
        assertThat(PaymentDates.receiptYear(years, LocalDate.of(2026, 9, 14))).isEqualTo(first);
        assertThat(PaymentDates.receiptYear(years, LocalDate.of(2027, 8, 1))).isEqualTo(second);
        assertThat(PaymentDates.receiptYear(years, LocalDate.of(2025, 7, 1))).isEqualTo(first);
        assertThat(catchThrowableOfType(ApiProblemException.class, () -> PaymentDates.receiptYear(List.of(), TODAY))
                        .getCode())
                .isEqualTo("payment.academicYearMissing");
    }

    // AC-11: by role; without an active plan the first day of the current year; never less than 7 days
    @Test
    void earliest_byRole() {
        LocalDate week = TODAY.minusDays(7);

        assertThat(dates(false, List.of(LocalDate.of(2026, 9, 1)), year(2026)).earliest(ESTABLISHMENT))
                .isEqualTo(week);
        assertThat(dates(true, List.of(LocalDate.of(2026, 9, 1), LocalDate.of(2025, 10, 1)), year(2026))
                        .earliest(ESTABLISHMENT))
                .isEqualTo(LocalDate.of(2025, 10, 1));
        assertThat(dates(true, List.of(), year(2026)).earliest(ESTABLISHMENT)).isEqualTo(LocalDate.of(2026, 9, 15));
        assertThat(dates(true, List.of(LocalDate.of(2027, 9, 1)), year(2026)).earliest(ESTABLISHMENT))
                .isEqualTo(week);
        assertThat(dates(true, List.of(), null).earliest(ESTABLISHMENT)).isEqualTo(week);
    }

    private static PaymentDates dates(boolean manager, List<LocalDate> activePlans, AcademicYearRef current) {
        FeePlanRepository plans = mock(FeePlanRepository.class);
        AcademicStructureApi academic = mock(AcademicStructureApi.class);
        EstablishmentAccess access = mock(EstablishmentAccess.class);
        FeePlanViews views = mock(FeePlanViews.class);
        when(views.today()).thenReturn(TODAY);
        when(access.can(eq(ESTABLISHMENT), any(String[].class))).thenReturn(manager);
        when(plans.findByEstablishmentIdAndStatus(ESTABLISHMENT, FeePlanStatus.ACTIVE))
                .thenReturn(activePlans.stream()
                        .map(month -> FeePlan.builder().billingStartMonth(month).build())
                        .toList());
        when(academic.currentYear(ESTABLISHMENT, TODAY)).thenReturn(Optional.ofNullable(current));
        return new PaymentDates(plans, academic, access, views);
    }

    // ------------------------------------------------------------------------------------- receipt

    // AC-46: months in a row, same child, fee and amount; a part, a gap or another amount starts a new line
    @Test
    void receiptLines_monthsInARow_oneLine() {
        FamilyChild child = new FamilyChild(
                UUID.randomUUID(),
                UUID.randomUUID(),
                ESTABLISHMENT,
                "131",
                new PersonNames("Ben Salah", "Meriem", "بن صالح", "مريم"));
        UUID tuition = UUID.randomUUID();
        UUID canteen = UUID.randomUUID();
        List<AccountRow> rows = new ArrayList<>(Stream.of("2026-12", "2027-01", "2027-02", "2027-03", "2027-05")
                .map(month -> row(child, tuition, 1, month, "280.000"))
                .toList());
        rows.add(row(child, canteen, 2, "2027-01", "280.000"));
        rows.add(row(child, UUID.randomUUID(), 0, "ONCE", "150.000"));
        List<Line> lines = new ArrayList<>(
                rows.stream().map(row -> new Line(row.id(), row.amount())).toList());
        // March: only a part
        lines.set(3, new Line(rows.get(3).id(), money("100.000")));

        var children = ReceiptContent.children(
                lines, rows.stream().collect(Collectors.toMap(AccountRow::id, row -> row)), List.of(child));

        assertThat(children).hasSize(1);
        assertThat(children.getFirst().lines())
                .extracting(line -> line.firstPeriod() + ".." + line.lastPeriod() + " " + line.periods() + " x "
                        + line.amount() + " = " + line.total() + " / " + line.installmentAmount())
                .containsExactly(
                        "ONCE..ONCE 1 x 150.000 = 150.000 / null",
                        "2026-12..2027-02 3 x 280.000 = 840.000 / null",
                        "2027-03..2027-03 1 x 100.000 = 100.000 / 280.000",
                        "2027-05..2027-05 1 x 280.000 = 280.000 / null",
                        "2027-01..2027-01 1 x 280.000 = 280.000 / null");
    }

    // ---------------------------------------------------------------------------------- helpers

    private static AccountRow row(FamilyChild child, UUID fee, int order, String period, String amount) {
        LocalDate start = period.equals("ONCE") ? LocalDate.of(2026, 9, 15) : LocalDate.parse(period + "-01");
        return new AccountRow(
                new OwedInstallment(
                        UUID.randomUUID(),
                        child.id(),
                        UUID.randomUUID(),
                        fee,
                        FeeKind.TUITION,
                        order,
                        "Scolarité",
                        null,
                        period,
                        start,
                        start,
                        money(amount)),
                child.matricule(),
                new SchoolYear(UUID.randomUUID(), "2026-2027", false),
                Received.NOTHING);
    }

    private static AcademicYearRef year(int first) {
        return new AcademicYearRef(
                UUID.nameUUIDFromBytes(new byte[] {(byte) first}),
                ESTABLISHMENT,
                first + "-" + (first + 1),
                LocalDate.of(first, 9, 15),
                LocalDate.of(first + 1, 6, 30));
    }

    private static final UUID SOME = UUID.randomUUID();

    private static PaymentRequest request() {
        return new PaymentRequest(
                UUID.randomUUID(),
                SOME,
                SOME,
                TODAY,
                List.of(cheque("BIAT", "12")),
                List.of(new SharingLineInput(SOME, "1.000", "2.000")));
    }

    private static PaymentMeansInput means(PaymentMethod method, String amount) {
        return new PaymentMeansInput().method(method).amount(amount);
    }

    private static PaymentMeansInput cheque(String bank, String number) {
        return means(PaymentMethod.CHEQUE, "1.000").bank(bank).number(number).date(TODAY);
    }

    private static Typed typed(UUID id, String amount) {
        return new Typed(id, money(amount), null);
    }

    private static BigDecimal money(String amount) {
        return new BigDecimal(amount);
    }

    private static List<String> errors(ThrowingCallable call) {
        return catchThrowableOfType(FieldValidationException.class, call).getErrors().stream()
                .map(error -> error.field() + " " + error.code())
                .toList();
    }
}
