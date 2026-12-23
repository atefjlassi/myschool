package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.FEE_REVIEW_DECIDED;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.FeeReviewDecision;
import com.myschool.api.model.FeeReviewDecisionRequest;
import com.myschool.api.model.FeeReviewPage;
import com.myschool.api.model.FeeReviewStatus;
import com.myschool.api.model.FeeReviewType;
import com.myschool.api.model.PageMetadata;
import com.myschool.finance.internal.domain.FeeReview;
import com.myschool.finance.internal.domain.FeeReview.Status;
import com.myschool.finance.internal.domain.FeeReview.Type;
import com.myschool.finance.internal.domain.FeeReviewRepository;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.InstallmentStore;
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
import com.myschool.student.EnrolledStudent;
import com.myschool.student.StudentApi;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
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

    private static final List<Type> DUE_TYPES =
            Arrays.stream(Type.values()).filter(Type::due).toList();

    private final FeeReviewRepository repository;
    private final StudentDiscountRepository discountRepository;
    private final StudentFeeFileRepository fileRepository;
    private final InstallmentStore store;
    private final FeeAdjustmentService adjustments;
    private final FeePlanService plans;
    private final StudentFeeEngine engine;
    private final StudentFeeViews views;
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
            Page<FeeReview> found = repository.findOpen(everywhere, only, DUE_TYPES, PageRequest.of(page, size));
            return new FeeReviewPage()
                    .content(found.getContent().stream().map(this::view).toList())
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
                    return view(review);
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
        if (!review.getType().due()) {
            AcademicYearRef year = plans.requireOpenYear(review.getEstablishmentId(), review.getAcademicYearId());
            LocalDate first = FeePeriods.monthOf(year, fromMonth, "fromMonth");
            StudentDiscount discount =
                    discountRepository.findById(review.getStudentDiscountId()).orElseThrow();
            // closed first: ending the discount removes its open items
            close(review, Status.ENDED);
            adjustments.end(discount, file(review), year, first.minusMonths(1), "fromMonth");
            return;
        }
        Account account = adjustments.account(file(review));
        boolean newLevel = review.getType() == Type.DUE_AFTER_LEVEL_CHANGE;
        Result result = engine.plan(
                newLevel ? account.at(review.getOfferedLevelId()) : account,
                new Change.Decision(Set.copyOf(review.getInstallmentIds()), !newLevel));
        if (result.paidKept() > 0) {
            throw ApiProblemException.conflict(ProblemCodes.INSTALLMENT_PAID);
        }
        close(review, Status.ENDED);
        engine.write(List.of(result));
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

    private com.myschool.api.model.FeeReview view(FeeReview review) {
        AcademicYearRef year = academic.findYear(review.getAcademicYearId()).orElseThrow();
        EnrolledStudent student =
                studentApi.findEnrolled(review.getStudentId(), year.id()).orElseThrow();
        StudentDiscount discount = review.getStudentDiscountId() == null
                ? null
                : discountRepository.findById(review.getStudentDiscountId()).orElseThrow();
        List<Installment> rows = review.getInstallmentIds().isEmpty()
                ? List.of()
                : store.ofStudents(List.of(review.getStudentId()), year.id()).stream()
                        .filter(row -> review.getInstallmentIds().contains(row.id()) && row.active())
                        .toList();
        return new com.myschool.api.model.FeeReview()
                .id(review.getId())
                .version(review.getVersion())
                .type(FeeReviewType.fromValue(review.getType().name()))
                .status(FeeReviewStatus.fromValue(review.getStatus().name()))
                .student(views.refs(List.of(student), year).get(student.studentId()))
                .establishment(views.establishment(review.getEstablishmentId()))
                .academicYearId(year.id())
                .createdAt(review.getCreatedAt().atOffset(ZoneOffset.UTC))
                .discount(
                        discount == null
                                ? null
                                : views.discount(
                                        discount,
                                        file(review),
                                        engine.activePlan(review.getEstablishmentId(), year.id(), false)
                                                .map(engine::prices)
                                                .orElseThrow()))
                .installments(views.installments(review.getEstablishmentId(), year.id(), rows))
                .eventDate(review.getEventDate());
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
