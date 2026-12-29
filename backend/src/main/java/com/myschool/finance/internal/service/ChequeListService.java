package com.myschool.finance.internal.service;

import com.myschool.api.model.AccountFamily;
import com.myschool.api.model.ChequeGroup;
import com.myschool.api.model.ChequeGroupCount;
import com.myschool.api.model.ChequeItem;
import com.myschool.api.model.ChequeMethod;
import com.myschool.api.model.ChequePage;
import com.myschool.api.model.ChequeRejectionReason;
import com.myschool.finance.internal.domain.ChequeSearch;
import com.myschool.finance.internal.domain.ChequeSearch.Count;
import com.myschool.finance.internal.domain.ChequeSearch.Filter;
import com.myschool.finance.internal.domain.ChequeSearch.Group;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentMeans;
import com.myschool.finance.internal.domain.PaymentMeansRepository;
import com.myschool.finance.internal.domain.PaymentRepository;
import com.myschool.finance.internal.domain.Receipt;
import com.myschool.finance.internal.domain.ReceiptRepository;
import com.myschool.finance.internal.service.FamilyAccounts.Account;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/** The cheques and traites of an establishment by group (F-106 AC-17 to AC-20). Read only, no audit event (AC-40). */
@Service
@RequiredArgsConstructor
public class ChequeListService {

    private final ChequeSearch search;
    private final PaymentTexts texts;
    private final PaymentRepository paymentRepository;
    private final PaymentMeansRepository meansRepository;
    private final ReceiptRepository receiptRepository;
    private final FamilyAccounts accounts;
    private final AccountViews accountViews;
    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final EstablishmentAccess access;
    private final Transactions transactions;

    /** Filters of the list; null = not used. */
    public record Criteria(
            @Nullable ChequeMethod method,
            @Nullable String bank,
            @Nullable LocalDate from,
            @Nullable LocalDate to,
            @Nullable String q) {}

    public ChequePage list(UUID establishmentId, ChequeGroup group, Criteria criteria, int page, int size) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            LocalDate today = planViews.today();
            Group listed = Group.valueOf(group.name());
            Filter filter = new Filter(
                    criteria.method() == null
                            ? null
                            : PaymentMeans.Method.valueOf(criteria.method().name()),
                    criteria.bank(),
                    criteria.from(),
                    criteria.to(),
                    texts.ofCheque(establishmentId, criteria.q()));
            Map<Group, Count> counts = search.counts(establishmentId, filter, today);
            List<UUID> ids = search.page(establishmentId, listed, filter, today, page, size);
            return new ChequePage()
                    .content(items(establishmentId, ids))
                    .page(FamilyAccountService.metadata(
                            page, size, counts.get(listed).count()))
                    .counts(counts(counts))
                    .banks(search.banks(establishmentId));
        });
    }

    static List<ChequeGroupCount> counts(Map<Group, Count> counts) {
        return counts.entrySet().stream()
                .map(entry -> new ChequeGroupCount()
                        .group(ChequeGroup.fromValue(entry.getKey().name()))
                        .count(entry.getValue().count()))
                .toList();
    }

    private List<ChequeItem> items(UUID establishmentId, List<UUID> ids) {
        Map<UUID, PaymentMeans> means = meansRepository.findAllById(ids).stream()
                .collect(Collectors.toMap(PaymentMeans::getId, Function.identity()));
        List<UUID> paymentIds = means.values().stream()
                .map(PaymentMeans::getPaymentId)
                .distinct()
                .toList();
        Map<UUID, Payment> payments = paymentRepository.findAllById(paymentIds).stream()
                .collect(Collectors.toMap(Payment::getId, Function.identity()));
        Map<UUID, Receipt> receipts = receiptRepository.findByPaymentIdIn(paymentIds).stream()
                .collect(Collectors.toMap(Receipt::getPaymentId, Function.identity()));
        Map<UUID, Account> families = accounts.load(
                establishmentId,
                payments.values().stream().map(Payment::getFamilyId).distinct().toList());
        Map<UUID, AccountFamily> named = accountViews.families(families.values());
        boolean manage = access.can(establishmentId, "OWNER", "DIRECTOR");
        boolean cashCheques = access.can(establishmentId, "OWNER", "DIRECTOR", "ACCOUNTANT");
        return ids.stream()
                .map(id -> {
                    PaymentMeans item = means.get(id);
                    Payment payment = payments.get(item.getPaymentId());
                    boolean rejected = item.getStatus() == PaymentMeans.Status.REJECTED;
                    return new ChequeItem()
                            .id(id)
                            .paymentId(payment.getId())
                            .paymentVersion(payment.getVersion())
                            .receipt(PaymentViews.number(receipts.get(payment.getId())))
                            .family(named.get(payment.getFamilyId()))
                            .method(ChequeMethod.fromValue(item.getMethod().name()))
                            .amount(FeePlanViews.money(item.getAmount()))
                            .bank(item.getBank())
                            .number(item.getNumber())
                            .date(item.getMeansDate())
                            .holderName(item.getHolderName())
                            .paymentDate(payment.getPaymentDate())
                            .depositedOn(item.getDepositedOn())
                            .statusDate(item.getStatusDate())
                            .rejectionReason(
                                    item.getRejectionReason() == null
                                            ? null
                                            : ChequeRejectionReason.fromValue(
                                                    item.getRejectionReason().name()))
                            .familyLate(
                                    rejected
                                            ? FeePlanViews.money(families.get(payment.getFamilyId())
                                                    .money()
                                                    .late())
                                            : null)
                            .allowedActions(PaymentViews.actions(payment, item, manage, cashCheques));
                })
                .toList();
    }
}
