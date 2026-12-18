package com.myschool.academic.internal.service;

import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.AcademicYearRepository;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Path lookups of the nested resources (ADR-0014): the establishment must exist in the tenant
 * ({@code 404 establishment.notFound}) and the year must belong to it ({@code 404
 * academicYear.notFound}). Call inside a transaction.
 */
@Component
@RequiredArgsConstructor
class YearLookup {

    private final EstablishmentApi establishmentApi;
    private final AcademicYearRepository academicYearRepository;

    void requireEstablishment(UUID establishmentId) {
        if (!establishmentApi.exists(establishmentId)) {
            throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
        }
    }

    /** Like {@link #requireEstablishment} and locks the establishment row until the end of the transaction. */
    void lockEstablishment(UUID establishmentId) {
        if (!establishmentApi.lock(establishmentId)) {
            throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
        }
    }

    AcademicYear requireYear(UUID establishmentId, UUID academicYearId) {
        requireEstablishment(establishmentId);
        return academicYearRepository
                .findByIdAndEstablishmentId(academicYearId, establishmentId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.ACADEMIC_YEAR_NOT_FOUND));
    }
}
