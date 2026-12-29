package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.Received;
import com.myschool.finance.internal.domain.AllocationStore.Source;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.OwedInstallment;
import com.myschool.finance.internal.domain.PaymentSearch;
import com.myschool.finance.internal.service.AccountRow.SchoolYear;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.FamilyChild;
import com.myschool.student.FamilyGuardian;
import com.myschool.student.StudentApi;
import java.time.LocalDate;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * What families have in one establishment: the one place that decides what a school sees of a family (F-105 AC-1, AC-2,
 * ADR-0014 1b (h)). Call inside a transaction. Reads the database at each call: call it again after the locks.
 */
@Component
@RequiredArgsConstructor
class FamilyAccounts {

    private final StudentApi studentApi;
    private final InstallmentStore installments;
    private final AllocationStore allocations;
    private final PaymentSearch payments;
    private final AcademicStructureApi academic;
    private final FeePlanViews views;

    /**
     * A family in one establishment.
     *
     * @param students its children with something here, by matricule; the others are not mentioned
     * @param guardians the primary one first
     */
    record Account(
            UUID establishmentId,
            UUID familyId,
            List<FamilyChild> students,
            List<FamilyGuardian> guardians,
            FamilyMoney money) {

        /** No student of the family is here any more. */
        boolean former() {
            return students.stream()
                    .noneMatch(student -> student.establishmentId().equals(establishmentId));
        }
    }

    /** {@code 404 family.notFound} when the family has no student, installment, payment or credit here. */
    Account require(UUID establishmentId, UUID familyId) {
        return find(establishmentId, familyId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.FAMILY_NOT_FOUND));
    }

    /** Empty when the family has nothing here. */
    Optional<Account> find(UUID establishmentId, UUID familyId) {
        Account account = load(establishmentId, List.of(familyId)).get(familyId);
        return account.students().isEmpty() && !payments.hasPayment(establishmentId, familyId)
                ? Optional.empty()
                : Optional.of(account);
    }

    /** In the order given. Not checked: the caller knows that these families have something here. */
    Map<UUID, Account> load(UUID establishmentId, Collection<UUID> familyIds) {
        List<FamilyChild> children = studentApi.childrenOf(familyIds);
        Set<UUID> charged = installments.charged(
                establishmentId, children.stream().map(FamilyChild::id).toList());
        Map<UUID, List<FamilyChild>> students = children.stream()
                .filter(child -> child.establishmentId().equals(establishmentId) || charged.contains(child.id()))
                .collect(Collectors.groupingBy(FamilyChild::familyId));
        Map<UUID, FamilyChild> byId = children.stream().collect(Collectors.toMap(FamilyChild::id, child -> child));
        Map<UUID, List<AccountRow>> rows =
                rows(establishmentId, installments.owed(establishmentId, charged), byId).stream()
                        .collect(Collectors.groupingBy(
                                row -> byId.get(row.installment().studentId()).familyId()));
        Map<UUID, List<Source>> sources = allocations.sources(establishmentId, familyIds).stream()
                .collect(Collectors.groupingBy(Source::familyId));
        Map<UUID, List<FamilyGuardian>> guardians =
                studentApi.guardiansOf(familyIds).stream().collect(Collectors.groupingBy(FamilyGuardian::familyId));
        LocalDate today = views.today();
        Map<UUID, Account> accounts = new LinkedHashMap<>();
        for (UUID familyId : familyIds) {
            accounts.put(
                    familyId,
                    new Account(
                            establishmentId,
                            familyId,
                            students.getOrDefault(familyId, List.of()),
                            guardians.getOrDefault(familyId, List.of()),
                            new FamilyMoney(
                                    today,
                                    rows.getOrDefault(familyId, List.of()),
                                    sources.getOrDefault(familyId, List.of()))));
        }
        return accounts;
    }

    /** Installments of the establishment not cancelled, whoever's child they are for (AC-35). */
    List<AccountRow> rowsById(UUID establishmentId, Collection<UUID> installmentIds) {
        List<OwedInstallment> owed = installments.owedById(establishmentId, installmentIds);
        return rows(
                establishmentId,
                owed,
                studentApi
                        .children(owed.stream()
                                .map(OwedInstallment::studentId)
                                .distinct()
                                .toList())
                        .stream()
                        .collect(Collectors.toMap(FamilyChild::id, child -> child)));
    }

    /** What these students were charged here, in every school year (F-106). */
    List<AccountRow> rowsOfStudents(UUID establishmentId, Map<UUID, FamilyChild> students) {
        return rows(establishmentId, installments.owed(establishmentId, students.keySet()), students);
    }

    private List<AccountRow> rows(UUID establishmentId, List<OwedInstallment> owed, Map<UUID, FamilyChild> students) {
        if (owed.isEmpty()) {
            return List.of();
        }
        Map<UUID, Received> received =
                allocations.received(owed.stream().map(OwedInstallment::id).toList());
        Map<UUID, SchoolYear> years = academic.years(establishmentId).stream()
                .collect(Collectors.toMap(
                        AcademicYearRef::id, year -> new SchoolYear(year.id(), year.label(), views.closed(year))));
        return owed.stream()
                .map(item -> new AccountRow(
                        item,
                        students.get(item.studentId()).matricule(),
                        years.get(item.academicYearId()),
                        received.getOrDefault(item.id(), Received.NOTHING)))
                .toList();
    }
}
