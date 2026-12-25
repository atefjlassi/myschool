package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePlanRepository;
import com.myschool.finance.internal.domain.FeePlanStatus;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** Which payment date is allowed, and which school year numbers the receipt (F-105 AC-11, AC-43). */
@Component
@RequiredArgsConstructor
class PaymentDates {

    private static final int DAYS_BACK = 7;

    private final FeePlanRepository planRepository;
    private final AcademicStructureApi academic;
    private final EstablishmentAccess access;
    private final FeePlanViews views;

    /**
     * AC-11, for the caller: 7 days back; OWNER and DIRECTOR up to the first billing start month, or the first day of
     * the current school year while no plan is active, and never less than the others.
     */
    LocalDate earliest(UUID establishmentId) {
        LocalDate week = views.today().minusDays(DAYS_BACK);
        if (!access.can(establishmentId, "OWNER", "DIRECTOR")) {
            return week;
        }
        LocalDate start = planRepository.findByEstablishmentIdAndStatus(establishmentId, FeePlanStatus.ACTIVE).stream()
                .map(FeePlan::getBillingStartMonth)
                .min(Comparator.naturalOrder())
                .or(() -> academic.currentYear(establishmentId, views.today()).map(AcademicYearRef::startDate))
                .orElse(week);
        return start.isBefore(week) ? start : week;
    }

    /** AC-43; {@code 409 payment.academicYearMissing} without any school year. */
    AcademicYearRef receiptYear(UUID establishmentId, LocalDate recordedOn) {
        return receiptYear(academic.years(establishmentId), recordedOn);
    }

    /** The year that contains the day; between two years, the last one that began; before the first one, that one. */
    static AcademicYearRef receiptYear(List<AcademicYearRef> years, LocalDate recordedOn) {
        Comparator<AcademicYearRef> byStart = Comparator.comparing(AcademicYearRef::startDate);
        return years.stream()
                .filter(year -> !year.startDate().isAfter(recordedOn))
                .max(byStart)
                .or(() -> years.stream().min(byStart))
                .orElseThrow(() -> ApiProblemException.conflict(ProblemCodes.PAYMENT_ACADEMIC_YEAR_MISSING));
    }
}
