package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePlanRepository;
import com.myschool.finance.internal.domain.FeePlanStatus;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Since when MySchool charges in an establishment: what the opening balances are "before" (F-110). */
@Component
@RequiredArgsConstructor
class OpeningStarts {

    private final FeePlanRepository plans;
    private final AcademicStructureApi academic;

    /**
     * @param year its students are those of the page
     * @param firstMonth first day of the first month billed
     */
    record Start(AcademicYearRef year, LocalDate firstMonth) {

        /** AC-7: late at once, also when it is entered before the first month billed. */
        LocalDate dueDate(LocalDate today) {
            LocalDate before = firstMonth.minusDays(1);
            LocalDate yesterday = today.minusDays(1);
            return before.isAfter(yesterday) ? yesterday : before;
        }
    }

    /** Of the active plan that charges first: a second school year changes nothing. Empty without an active plan. */
    Optional<Start> find(UUID establishmentId) {
        return plans.findByEstablishmentIdAndStatus(establishmentId, FeePlanStatus.ACTIVE).stream()
                .min(Comparator.comparing(FeePlan::getBillingStartMonth))
                .map(plan -> new Start(
                        academic.findYear(plan.getAcademicYearId()).orElseThrow(), plan.getBillingStartMonth()));
    }

    /** AC-5. */
    Start require(UUID establishmentId) {
        return find(establishmentId).orElseThrow(() -> ApiProblemException.conflict(ProblemCodes.FEE_PLAN_NOT_ACTIVE));
    }
}
