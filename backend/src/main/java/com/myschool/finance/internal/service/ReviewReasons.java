package com.myschool.finance.internal.service;

import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeeReview;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.service.StudentFeeEngine.Account;
import com.myschool.student.LevelPeriod;
import com.myschool.student.StudentApi;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Does the reason of an item of "to verify" still hold, for each of its installments? A departure, an end of
 * subscription or a level change can be reversed, in full or for some months: then the installment is owed again, and
 * nobody may cancel it or change its price because of the old item (F-104 rule 4, F-105 AC-31).
 */
@Component
@RequiredArgsConstructor
class ReviewReasons {

    private final StudentApi studentApi;

    /** @param account as it is now: the level, the subscriptions and the installments of the student */
    Set<UUID> holding(FeeReview review, Account account) {
        List<LevelPeriod> levels = studentApi.levelsOf(review.getStudentId(), review.getAcademicYearId());
        return active(review, account.rows()).stream()
                .filter(row -> holds(review, row, account, levels))
                .map(Installment::id)
                .collect(Collectors.toSet());
    }

    /** The installments of the item that are owed again. */
    static Set<UUID> gone(FeeReview review, Account account, List<LevelPeriod> levels) {
        return active(review, account.rows()).stream()
                .filter(row -> !holds(review, row, account, levels))
                .map(Installment::id)
                .collect(Collectors.toSet());
    }

    private static List<Installment> active(FeeReview review, Collection<Installment> rows) {
        return rows.stream()
                .filter(row -> row.active() && review.getInstallmentIds().contains(row.id()))
                .toList();
    }

    private static boolean holds(FeeReview review, Installment row, Account account, List<LevelPeriod> levels) {
        if (review.getType().newLevel()) {
            // the level of the first day of the period, or of the day of the change in a period already begun
            LocalDate change = review.getEventDate();
            LocalDate day = change != null && change.isAfter(row.startDate()) ? change : row.startDate();
            return levels.stream()
                    .filter(level -> !level.from().isAfter(day))
                    .reduce((before, after) -> after)
                    .map(level -> level.offeredLevelId().equals(review.getOfferedLevelId()))
                    .orElse(true);
        }
        UUID service = account.prices().fees().stream()
                .filter(fee -> fee.getId().equals(row.feeId()))
                .map(Fee::getSchoolServiceId)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
        return service != null
                ? !account.rights().subscribed(service, row.startDate(), row.endDate())
                : levels.stream()
                        .noneMatch(level -> !level.from().isAfter(row.endDate())
                                && (level.to() == null || !level.to().isBefore(row.startDate())));
    }
}
