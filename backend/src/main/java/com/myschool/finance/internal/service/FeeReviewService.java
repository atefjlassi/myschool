package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.FEE_REVIEW_DECIDED;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.FeeReviewDecision;
import com.myschool.api.model.FeeReviewDecisionRequest;
import com.myschool.api.model.FeeReviewPage;
import com.myschool.api.model.PageMetadata;
import com.myschool.finance.internal.domain.FeeReview;
import com.myschool.finance.internal.domain.FeeReview.Status;
import com.myschool.finance.internal.domain.FeeReview.Type;
import com.myschool.finance.internal.domain.FeeReviewRepository;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentDiscountRepository;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.finance.internal.domain.StudentFeeFileRepository;
import com.myschool.finance.internal.service.InstallmentPlanner.Change;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.finance.internal.service.StudentFeeEngine.Account;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.StudentApi;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import java.time.Clock;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

/** "To verify" (F-104 AC-30, rule 4): nothing changes until OWNER or DIRECTOR decides. */
@Service
@RequiredArgsConstructor
public class FeeReviewService {

    private static final List<Type> AMOUNTS =
            Arrays.stream(Type.values()).filter(Type::amounts).toList();

    private final FeeReviewRepository repository;
    private final StudentDiscountRepository discountRepository;
    private final StudentFeeFileRepository fileRepository;
    private final FeeAdjustmentService adjustments;
    private final FeePlanService plans;
    private final StudentFeeEngine engine;
    private final FeeReviewViews views;
    private final ReviewReasons reasons;
    private final InstallmentMoney money;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final EstablishmentAccess access;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final EntityManager entityManager;
    private final Clock clock;

    /** Open items of the establishments the caller manages, oldest first. */
    public FeeReviewPage list(@Nullable UUID establishmentId, int page, int size) {
        EstablishmentScope scope = access.scope(FeeAdjustmentService.MANAGE);
        boolean everywhere = establishmentId == null && scope instanceof EstablishmentScope.All;
        Set<UUID> only = establishmentId != null
                ? scope.includes(establishmentId) ? Set.of(establishmentId) : Set.of()
                : scope instanceof EstablishmentScope.Only(Set<UUID> ids) ? ids : Set.of();
        return transactions.readOnly(() -> {
            Page<FeeReview> found = repository.findOpen(everywhere, only, AMOUNTS, PageRequest.of(page, size));
            return new FeeReviewPage()
                    .content(views.views(found.getContent()))
                    .page(new PageMetadata()
                            .number(page)
                            .size(size)
                            .totalElements(found.getTotalElements())
                            .totalPages(found.getTotalPages()));
        });
    }

    public com.myschool.api.model.FeeReview decide(
            UUID establishmentId, UUID feeReviewId, FeeReviewDecisionRequest request) {
        FeeReviewDecision decision = request.getDecision();
        return auditLog.guard(
                entry(null, decision),
                () -> transactions.inTransaction(() -> {
                    plans.requireEstablishment(establishmentId);
                    FeeReview review = repository
                            .findByIdAndEstablishmentId(feeReviewId, establishmentId)
                            .orElseThrow(FeeReviewService::notFound);
                    studentApi.lockStudentForUpdate(review.getStudentId());
                    try {
                        entityManager.refresh(review);
                    } catch (EntityNotFoundException e) {
                        throw notFound(); // its reason went away meanwhile
                    }
                    if (!Objects.equals(review.getVersion(), request.getVersion())) {
                        throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
                    }
                    if (review.getStatus() == Status.ENDED) {
                        throw ApiProblemException.conflict(ProblemCodes.FEE_REVIEW_DECIDED);
                    }
                    switch (decision) {
                        case KEEP -> close(review, Status.KEPT);
                        case REOPEN -> reopen(review);
                        case APPLY -> apply(review, request.getFromMonth());
                        case END -> end(review, request.getFromMonth());
                    }
                    auditLog.record(entry(review.getStudentId(), decision));
                    return views.view(review);
                }));
    }

    /** The staff discount starts in this school too. */
    private void apply(FeeReview review, @Nullable String fromMonth) {
        if (review.getType() != Type.STAFF_MARK_ADDED) {
            throw new FieldValidationException("decision", ProblemCodes.VALIDATION_INVALID);
        }
        AcademicYearRef year = plans.requireOpenYear(review.getEstablishmentId(), review.getAcademicYearId());
        LocalDate from = FeePeriods.monthOf(year, fromMonth, "fromMonth");
        StudentFeeFile file = file(review);
        close(review, Status.ENDED);
        if (adjustments.openStaff(file) == null) {
            adjustments.giveStaff(file, from);
        }
    }

    private void end(FeeReview review, @Nullable String fromMonth) {
        if (review.getType() == Type.STAFF_MARK_ADDED) {
            throw new FieldValidationException("decision", ProblemCodes.VALIDATION_INVALID); // nothing to end
        }
        if (!review.getType().amounts()) {
            AcademicYearRef year = plans.requireOpenYear(review.getEstablishmentId(), review.getAcademicYearId());
            LocalDate first = FeePeriods.monthOf(year, fromMonth, "fromMonth");
            StudentDiscount discount =
                    discountRepository.findById(review.getStudentDiscountId()).orElseThrow();
            // closed first: ending the discount removes its open items
            close(review, Status.ENDED);
            adjustments.end(discount, file(review), year, first.minusMonths(1), "fromMonth");
            return;
        }
        Release release =
                release(review, true).orElseThrow(() -> ApiProblemException.conflict(ProblemCodes.FEE_REVIEW_DECIDED));
        // the others are owed again: this decision was not about them
        review.setInstallmentIds(review.getInstallmentIds().stream()
                .filter(release.installmentIds()::contains)
                .toList());
        close(review, Status.ENDED);
        engine.write(List.of(release.result()));
    }

    /** @param installmentIds those of the item whose reason still holds */
    private record Release(Set<UUID> installmentIds, Result result) {}

    /**
     * {@code END} of an item about amounts (F-105 AC-31): cancelled, or at the price of the new level. The money beyond
     * becomes credit, for paid installments and for those paid since. Empty when every installment is owed again: the
     * change was reversed, so nothing is left to decide.
     */
    private Optional<Release> release(FeeReview review, boolean lock) {
        Account account = adjustments.account(file(review), lock);
        Set<UUID> holding = reasons.holding(review, account);
        if (holding.isEmpty()) {
            return Optional.empty();
        }
        boolean newLevel = review.getType().newLevel();
        return Optional.of(new Release(
                holding,
                engine.plan(
                                newLevel ? account.at(review.getOfferedLevelId()) : account,
                                new Change.Decision(holding, !newLevel))
                        .releasing()));
    }

    /** The effect of {@code END} before confirming ({@code RELEASE_REVIEW} of {@code previewPaymentEffect}). */
    InstallmentMoney.Change releaseEffect(UUID establishmentId, UUID feeReviewId) {
        FeeReview review = repository
                .findByIdAndEstablishmentId(feeReviewId, establishmentId)
                .orElseThrow(FeeReviewService::notFound);
        if (!review.getType().amounts()) {
            throw new FieldValidationException("feeReviewId", ProblemCodes.VALIDATION_INVALID); // a discount
        }
        AcademicYearRef year = academic.findYear(review.getAcademicYearId()).orElseThrow();
        UUID familyId =
                studentApi.findStudent(review.getStudentId()).orElseThrow().familyId();
        Release release = review.getStatus() == Status.ENDED
                ? null
                : release(review, false).orElse(null);
        if (release == null) {
            InstallmentMoney.Change nothing =
                    money.preview(establishmentId, familyId, new HashMap<>(), List.of(), year);
            return new InstallmentMoney.Change(
                    nothing.before(), MoneyPlanner.refused(nothing.before(), ProblemCodes.FEE_REVIEW_DECIDED));
        }
        Result result = release.result();
        return money.preview(establishmentId, familyId, InstallmentMoney.amounts(result), result.created(), year);
    }

    private void close(FeeReview review, Status status) {
        review.setStatus(status);
        review.setDecidedAt(clock.instant());
        review.setDecidedBy(tenantContext.currentUserId().orElse(null));
        repository.saveAndFlush(review);
    }

    private void reopen(FeeReview review) {
        review.setStatus(Status.OPEN);
        review.setDecidedAt(null);
        review.setDecidedBy(null);
        repository.saveAndFlush(review);
    }

    private StudentFeeFile file(FeeReview review) {
        return fileRepository
                .findByStudentIdAndAcademicYearId(review.getStudentId(), review.getAcademicYearId())
                .orElseThrow();
    }

    private static ApiProblemException notFound() {
        return ApiProblemException.notFound(ProblemCodes.FEE_REVIEW_NOT_FOUND);
    }

    private AuditEntry entry(@Nullable UUID studentId, FeeReviewDecision decision) {
        return AuditEntry.builder(FEE_REVIEW_DECIDED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_STUDENT, studentId)
                .build()
                .withReason(decision.getValue());
    }
}
