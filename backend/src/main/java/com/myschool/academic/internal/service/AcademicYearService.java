package com.myschool.academic.internal.service;

import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.AcademicYearRepository;
import com.myschool.academic.internal.domain.Term;
import com.myschool.academic.internal.service.AcademicYearCommand.TermCommand;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Academic years and their terms (F-101 step 3, design 6.2, AC-3, AC-4). The establishment scope is
 * checked by the controller; lookups are tenant-filtered and nested (404 on mismatch). Not audited
 * (design 9).
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AcademicYearService {

    static final int MAX_YEARS = 50;
    static final String UNIQUE_LABEL = "uq_academic_year_label";

    private final AcademicYearRepository repository;
    private final YearLookup yearLookup;
    private final AcademicProperties properties;
    private final EntityManager entityManager;

    public List<AcademicYear> list(UUID establishmentId) {
        yearLookup.requireEstablishment(establishmentId);
        return repository.findByEstablishmentIdOrderByStartDateDesc(establishmentId);
    }

    public AcademicYear get(UUID establishmentId, UUID academicYearId) {
        return yearLookup.requireYear(establishmentId, academicYearId);
    }

    @Transactional
    public AcademicYear create(UUID establishmentId, AcademicYearCommand command) {
        // serialises the overlap / duplicate-label / count checks of one establishment (no lost race)
        yearLookup.lockEstablishment(establishmentId);
        AcademicYearValidator.validate(command, properties.termsPerYear());
        if (repository.countByEstablishmentId(establishmentId) >= MAX_YEARS) {
            throw ApiProblemException.conflict(ProblemCodes.COLLECTION_LIMIT_EXCEEDED);
        }
        checkConflicts(establishmentId, command, null);
        AcademicYear year = AcademicYear.builder()
                .establishmentId(establishmentId)
                .label(command.getLabel())
                .startDate(command.getStartDate())
                .endDate(command.getEndDate())
                .build();
        command.getTerms().stream()
                .sorted(Comparator.comparing(TermCommand::getOrdinal))
                .forEach(term -> year.getTerms().add(newTerm(year, term)));
        return saveAndFlush(year);
    }

    /** Full replacement (PUT); terms are matched by ordinal. */
    @Transactional
    public AcademicYear replace(UUID establishmentId, UUID academicYearId, AcademicYearCommand command) {
        if (command.getVersion() == null) {
            throw new FieldValidationException("version", ProblemCodes.VALIDATION_REQUIRED);
        }
        yearLookup.lockEstablishment(establishmentId);
        AcademicYear year = yearLookup.requireYear(establishmentId, academicYearId);
        checkVersion(year.getVersion(), command.getVersion());
        AcademicYearValidator.validate(command, properties.termsPerYear());
        checkConflicts(establishmentId, command, academicYearId);

        boolean yearChanged = !year.getLabel().equals(command.getLabel())
                || !year.getStartDate().equals(command.getStartDate())
                || !year.getEndDate().equals(command.getEndDate());
        year.setLabel(command.getLabel());
        year.setStartDate(command.getStartDate());
        year.setEndDate(command.getEndDate());
        Map<Integer, TermCommand> requested =
                command.getTerms().stream().collect(Collectors.toMap(TermCommand::getOrdinal, Function.identity()));
        year.getTerms()
                .removeIf(term -> !requested.containsKey(term.getOrdinal().intValue()));
        Map<Integer, Term> existing = year.getTerms().stream()
                .collect(Collectors.toMap(term -> term.getOrdinal().intValue(), Function.identity()));
        requested.values().stream()
                .sorted(Comparator.comparing(TermCommand::getOrdinal))
                .forEach(term -> {
                    Term current = existing.get(term.getOrdinal());
                    if (current == null) {
                        year.getTerms().add(newTerm(year, term));
                    } else {
                        current.setStartDate(term.getStartDate());
                        current.setEndDate(term.getEndDate());
                    }
                });
        // the terms are part of the year's aggregate: a replacement always bumps the year's version once
        // (a changed year row is incremented by its own update)
        if (!yearChanged) {
            entityManager.lock(year, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
        }
        AcademicYear saved = saveAndFlush(year);
        saved.getTerms().sort(Comparator.comparing(Term::getOrdinal));
        return saved;
    }

    /** Refused with {@code 409 academicYear.inUse} while offered levels reference it. */
    @Transactional
    public void delete(UUID establishmentId, UUID academicYearId, Long version) {
        AcademicYear year = yearLookup.requireYear(establishmentId, academicYearId);
        checkVersion(year.getVersion(), version);
        try {
            repository.delete(year);
            repository.flush();
        } catch (DataIntegrityViolationException e) {
            throw DataIntegrity.inUseOr(e, ProblemCodes.ACADEMIC_YEAR_IN_USE);
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    private void checkConflicts(UUID establishmentId, AcademicYearCommand command, @Nullable UUID excludedId) {
        if (repository.existsLabel(establishmentId, command.getLabel(), excludedId)) {
            throw ApiProblemException.conflict(ProblemCodes.ACADEMIC_YEAR_DUPLICATE_LABEL);
        }
        if (repository.existsOverlap(establishmentId, command.getStartDate(), command.getEndDate(), excludedId)) {
            throw ApiProblemException.conflict(ProblemCodes.ACADEMIC_YEAR_OVERLAP);
        }
    }

    private AcademicYear saveAndFlush(AcademicYear year) {
        try {
            return repository.saveAndFlush(year);
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_LABEL)) {
                throw ApiProblemException.conflict(ProblemCodes.ACADEMIC_YEAR_DUPLICATE_LABEL);
            }
            throw e;
        }
    }

    private static Term newTerm(AcademicYear year, TermCommand term) {
        return Term.builder()
                .establishmentId(year.getEstablishmentId())
                .academicYear(year)
                .ordinal(term.getOrdinal().shortValue())
                .startDate(term.getStartDate())
                .endDate(term.getEndDate())
                .build();
    }

    static void checkVersion(Long current, @Nullable Long expected) {
        if (expected == null || !Objects.equals(current, expected)) {
            throw new ApiProblemException(HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, "Stale version");
        }
    }
}
