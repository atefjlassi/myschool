package com.myschool.finance.internal.service;

import com.myschool.api.model.AccountFamily;
import com.myschool.api.model.AccountGuardian;
import com.myschool.api.model.AccountInstallment;
import com.myschool.api.model.AccountStudent;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.FamilyBalance;
import com.myschool.api.model.GuardianRelationship;
import com.myschool.api.model.InstallmentKind;
import com.myschool.api.model.InstallmentLabel;
import com.myschool.api.model.MoneyPerson;
import com.myschool.finance.internal.domain.OpeningBalances;
import com.myschool.finance.internal.service.FamilyAccounts.Account;
import com.myschool.finance.internal.service.FamilyMoney.Balance;
import com.myschool.identity.StaffDirectory;
import com.myschool.identity.StaffMember;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.student.FamilyChild;
import com.myschool.student.FamilyGuardian;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentApi;
import java.time.LocalDate;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** API views of a family next to an amount (F-105). Names and matricule only, whoever asks (AC-2). */
@Component
@RequiredArgsConstructor
class AccountViews {

    private static final String[] READ = {"OWNER", "DIRECTOR", "SECRETARY", "ACCOUNTANT"};

    private final StudentApi studentApi;
    private final EstablishmentApi establishmentApi;
    private final StaffDirectory staffDirectory;
    private final EstablishmentAccess access;

    EstablishmentRef establishment(UUID establishmentId) {
        return establishmentApi
                .findSummary(establishmentId)
                .map(summary -> new EstablishmentRef()
                        .id(summary.id())
                        .nameFr(summary.nameFr())
                        .nameAr(summary.nameAr()))
                .orElseThrow();
    }

    /** {@code visible = false}: hidden by F-102; the client shows the names of the students and no link. */
    Map<UUID, AccountFamily> families(Collection<Account> accounts) {
        Set<UUID> visible = studentApi.visibleFamilies(
                accounts.stream().map(Account::familyId).toList());
        Map<UUID, AccountFamily> families = new HashMap<>();
        for (Account account : accounts) {
            PersonNames primary = account.guardians().stream()
                    .filter(FamilyGuardian::primary)
                    .findFirst()
                    .map(FamilyGuardian::names)
                    .orElse(new PersonNames(null, null, null, null));
            families.put(
                    account.familyId(),
                    new AccountFamily()
                            .id(account.familyId())
                            .visible(visible.contains(account.familyId()))
                            .lastNameFr(primary.lastNameFr())
                            .lastNameAr(primary.lastNameAr())
                            .students(account.students().stream()
                                    .map(this::student)
                                    .toList()));
        }
        return families;
    }

    AccountFamily family(Account account) {
        return families(List.of(account)).get(account.familyId());
    }

    AccountStudent student(FamilyChild child) {
        PersonNames names = child.names();
        return new AccountStudent()
                .id(child.id())
                .matricule(child.matricule())
                .visible(access.can(child.establishmentId(), READ))
                .lastNameFr(names.lastNameFr())
                .firstNameFr(names.firstNameFr())
                .lastNameAr(names.lastNameAr())
                .firstNameAr(names.firstNameAr());
    }

    static List<AccountGuardian> guardians(Account account) {
        return account.guardians().stream()
                .map(guardian -> new AccountGuardian()
                        .id(guardian.id())
                        .relationship(GuardianRelationship.fromValue(
                                guardian.relationship().name()))
                        .primary(guardian.primary())
                        .lastNameFr(guardian.names().lastNameFr())
                        .firstNameFr(guardian.names().firstNameFr())
                        .lastNameAr(guardian.names().lastNameAr())
                        .firstNameAr(guardian.names().firstNameAr()))
                .toList();
    }

    /** Null when no other family gets credit. An amount only: the other family may not be visible. */
    static @Nullable String creditToOtherFamily(MoneyPlanner.Plan plan) {
        return plan.creditElsewhere().signum() > 0 ? FeePlanViews.money(plan.creditElsewhere()) : null;
    }

    static FamilyBalance balance(FamilyMoney money) {
        Balance balance = money.balance();
        return new FamilyBalance()
                .paid(FeePlanViews.money(balance.paid()))
                .covered(FeePlanViews.money(balance.covered()))
                .left(FeePlanViews.money(balance.left()))
                .credit(FeePlanViews.money(balance.credit()))
                .refundableCredit(FeePlanViews.money(balance.refundable()));
    }

    static AccountInstallment installment(AccountRow row, LocalDate today) {
        var item = row.installment();
        AccountRow.Label label = row.label(today);
        return new AccountInstallment()
                .id(row.id())
                .studentId(item.studentId())
                .academicYearId(row.year().id())
                .academicYearLabel(row.year().label())
                .feeNameFr(item.feeNameFr())
                .feeNameAr(item.feeNameAr())
                .kind(InstallmentKind.fromValue(
                        item.opening() ? OpeningBalances.KIND : item.kind().name()))
                .periodKey(item.periodKey())
                .dueDate(item.dueDate())
                .amount(FeePlanViews.money(row.amount()))
                .paid(FeePlanViews.money(row.paid()))
                .covered(FeePlanViews.money(row.covered()))
                .left(FeePlanViews.money(row.left()))
                .label(label == null ? null : InstallmentLabel.fromValue(label.name()));
    }

    /** By name. */
    static List<MoneyPerson> sorted(Stream<MoneyPerson> people) {
        return people.sorted(Comparator.comparing(
                                MoneyPerson::getDisplayName, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(MoneyPerson::getUserId))
                .toList();
    }

    /** Names of staff members at display time; null for a former one. */
    Function<UUID, MoneyPerson> people(Collection<@Nullable UUID> userIds) {
        Map<UUID, StaffMember> staff = staffDirectory.describe(
                userIds.stream().filter(Objects::nonNull).distinct().toList());
        return userId -> {
            StaffMember member = staff.get(userId);
            return new MoneyPerson().userId(userId).displayName(member == null ? null : member.displayName());
        };
    }
}
