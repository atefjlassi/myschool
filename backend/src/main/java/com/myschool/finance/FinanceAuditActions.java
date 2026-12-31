package com.myschool.finance;

/** Audit action codes and target types owned by finance (F-104, F-105). Ids and codes only, never an amount (AC-44). */
public final class FinanceAuditActions {

    public static final String TARGET_FEE_PLAN = "FEE_PLAN";

    public static final String FEE_PLAN_CREATED = "feePlan.created";
    public static final String FEE_PLAN_UPDATED = "feePlan.updated";
    public static final String FEE_PLAN_ACTIVATED = "feePlan.activated";
    public static final String FEE_STOPPED = "fee.stopped";
    /** Target {@code STUDENT}: shown in the Historique. */
    public static final String STUDENT_FEES_FIRST_MONTH_CHANGED = "studentFees.firstMonthChanged";

    public static final String SUBSCRIPTION_CREATED = "subscription.created";
    public static final String SUBSCRIPTION_ENDED = "subscription.ended";
    public static final String SUBSCRIPTION_CANCELLED = "subscription.cancelled";
    public static final String STUDENT_DISCOUNT_CREATED = "studentDiscount.created";
    public static final String STUDENT_DISCOUNT_ENDED = "studentDiscount.ended";
    public static final String INSTALLMENT_CORRECTED = "installment.corrected";
    /** Reason = the decision. */
    public static final String FEE_REVIEW_DECIDED = "feeReview.decided";
    /** Target {@code FAMILY}. */
    public static final String STAFF_FAMILY_MARKED = "staffFamily.marked";

    public static final String STAFF_FAMILY_UNMARKED = "staffFamily.unmarked";

    public static final String FEE_CREATED = "fee.created";
    public static final String FEE_UPDATED = "fee.updated";
    public static final String FEE_DELETED = "fee.deleted";
    public static final String DISCOUNT_RULE_UPDATED = "discountRule.updated";

    // F-105. Context = the family (AC-59)
    public static final String TARGET_PAYMENT = "PAYMENT";
    public static final String TARGET_PAYMENT_MEANS = "PAYMENT_MEANS";
    public static final String TARGET_CREDIT_USE = "CREDIT_USE";
    public static final String TARGET_REFUND = "REFUND";

    public static final String PAYMENT_RECORDED = "payment.recorded";
    public static final String PAYMENT_CANCELLED = "payment.cancelled";
    public static final String CHEQUE_CLEARED = "cheque.cleared";
    public static final String CHEQUE_REJECTED = "cheque.rejected";
    public static final String CHEQUE_RETURNED = "cheque.returned";
    public static final String CHEQUE_PUT_BACK = "cheque.putBack";
    public static final String CREDIT_USED = "credit.used";
    public static final String RECEIPT_OPENED = "receipt.opened";
    public static final String CREDIT_USE_UNDONE = "credit.useUndone";
    public static final String REFUND_RECORDED = "refund.recorded";
    public static final String REFUND_CANCELLED = "refund.cancelled";

    // F-106, target PAYMENT_MEANS, context = the family
    public static final String CHEQUE_DEPOSITED = "cheque.deposited";
    public static final String CHEQUE_DEPOSIT_REMOVED = "cheque.depositRemoved";

    /** F-110, target {@code STUDENT}, context = the family: shown in the Historique. */
    public static final String OPENING_BALANCE_SAVED = "openingBalance.saved";

    public static final String OPENING_BALANCE_REMOVED = "openingBalance.removed";

    /** Target = the establishment: the file holds the names of its students. */
    public static final String OPENING_BALANCE_FILE_CREATED = "openingBalance.fileCreated";

    public static final String TARGET_ESTABLISHMENT = "ESTABLISHMENT";

    private FinanceAuditActions() {}
}
