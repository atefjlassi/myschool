package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.OPENING_BALANCE_FILE_CREATED;
import static com.myschool.finance.FinanceAuditActions.TARGET_ESTABLISHMENT;

import com.myschool.academic.ClassRef;
import com.myschool.api.model.FeeStudentRef;
import com.myschool.api.model.MoneyPerson;
import com.myschool.api.model.OpeningBalanceFileCell;
import com.myschool.api.model.OpeningBalanceFileColumn;
import com.myschool.api.model.OpeningBalanceFileMonth;
import com.myschool.api.model.OpeningBalanceFilePreview;
import com.myschool.api.model.OpeningBalanceFileProblem;
import com.myschool.api.model.OpeningBalanceFileRow;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.OpeningBalanceStore;
import com.myschool.finance.internal.domain.OpeningBalanceStore.Balance;
import com.myschool.finance.internal.domain.OwedInstallment;
import com.myschool.finance.internal.service.OpeningBalanceSheet.Cell;
import com.myschool.finance.internal.service.OpeningBalanceSheet.Line;
import com.myschool.finance.internal.service.OpeningBalanceSheet.RefusedSheetException;
import com.myschool.finance.internal.service.OpeningStarts.Start;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.excel.SheetReader;
import com.myschool.shared.excel.SheetRow;
import com.myschool.shared.excel.UnreadableSheetException;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.text.Collator;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/**
 * The opening balances with an Excel file (F-110 AC-23 to AC-32): the file to fill in, and the calculation of the file
 * sent back. Nothing of it is stored or logged (ADR-0016): the user sends the chosen lines to {@link
 * OpeningBalanceService#save}.
 */
@Service
@RequiredArgsConstructor
public class OpeningBalanceFileService {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);
    private static final int MAX_FILE_NAME = 100;

    private final OpeningStarts starts;
    private final OpeningBalanceStore store;
    private final OpeningBalanceViews views;
    private final InstallmentStore installments;
    private final PaymentGridRows gridRows;
    private final StudentFeeViews studentViews;
    private final FeePlanService plans;
    private final StudentApi studentApi;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;

    // ------------------------------------------------------------------------------------- the file to fill in

    /**
     * AC-23, AC-24, AC-31: by class, then by name.
     *
     * @param schoolClassId null = the whole school
     */
    public byte[] create(UUID establishmentId, @Nullable UUID schoolClassId, boolean arabic) {
        AuditEntry entry = AuditEntry.builder(OPENING_BALANCE_FILE_CREATED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_ESTABLISHMENT, establishmentId)
                .build();
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    plans.requireEstablishment(establishmentId);
                    Start start = starts.require(establishmentId);
                    gridRows.requirePlaces(start.year().id(), null, schoolClassId);
                    List<ClassRef> classes = gridRows.classes(start.year().id());
                    Map<UUID, String> classNames =
                            classes.stream().collect(Collectors.toMap(ClassRef::id, ClassRef::name));
                    List<UUID> order = classes.stream().map(ClassRef::id).toList();
                    Collator byName = Collator.getInstance(arabic ? Locale.forLanguageTag("ar") : Locale.FRENCH);
                    List<EnrolledStudent> students = studentApi
                            .enrolledInYear(start.year().id())
                            .stream()
                            .filter(student -> student.endedOn() == null)
                            .filter(student -> schoolClassId == null || schoolClassId.equals(student.schoolClassId()))
                            .sorted(Comparator.comparing((EnrolledStudent student) -> student.schoolClassId() == null
                                            ? Integer.MAX_VALUE
                                            : order.indexOf(student.schoolClassId()))
                                    .thenComparing(student -> name(student.names(), arabic), byName)
                                    .thenComparing(EnrolledStudent::matricule))
                            .toList();
                    Map<UUID, BigDecimal> prices = monthly(establishmentId, start, students);
                    byte[] file = OpeningBalanceSheet.write(
                            students.stream()
                                    .map(student -> new OpeningBalanceSheet.Student(
                                            student.matricule(),
                                            name(student.names(), arabic),
                                            classNames.get(student.schoolClassId()),
                                            prices.getOrDefault(student.studentId(), ZERO)))
                                    .toList(),
                            months(start),
                            arabic);
                    auditLog.record(entry);
                    return file;
                }));
    }

    /** AC-24: the monthly fees of the first month billed, services and discounts included. */
    private Map<UUID, BigDecimal> monthly(UUID establishmentId, Start start, List<EnrolledStudent> students) {
        String month = FeePlanViews.month(start.firstMonth());
        return installments
                .owed(
                        establishmentId,
                        students.stream().map(EnrolledStudent::studentId).toList())
                .stream()
                .filter(row -> row.periodKey().equals(month))
                .collect(Collectors.toMap(OwedInstallment::studentId, OwedInstallment::amount, BigDecimal::add));
    }

    /** From the first month of the school year to the one before the first month billed. */
    private static List<YearMonth> months(Start start) {
        YearMonth first = YearMonth.from(start.firstMonth());
        return FeePeriods.months(start.year()).stream()
                .filter(month -> month.isBefore(first))
                .toList();
    }

    /** In the language asked, or in the only one there is. */
    private static String name(PersonNames names, boolean arabic) {
        boolean inArabic = names.hasArabic() && (arabic || !names.hasFrench());
        return inArabic
                ? names.lastNameAr() + " " + names.firstNameAr()
                : names.lastNameFr() + " " + names.firstNameFr();
    }

    // ------------------------------------------------------------------------------------- the file sent back

    /** AC-25 to AC-30. */
    public OpeningBalanceFilePreview preview(UUID establishmentId, @Nullable String fileName, byte[] file) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            Start start = starts.require(establishmentId);
            List<Line> lines = read(file, months(start));
            Map<UUID, Balance> balances = store.all(establishmentId);
            List<EnrolledStudent> known = studentApi.enrolledInYear(start.year().id()).stream()
                    .filter(student -> student.endedOn() == null || balances.containsKey(student.studentId()))
                    .toList();
            Map<String, EnrolledStudent> byMatricule =
                    known.stream().collect(Collectors.toMap(student -> key(student.matricule()), Function.identity()));
            Map<UUID, FeeStudentRef> refs = studentViews.refs(known, start.year());
            Function<UUID, MoneyPerson> people = views.people(balances.values());
            Map<String, Integer> times = new HashMap<>();
            lines.forEach(line -> times.merge(key(line.matricule()), 1, Integer::sum));
            return new OpeningBalanceFilePreview()
                    .fileName(fileName(fileName))
                    .firstMonth(FeePlanViews.month(start.firstMonth()))
                    .rows(lines.stream()
                            .map(line -> {
                                EnrolledStudent student = byMatricule.get(key(line.matricule()));
                                Balance balance = student == null ? null : balances.get(student.studentId());
                                return row(line, student, times.get(key(line.matricule())) > 1)
                                        .student(student == null ? null : refs.get(student.studentId()))
                                        .version(balance == null ? null : balance.version())
                                        .current(OpeningBalanceViews.balance(balance, people));
                            })
                            .toList());
        });
    }

    private static List<Line> read(byte[] file, List<YearMonth> months) {
        List<Line> lines;
        try {
            List<SheetRow> rows = SheetReader.readWithErrors(file, OpeningBalanceSheet.MAX_ROWS);
            lines = OpeningBalanceSheet.read(rows, months);
        } catch (UnreadableSheetException e) {
            throw refused(
                    switch (e.reason()) {
                        case NOT_XLSX -> ProblemCodes.IMPORT_NOT_XLSX;
                        case TOO_LARGE -> ProblemCodes.IMPORT_TOO_LARGE;
                        case TOO_MANY_ROWS -> ProblemCodes.IMPORT_TOO_MANY_ROWS;
                    });
        } catch (RefusedSheetException e) {
            throw refused(
                    switch (e.refusal()) {
                        case NOT_THE_FILE -> ProblemCodes.OPENING_BALANCE_NOT_THE_FILE;
                        case OTHER_START -> ProblemCodes.OPENING_BALANCE_OTHER_START;
                    });
        }
        if (lines.isEmpty()) {
            throw refused(ProblemCodes.IMPORT_EMPTY);
        }
        return lines;
    }

    private static FieldValidationException refused(String code) {
        return new FieldValidationException("file", code);
    }

    private OpeningBalanceFileRow row(Line line, @Nullable EnrolledStudent student, boolean twice) {
        List<OpeningBalanceFileProblem> problems = new ArrayList<>();
        if (student == null) {
            problems.add(OpeningBalanceFileProblem.UNKNOWN_STUDENT);
        } else if (!sameName(line.name(), student.names())) {
            problems.add(OpeningBalanceFileProblem.OTHER_NAME);
        }
        if (student != null && twice) {
            problems.add(OpeningBalanceFileProblem.STUDENT_TWICE);
        }
        if (!line.readable()) {
            problems.add(OpeningBalanceFileProblem.AMOUNT);
        }
        OpeningCalculation.Result result = line.readable() && !line.empty() ? line.result() : null;
        return new OpeningBalanceFileRow()
                .line(line.number())
                .matricule(line.matricule())
                .name(line.name())
                .problems(problems)
                .empty(line.empty())
                .monthly(FeePlanViews.money(line.monthly().amount()))
                .months(line.months().entrySet().stream()
                        .map(month -> new OpeningBalanceFileMonth()
                                .month(month.getKey().toString())
                                .counts(month.getValue().counts())
                                .received(FeePlanViews.money(
                                        month.getValue().received().amount()))
                                .unreadable(month.getValue().received().unreadable()))
                        .toList())
                .otherOwed(FeePlanViews.money(line.otherOwed().amount()))
                .paidAhead(FeePlanViews.money(line.paidAhead().amount()))
                .unreadable(Stream.of(
                                unreadable(OpeningBalanceFileColumn.MONTHLY, line.monthly()),
                                unreadable(OpeningBalanceFileColumn.OTHER_OWED, line.otherOwed()),
                                unreadable(OpeningBalanceFileColumn.PAID_AHEAD, line.paidAhead()))
                        .filter(Objects::nonNull)
                        .toList())
                .kind(result == null ? null : OpeningBalanceViews.kind(result.kind()))
                .amount(result == null ? null : FeePlanViews.money(result.amount()));
    }

    /** An empty price is not a price: 0 has to be written. */
    private static @Nullable OpeningBalanceFileCell unreadable(OpeningBalanceFileColumn column, Cell cell) {
        boolean missing = column == OpeningBalanceFileColumn.MONTHLY && !cell.filled();
        return cell.unreadable() == null && !missing
                ? null
                : new OpeningBalanceFileCell().column(column).text(missing ? "" : cell.unreadable());
    }

    /** AC-28: in French or in Arabic, without accents, in any order; an erased name says nothing. */
    private boolean sameName(String written, PersonNames names) {
        return written.isBlank()
                || Stream.of(
                                names.hasFrench() ? names.lastNameFr() + " " + names.firstNameFr() : null,
                                names.hasArabic() ? names.lastNameAr() + " " + names.firstNameAr() : null)
                        .filter(Objects::nonNull)
                        .anyMatch(name -> words(name).equals(words(written)));
    }

    private List<String> words(String name) {
        return Arrays.stream(studentApi.foldName(name).split(" ")).sorted().toList();
    }

    private static String key(String matricule) {
        return matricule.toUpperCase(Locale.ROOT);
    }

    /** The last part of the path, without control characters, never blank. */
    private static String fileName(@Nullable String raw) {
        String name = raw == null ? "" : raw.substring(Math.max(raw.lastIndexOf('/'), raw.lastIndexOf('\\')) + 1);
        name = name.replaceAll("[\\p{Cntrl}\\p{Cf}]", "").strip();
        if (name.isEmpty()) {
            return "soldes.xlsx";
        }
        return name.length() <= MAX_FILE_NAME ? name : name.substring(0, MAX_FILE_NAME);
    }
}
