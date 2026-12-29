package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.ChequeSearch;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.PaymentSearch;
import com.myschool.student.FamilyChild;
import com.myschool.student.PeopleSearchResult;
import com.myschool.student.StudentApi;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** The text typed to find payments (F-105 AC-40): names, matricule, receipt number. Never logged. */
@Component
@RequiredArgsConstructor
class PaymentTexts {

    /** {@code 42}, {@code 00042} or {@code 2026-2027 / 00042}. */
    private static final Pattern RECEIPT_NUMBER = Pattern.compile("^(?:(\\d{4}-\\d{4})\\s*/\\s*)?(\\d{1,9})$");

    private final InstallmentStore installments;
    private final StudentApi studentApi;

    /**
     * What the text means in this establishment. A student counts when something was paid for them here, or for the
     * payments of their family when they have something here: a child of the family in another school finds nothing.
     */
    PaymentSearch.@Nullable Text of(UUID establishmentId, @Nullable String typed) {
        if (typed == null || typed.isBlank()) {
            return null;
        }
        String q = typed.strip();
        People people = people(establishmentId, q);
        Matcher number = RECEIPT_NUMBER.matcher(q);
        boolean isNumber = number.matches();
        return new PaymentSearch.Text(
                people.familyIds(),
                people.studentIds(),
                isNumber ? Integer.valueOf(number.group(2)) : null,
                isNumber ? number.group(1) : null);
    }

    /** The same people, or a part of the number of the cheque (F-106 AC-20). */
    ChequeSearch.@Nullable Text ofCheque(UUID establishmentId, @Nullable String typed) {
        if (typed == null || typed.isBlank()) {
            return null;
        }
        String q = typed.strip();
        People people = people(establishmentId, q);
        return new ChequeSearch.Text(people.familyIds(), people.studentIds(), q);
    }

    /** The families with this name or matricule that have something here (F-106 AC-13). */
    Set<UUID> families(UUID establishmentId, String typed) {
        return people(establishmentId, typed.strip()).familyIds();
    }

    private record People(Set<UUID> familyIds, List<UUID> studentIds) {}

    private People people(UUID establishmentId, String q) {
        PeopleSearchResult people = studentApi.searchPeople(q);
        List<UUID> studentIds = people.students().stream().map(FamilyChild::id).toList();
        Set<UUID> charged = installments.charged(establishmentId, studentIds);
        Set<UUID> families = new HashSet<>(people.familyIds());
        people.students().stream()
                .filter(student -> student.establishmentId().equals(establishmentId) || charged.contains(student.id()))
                .map(FamilyChild::familyId)
                .forEach(families::add);
        return new People(families, studentIds);
    }
}
