package com.myschool.academic.internal.service;

import com.myschool.academic.internal.domain.Subject;
import com.myschool.academic.internal.domain.SubjectRepository;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.text.TextFolding;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;

/**
 * Subjects of a school (F-201 AC-5, AC-6). Both names are required, because they print on the report card, and each is
 * unique in the school, ignoring capitals, accents and the variants of Arabic letters.
 */
@Service
@RequiredArgsConstructor
public class SubjectService {

    static final int MAX_NAME_LENGTH = 80;
    static final String UNIQUE_NAME_FR = "uq_subject_name_fr";
    static final String UNIQUE_NAME_AR = "uq_subject_name_ar";

    private static final Pattern LATIN_LETTER = Pattern.compile("\\p{IsLatin}");
    private static final Pattern ARABIC_LETTER = Pattern.compile("[\\p{IsArabic}&&\\p{L}]");

    private final SubjectRepository repository;
    private final YearLookup yearLookup;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;

    /** By French name. */
    public List<Subject> list(UUID establishmentId) {
        return transactions.readOnly(() -> {
            yearLookup.requireEstablishment(establishmentId);
            return repository.findByEstablishmentId(establishmentId).stream()
                    .sorted(Comparator.comparing(Subject::getNameFrKey))
                    .toList();
        });
    }

    public Subject create(UUID establishmentId, @Nullable String nameFr, @Nullable String nameAr) {
        UUID tenantId = tenantContext.requireTenant();
        return auditLog.guard(
                SubjectAuditActions.subject(SubjectAuditActions.CREATED, tenantId, null),
                () -> transactions.inTransaction(() -> {
                    yearLookup.requireEstablishment(establishmentId);
                    Subject subject = named(new Subject(), establishmentId, nameFr, nameAr);
                    subject.setEstablishmentId(establishmentId);
                    Subject saved = save(subject);
                    auditLog.record(SubjectAuditActions.subject(SubjectAuditActions.CREATED, tenantId, saved.getId()));
                    return saved;
                }));
    }

    public Subject rename(
            UUID establishmentId, UUID subjectId, Long version, @Nullable String nameFr, @Nullable String nameAr) {
        UUID tenantId = tenantContext.requireTenant();
        return auditLog.guard(
                SubjectAuditActions.subject(SubjectAuditActions.RENAMED, tenantId, subjectId),
                () -> transactions.inTransaction(() -> {
                    yearLookup.requireEstablishment(establishmentId);
                    Subject subject = repository
                            .findByIdAndEstablishmentId(subjectId, establishmentId)
                            .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.SUBJECT_NOT_FOUND));
                    AcademicYearService.checkVersion(subject.getVersion(), version);
                    Subject saved = save(named(subject, establishmentId, nameFr, nameAr));
                    auditLog.record(SubjectAuditActions.subject(SubjectAuditActions.RENAMED, tenantId, subjectId));
                    return saved;
                }));
    }

    /** Checks the names, then sets them with their keys. */
    private Subject named(Subject subject, UUID establishmentId, @Nullable String rawFr, @Nullable String rawAr) {
        String nameFr = TextFolding.clean(rawFr);
        String nameAr = TextFolding.clean(rawAr);
        List<FieldError> errors = new ArrayList<>();
        addError(errors, "nameFr", nameError(nameFr, true));
        addError(errors, "nameAr", nameError(nameAr, false));
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
        String keyFr = TextFolding.fold(nameFr);
        String keyAr = TextFolding.fold(nameAr);
        List<FieldError> duplicates = new ArrayList<>();
        for (Subject other : repository.findByEstablishmentId(establishmentId)) {
            if (other.getId().equals(subject.getId())) {
                continue;
            }
            if (other.getNameFrKey().equals(keyFr)) {
                duplicates.add(new FieldError("nameFr", ProblemCodes.SUBJECT_DUPLICATE_NAME));
            }
            if (other.getNameArKey().equals(keyAr)) {
                duplicates.add(new FieldError("nameAr", ProblemCodes.SUBJECT_DUPLICATE_NAME));
            }
        }
        if (!duplicates.isEmpty()) {
            throw ApiProblemException.conflict(ProblemCodes.SUBJECT_DUPLICATE_NAME, duplicates);
        }
        subject.setNameFr(nameFr);
        subject.setNameAr(nameAr);
        subject.setNameFrKey(keyFr);
        subject.setNameArKey(keyAr);
        return subject;
    }

    private Subject save(Subject subject) {
        try {
            return repository.saveAndFlush(subject);
        } catch (DataIntegrityViolationException e) {
            // two people created the same name at the same moment
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_NAME_FR)) {
                throw duplicate("nameFr");
            }
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_NAME_AR)) {
                throw duplicate("nameAr");
            }
            throw e;
        }
    }

    private static ApiProblemException duplicate(String field) {
        return ApiProblemException.conflict(
                ProblemCodes.SUBJECT_DUPLICATE_NAME,
                List.of(new FieldError(field, ProblemCodes.SUBJECT_DUPLICATE_NAME)));
    }

    /** Field code of a cleaned name, or null. The other script would print in the wrong place of the report card. */
    static @Nullable String nameError(@Nullable String name, boolean french) {
        if (name == null) {
            return ProblemCodes.VALIDATION_REQUIRED;
        }
        if (name.length() > MAX_NAME_LENGTH) {
            return ProblemCodes.VALIDATION_TOO_LONG;
        }
        boolean latin = LATIN_LETTER.matcher(name).find();
        boolean arabic = ARABIC_LETTER.matcher(name).find();
        if (french) {
            return latin && !arabic ? null : ProblemCodes.PERSON_LATIN_ONLY;
        }
        return arabic ? null : ProblemCodes.PERSON_ARABIC_ONLY;
    }

    private static void addError(List<FieldError> errors, String field, @Nullable String code) {
        if (code != null) {
            errors.add(new FieldError(field, code));
        }
    }
}
