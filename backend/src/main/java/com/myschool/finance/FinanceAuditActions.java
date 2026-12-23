package com.myschool.finance;

/** Audit action codes and target types owned by finance (F-104). Ids and codes only, never an amount (AC-44). */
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

    private FinanceAuditActions() {}
}
