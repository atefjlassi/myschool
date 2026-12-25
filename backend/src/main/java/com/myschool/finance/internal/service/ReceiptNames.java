package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeeRepository;
import com.myschool.finance.internal.domain.SchoolService;
import com.myschool.finance.internal.domain.SchoolServiceRepository;
import com.myschool.finance.internal.service.ReceiptContent.Child;
import com.myschool.finance.internal.service.ReceiptContent.FeeLine;
import com.myschool.platform.DocumentHeader;
import com.myschool.platform.EstablishmentApi;
import com.myschool.student.FamilyChild;
import com.myschool.student.FamilyGuardian;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentApi;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * The names of a receipt in one language (F-105 AC-52). The frozen copy first; then a name added later, kept beside it
 * from the first print that needed it; then the name in the other language. A name already there never changes. Holds
 * personal data: never logged.
 */
final class ReceiptNames {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final ReceiptContent content;
    private final boolean arabic;
    /** Key: what has the name, and the language: {@code student:<id>:ar}. */
    private final Map<String, String> added;

    ReceiptNames(ReceiptContent content, boolean arabic, Map<String, String> added) {
        this.content = content;
        this.arabic = arabic;
        this.added = Map.copyOf(added);
    }

    String school() {
        var school = content.establishment();
        return best("school", school.nameFr(), school.nameAr());
    }

    /** AC-52: without it, the receipt in Arabic is refused. */
    boolean schoolNameMissing() {
        return arabic && content.establishment().nameAr() == null && !added.containsKey(key("school"));
    }

    String organization() {
        var organization = content.organization();
        return best("organization", organization.legalNameFr(), organization.legalNameAr());
    }

    String payer() {
        var payer = content.payer();
        return best(
                "payer", full(payer.firstNameFr(), payer.lastNameFr()), full(payer.firstNameAr(), payer.lastNameAr()));
    }

    String child(Child child) {
        return best(
                "student:" + child.studentId(),
                full(child.firstNameFr(), child.lastNameFr()),
                full(child.firstNameAr(), child.lastNameAr()));
    }

    String fee(FeeLine line) {
        return best("fee:" + line.feeId(), line.nameFr(), line.nameAr());
    }

    private String best(String what, @Nullable String french, @Nullable String arabicName) {
        String frozen = arabic ? arabicName : french;
        String other = arabic ? french : arabicName;
        return frozen != null ? frozen : added.getOrDefault(key(what), other == null ? "" : other);
    }

    private String key(String what) {
        return what + (arabic ? ":ar" : ":fr");
    }

    private static @Nullable String full(@Nullable String first, @Nullable String last) {
        return first == null || last == null ? null : first + " " + last;
    }

    @Override
    public String toString() {
        return "ReceiptNames[redacted]";
    }

    // ------------------------------------------------------------------------------------- added later

    static Map<String, String> parse(@Nullable String json) {
        return json == null ? Map.of() : JSON.readValue(json, new TypeReference<Map<String, String>>() {});
    }

    static String json(Map<String, String> added) {
        return JSON.writeValueAsString(new TreeMap<>(added));
    }

    /** Looks for the names missing in the language asked, by their ids. Call inside a transaction. */
    @Component
    @RequiredArgsConstructor
    static class Finder {

        private final EstablishmentApi establishmentApi;
        private final StudentApi studentApi;
        private final FeeRepository feeRepository;
        private final SchoolServiceRepository serviceRepository;

        /**
         * What was known, and what is found now. A name already known is not searched again.
         *
         * @param familyId the family that paid: the payer is one of its guardians
         */
        Map<String, String> complete(ReceiptContent content, UUID familyId, boolean arabic, Map<String, String> known) {
            Map<String, String> names = new TreeMap<>(known);
            String suffix = arabic ? ":ar" : ":fr";
            Function<PersonNames, @Nullable String> person = item ->
                    arabic ? full(item.firstNameAr(), item.lastNameAr()) : full(item.firstNameFr(), item.lastNameFr());

            var school = content.establishment();
            var organization = content.organization();
            if (arabic && (school.nameAr() == null || organization.legalNameAr() == null)) {
                DocumentHeader header =
                        establishmentApi.documentHeader(school.id()).orElseThrow();
                add(names, "school" + suffix, school.nameAr(), header.nameAr());
                add(names, "organization" + suffix, organization.legalNameAr(), header.legalNameAr());
            }
            var payer = content.payer();
            if ((arabic ? payer.lastNameAr() : payer.lastNameFr()) == null) {
                studentApi.guardiansOf(List.of(familyId)).stream()
                        .filter(guardian -> guardian.id().equals(payer.guardianId()))
                        .map(FamilyGuardian::names)
                        .findFirst()
                        .ifPresent(found -> add(names, "payer" + suffix, null, person.apply(found)));
            }
            List<UUID> students = content.children().stream()
                    .filter(child -> (arabic ? child.lastNameAr() : child.lastNameFr()) == null)
                    .map(Child::studentId)
                    .toList();
            for (FamilyChild child : studentApi.children(students)) {
                add(names, "student:" + child.id() + suffix, null, person.apply(child.names()));
            }
            if (arabic) {
                fees(content, names, suffix);
            }
            return names;
        }

        /** The French name of a fee is never missing. A service keeps its own name. */
        private void fees(ReceiptContent content, Map<String, String> names, String suffix) {
            List<UUID> ids = content.children().stream()
                    .flatMap(child -> child.lines().stream())
                    .filter(line -> line.nameAr() == null)
                    .map(FeeLine::feeId)
                    .distinct()
                    .toList();
            if (ids.isEmpty()) {
                return;
            }
            List<Fee> fees = feeRepository.findAllById(ids);
            Map<UUID, SchoolService> services =
                    serviceRepository
                            .findAllById(fees.stream()
                                    .map(Fee::getSchoolServiceId)
                                    .filter(Objects::nonNull)
                                    .toList())
                            .stream()
                            .collect(Collectors.toMap(SchoolService::getId, Function.identity()));
            for (Fee fee : fees) {
                SchoolService service = services.get(fee.getSchoolServiceId());
                add(
                        names,
                        "fee:" + fee.getId() + suffix,
                        null,
                        service == null ? fee.getNameAr() : service.getNameAr());
            }
        }

        private static void add(
                Map<String, String> names, String key, @Nullable String frozen, @Nullable String found) {
            if (frozen == null && found != null && !found.isBlank()) {
                names.putIfAbsent(key, found);
            }
        }
    }
}
