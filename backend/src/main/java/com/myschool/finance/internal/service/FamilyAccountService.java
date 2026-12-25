package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.AccountFamily;
import com.myschool.api.model.FamilyAccount;
import com.myschool.api.model.FamilyAccountAction;
import com.myschool.api.model.FamilyAccountItem;
import com.myschool.api.model.FamilyAccountPage;
import com.myschool.api.model.PageMetadata;
import com.myschool.api.model.ProposedLine;
import com.myschool.api.model.ProposedMeans;
import com.myschool.api.model.ReceiptWarning;
import com.myschool.api.model.SharingLine;
import com.myschool.api.model.SharingProposal;
import com.myschool.api.model.SharingProposalRequest;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.service.FamilyAccounts.Account;
import com.myschool.finance.internal.service.FamilyMoney.Given;
import com.myschool.finance.internal.service.SharingChecks.Typed;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.finance.internal.service.SharingPlanner.Money;
import com.myschool.finance.internal.service.SharingPlanner.Share;
import com.myschool.platform.DocumentHeader;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.student.FamilyChild;
import com.myschool.student.FamilySearchPage;
import com.myschool.student.PeopleSearchResult;
import com.myschool.student.RunningEnrollment;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** What a family owes to one establishment, and the proposal of a sharing (F-105 AC-2, AC-7). Read only. */
@Service
@RequiredArgsConstructor
public class FamilyAccountService {

    private final FamilyAccounts accounts;
    private final AccountViews views;
    private final SharingChecks checks;
    private final PaymentDates dates;
    private final FeePlanService plans;
    private final StudentFeeEngine engine;
    private final FeePlanViews planViews;
    private final AllocationStore allocations;
    private final InstallmentStore installments;
    private final EstablishmentAccess access;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final EstablishmentApi establishmentApi;
    private final Transactions transactions;

    // ------------------------------------------------------------------------------------- read

    /** AC-2: families of the establishment, and those that left it with something due or a credit. */
    public FamilyAccountPage search(UUID establishmentId, String q, int page, int size) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            // the names first: "has something here" is asked for the families found only, and only when it can matter
            PeopleSearchResult named = studentApi.searchPeople(q);
            Set<UUID> candidates = new HashSet<>(named.familyIds());
            named.students().forEach(student -> candidates.add(student.familyId()));
            Map<UUID, List<FamilyChild>> children =
                    studentApi.childrenOf(candidates).stream().collect(Collectors.groupingBy(FamilyChild::familyId));
            // a family whose children are all here is found without it
            candidates.removeIf(family -> children.containsKey(family)
                    && children.get(family).stream()
                            .allMatch(child -> child.establishmentId().equals(establishmentId)));
            Set<UUID> withCredit = allocations.familiesWithCredit(establishmentId, candidates);
            Set<UUID> students = new HashSet<>(
                    allocations.studentsOwing(establishmentId, elsewhere(children, candidates, establishmentId)));
            // a family found by its credit is also found by the name of the children it paid for
            students.addAll(installments.charged(establishmentId, elsewhere(children, withCredit, establishmentId)));
            FamilySearchPage found = studentApi.searchFamilies(q, establishmentId, students, withCredit, page, size);
            Map<UUID, Account> loaded = accounts.load(establishmentId, found.familyIds());
            Map<UUID, AccountFamily> families = views.families(loaded.values());
            return new FamilyAccountPage()
                    .content(loaded.values().stream()
                            .map(account -> new FamilyAccountItem()
                                    .family(families.get(account.familyId()))
                                    .guardians(AccountViews.guardians(account))
                                    .left(FeePlanViews.money(
                                            account.money().balance().left()))
                                    .credit(FeePlanViews.money(
                                            account.money().balance().credit()))
                                    .former(account.former()))
                            .toList())
                    .page(metadata(page, size, found.total()));
        });
    }

    /** The children of these families who are in another establishment today. */
    private static List<UUID> elsewhere(
            Map<UUID, List<FamilyChild>> children, Set<UUID> familyIds, UUID establishmentId) {
        return familyIds.stream()
                .flatMap(family -> children.getOrDefault(family, List.of()).stream())
                .filter(child -> !child.establishmentId().equals(establishmentId))
                .map(FamilyChild::id)
                .toList();
    }

    public FamilyAccount get(UUID establishmentId, UUID familyId) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            return view(accounts.require(establishmentId, familyId));
        });
    }

    private FamilyAccount view(Account account) {
        UUID establishmentId = account.establishmentId();
        LocalDate today = planViews.today();
        List<AccountRow> open = account.money().open();
        List<FamilyAccountAction> actions = new ArrayList<>(List.of(FamilyAccountAction.RECORD_PAYMENT));
        if (!open.isEmpty() && !account.money().credits().isEmpty()) {
            actions.add(FamilyAccountAction.USE_CREDIT);
        }
        if (access.can(establishmentId, "OWNER", "DIRECTOR")
                && account.money().balance().refundable().signum() > 0) {
            actions.add(FamilyAccountAction.REFUND);
        }
        return new FamilyAccount()
                .family(views.family(account))
                .establishment(views.establishment(establishmentId))
                .guardians(AccountViews.guardians(account))
                .former(account.former())
                .balance(AccountViews.balance(account.money()))
                .dueToday(FeePlanViews.money(account.money().dueToday()))
                .installments(open.stream()
                        .map(row -> AccountViews.installment(row, today))
                        .toList())
                .inactivePlanYears(inactivePlanYears(account))
                .earliestPaymentDate(dates.earliest(establishmentId))
                .receiptWarnings(warnings(
                        establishmentApi.documentHeader(establishmentId).orElseThrow()))
                .allowedActions(actions);
    }

    /** AC-10: enrolled here in a year that has not ended, whose plan is missing or a draft. */
    private List<String> inactivePlanYears(Account account) {
        return studentApi
                .runningEnrollments(
                        account.students().stream().map(FamilyChild::id).toList())
                .stream()
                .filter(enrollment -> enrollment.establishmentId().equals(account.establishmentId()))
                .map(RunningEnrollment::academicYearId)
                .distinct()
                .filter(yearId -> engine.activePlan(account.establishmentId(), yearId, false)
                        .isEmpty())
                .map(yearId -> academic.findYear(yearId).orElseThrow())
                .filter(year -> !planViews.closed(year))
                .map(AcademicYearRef::label)
                .sorted()
                .toList();
    }

    /** AC-51, AC-52: with what is known now. */
    static List<ReceiptWarning> warnings(DocumentHeader header) {
        return Stream.of(
                        header.taxId() == null ? ReceiptWarning.TAX_ID_MISSING : null,
                        header.nameAr() == null ? ReceiptWarning.ARABIC_NAME_MISSING : null)
                .filter(Objects::nonNull)
                .toList();
    }

    // ------------------------------------------------------------------------------------- proposal

    /** AC-7..AC-10: the same calculation as the record of a payment; writes nothing. */
    public SharingProposal propose(UUID establishmentId, UUID familyId, SharingProposalRequest request) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            Account account = accounts.require(establishmentId, familyId);
            List<Method> methods = request.getMeans().stream()
                    .map(means -> Method.valueOf(means.getMethod().name()))
                    .toList();
            List<Money> money = request.getMeans().stream()
                    .map(means -> new Money(
                            !Method.valueOf(means.getMethod().name()).hasStatus(),
                            means.getDate(),
                            FeeAdjustmentService.money(means.getAmount())))
                    .toList();
            PaymentRules.checkAmounts(methods, money.stream().map(Money::amount).toList());
            BigDecimal total = FamilyMoney.sum(money.stream(), Money::amount);
            List<Line> lines;
            if (request.getSharing() == null) {
                lines = SharingPlanner.propose(account.money().open(), total);
            } else {
                List<Typed> typed = request.getSharing().stream()
                        .map(line ->
                                new Typed(line.getInstallmentId(), FeeAdjustmentService.money(line.getAmount()), null))
                        .toList();
                SharingChecks.checkShape(typed, total);
                lines = checks.resolve(account, typed);
            }
            List<Share> shares = SharingPlanner.split(money, lines);
            List<Given> given = IntStream.range(0, money.size())
                    .mapToObj(i -> new Given(methods.get(i), money.get(i).cashed(), shares.get(i)))
                    .toList();
            Map<UUID, AccountRow> rows = account.money().byId();
            BigDecimal shared = SharingPlanner.total(lines);
            LocalDate today = planViews.today();
            return new SharingProposal()
                    .total(FeePlanViews.money(total))
                    .shared(FeePlanViews.money(shared))
                    .credit(FeePlanViews.money(total.subtract(shared)))
                    .lines(lines.stream()
                            .map(line -> new ProposedLine()
                                    .installment(AccountViews.installment(rows.get(line.installmentId()), today))
                                    .amount(FeePlanViews.money(line.amount())))
                            .toList())
                    .means(shares.stream()
                            .map(share -> new ProposedMeans()
                                    .lines(share.lines().stream()
                                            .map(line -> new SharingLine()
                                                    .installmentId(line.installmentId())
                                                    .amount(FeePlanViews.money(line.amount())))
                                            .toList())
                                    .credit(FeePlanViews.money(share.rest())))
                            .toList())
                    .balanceBefore(AccountViews.balance(account.money()))
                    .balanceAfter(AccountViews.balance(account.money().with(given)));
        });
    }

    static PageMetadata metadata(int page, int size, long total) {
        return new PageMetadata().number(page).size(size).totalElements(total).totalPages((int)
                ((total + size - 1) / size));
    }
}
