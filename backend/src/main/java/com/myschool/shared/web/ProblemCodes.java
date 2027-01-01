package com.myschool.shared.web;

import java.util.Set;

/**
 * Machine-readable error codes returned in the {@code code} property of every RFC 9457 problem
 * (contract: {@code docs/api/openapi.yaml}). The frontend translates them; the API never returns
 * FR/AR text.
 */
public final class ProblemCodes {

    public static final String AUTH_UNAUTHENTICATED = "auth.unauthenticated";
    public static final String AUTH_FORBIDDEN = "auth.forbidden";
    public static final String TENANT_MISSING = "tenant.missing";
    public static final String TENANT_FORBIDDEN = "tenant.forbidden";
    public static final String REQUEST_INVALID = "request.invalid";
    public static final String REQUEST_MALFORMED = "request.malformed";
    public static final String IDENTITY_PROVIDER_UNAVAILABLE = "identity.providerUnavailable";
    public static final String SERVER_ERROR = "server.error";
    public static final String RESOURCE_CONFLICT = "resource.conflict";
    public static final String REQUEST_RATE_LIMITED = "request.rateLimited";

    // F-004 organizations
    public static final String ORGANIZATION_NOT_FOUND = "organization.notFound";
    public static final String ORGANIZATION_INVALID_TRANSITION = "organization.invalidTransition";
    public static final String ORGANIZATION_SLUG_TAKEN = "organization.slugTaken";
    public static final String ORGANIZATION_SLUG_LOCKED = "organization.slugLocked";
    public static final String ORGANIZATION_READ_ONLY = "organization.readOnly";
    public static final String ORGANIZATION_SUSPENDED = "organization.suspended";
    public static final String ORGANIZATION_ARCHIVED = "organization.archived";

    // F-004 invitations
    public static final String INVITATION_NOT_FOUND = "invitation.notFound";
    public static final String INVITATION_EXPIRED = "invitation.expired";
    public static final String INVITATION_ALREADY_USED = "invitation.alreadyUsed";
    public static final String INVITATION_REVOKED = "invitation.revoked";
    public static final String INVITATION_ORGANIZATION_UNAVAILABLE = "invitation.organizationUnavailable";
    public static final String INVITATION_ALREADY_PENDING = "invitation.alreadyPending";
    public static final String INVITATION_NOT_PENDING = "invitation.notPending";
    /** F-004 AC-22: the invited account already has this role in this organization. */
    public static final String INVITATION_ALREADY_MEMBER = "invitation.alreadyMember";

    public static final String INVITATION_EMAIL_MISMATCH = "invitation.emailMismatch";

    // F-006 / ADR-0013: the account is bound to another organization (staff/family rule)
    public static final String INVITATION_ACCOUNT_IN_OTHER_ORGANIZATION = "invitation.accountInOtherOrganization";

    // F-107 staff accounts
    public static final String INVITATION_NO_LONGER_VALID = "invitation.noLongerValid";
    public static final String STAFF_MEMBER_NOT_FOUND = "staff.memberNotFound";
    /** F-111: the person has no active TEACHER access in this establishment. */
    public static final String TEACHER_NO_ACCESS = "teacher.noAccess";

    public static final String STAFF_ACCESS_NOT_ALLOWED = "staff.accessNotAllowed";
    public static final String STAFF_ACCESS_EXISTS = "staff.accessExists";
    public static final String STAFF_ACCESS_STOPPED = "staff.accessStopped";
    public static final String STAFF_OWN_ACCESS = "staff.ownAccess";
    public static final String STAFF_ACCOUNT_UNAVAILABLE = "staff.accountUnavailable";

    /**
     * Non-403 codes audited with outcome {@code denied} rather than {@code error} (F-006 design 5.4): a
     * business rule refused the action, nothing failed.
     */
    public static final Set<String> DENIED_CODES = Set.of(
            INVITATION_ACCOUNT_IN_OTHER_ORGANIZATION,
            INVITATION_NO_LONGER_VALID,
            STAFF_OWN_ACCESS,
            STAFF_ACCOUNT_UNAVAILABLE);

    // F-101 establishments and academic structure
    public static final String COLLECTION_LIMIT_EXCEEDED = "collection.limitExceeded";
    public static final String ESTABLISHMENT_NOT_FOUND = "establishment.notFound";
    public static final String ESTABLISHMENT_DUPLICATE_NAME = "establishment.duplicateName";
    public static final String ESTABLISHMENT_IN_USE = "establishment.inUse";
    public static final String ACADEMIC_YEAR_NOT_FOUND = "academicYear.notFound";
    public static final String ACADEMIC_YEAR_DUPLICATE_LABEL = "academicYear.duplicateLabel";
    public static final String ACADEMIC_YEAR_OVERLAP = "academicYear.overlap";
    public static final String ACADEMIC_YEAR_IN_USE = "academicYear.inUse";
    public static final String OFFERED_LEVEL_NOT_FOUND = "offeredLevel.notFound";
    public static final String OFFERED_LEVEL_IN_USE = "offeredLevel.inUse";
    // F-201 subjects and coefficients; the last four are field codes
    public static final String SUBJECT_NOT_FOUND = "subject.notFound";
    public static final String SUBJECT_DUPLICATE_NAME = "subject.duplicateName";
    public static final String SUBJECT_IN_USE = "subject.inUse";
    public static final String LEVEL_HAS_SUBJECTS = "level.hasSubjects";
    public static final String SUBJECT_UNKNOWN = "subject.unknown";
    public static final String SUBJECT_REPEATED = "subject.repeated";
    public static final String COEFFICIENT_OUT_OF_RANGE = "coefficient.outOfRange";
    public static final String COEFFICIENT_NOT_ALLOWED = "coefficient.notAllowed";
    public static final String CLASS_NOT_FOUND = "class.notFound";
    public static final String CLASS_DUPLICATE_NAME = "class.duplicateName";
    public static final String CLASS_IN_USE = "class.inUse";
    /** F-201, field code: the classes must be of one level. */
    public static final String CLASS_LEVELS_DIFFER = "class.levelsDiffer";

    public static final String SERVICE_NOT_FOUND = "service.notFound";
    public static final String SERVICE_DUPLICATE_NAME = "service.duplicateName";
    public static final String SERVICE_IN_USE = "service.inUse";
    public static final String SETUP_STEP_INCOMPLETE = "setup.stepIncomplete";
    public static final String SETUP_INCOMPLETE = "setup.incomplete";

    // F-101 field codes (errors[].code)
    public static final String ACADEMIC_YEAR_LABEL_FORMAT = "academicYear.labelFormat";
    public static final String ACADEMIC_YEAR_END_BEFORE_START = "academicYear.endBeforeStart";
    public static final String ACADEMIC_YEAR_TOO_LONG = "academicYear.tooLong";
    public static final String TERM_COUNT = "term.count";
    public static final String TERM_ORDINAL = "term.ordinal";
    public static final String TERM_END_BEFORE_START = "term.endBeforeStart";
    public static final String TERM_OUTSIDE_YEAR = "term.outsideYear";
    public static final String TERM_OVERLAP = "term.overlap";
    public static final String CATALOG_UNKNOWN_LEVEL = "catalog.unknownLevel";
    public static final String OFFERED_LEVEL_SECTION_REQUIRED = "offeredLevel.sectionRequired";
    public static final String OFFERED_LEVEL_SECTION_NOT_ALLOWED = "offeredLevel.sectionNotAllowed";
    public static final String CLASS_OFFERED_LEVEL_INVALID = "class.offeredLevelInvalid";

    // F-102 students, families, guardians (design 9.4)
    public static final String STUDENT_NOT_FOUND = "student.notFound";
    public static final String FAMILY_NOT_FOUND = "family.notFound";
    public static final String GUARDIAN_NOT_FOUND = "guardian.notFound";
    public static final String GUARDIAN_PHONE_IN_USE = "guardian.phoneInUse";
    public static final String GUARDIAN_CANNOT_REMOVE_PRIMARY = "guardian.cannotRemovePrimary";
    public static final String FAMILY_GUARDIAN_LIMIT = "family.guardianLimit";
    public static final String FAMILY_IN_USE = "family.inUse";
    public static final String STUDENT_POSSIBLE_DUPLICATE = "student.possibleDuplicate";
    public static final String STUDENT_MATRICULE_IN_USE = "student.matriculeInUse";
    public static final String STUDENT_IN_USE = "student.inUse";
    public static final String STUDENT_INVALID_STATUS = "student.invalidStatus";

    // F-102 field codes (errors[].code); PHONE_INVALID is also the top-level code of the phone lookup
    public static final String PERSON_NAME_MISSING = "person.nameMissing";
    public static final String PERSON_FIRST_NAME_MISSING = "person.firstNameMissing";
    public static final String PERSON_LAST_NAME_MISSING = "person.lastNameMissing";
    public static final String PERSON_LATIN_ONLY = "person.latinOnly";
    public static final String PERSON_ARABIC_ONLY = "person.arabicOnly";
    public static final String PHONE_INVALID = "phone.invalid";
    public static final String EMAIL_INVALID = "email.invalid";
    public static final String GUARDIAN_PHONE_REQUIRED_FOR_PRIMARY = "guardian.phoneRequiredForPrimary";
    public static final String FAMILY_PRIMARY_GUARDIAN_REQUIRED = "family.primaryGuardianRequired";
    public static final String FAMILY_ADDRESS_TOO_LONG = "family.addressTooLong";
    public static final String STUDENT_BIRTH_DATE_OUT_OF_RANGE = "student.birthDateOutOfRange";
    public static final String STUDENT_MATRICULE_FORMAT = "student.matriculeFormat";
    public static final String STUDENT_NOTES_TOO_LONG = "student.notesTooLong";
    public static final String STUDENT_ARCHIVE_DATE_IN_FUTURE = "student.archiveDateInFuture";
    public static final String STUDENT_NUMBERING_PREFIX_FORMAT = "studentNumbering.prefixFormat";

    // F-103 enrollment
    public static final String ACADEMIC_YEAR_CLOSED = "academicYear.closed";
    public static final String ENROLLMENT_NOT_FOUND = "enrollment.notFound";
    public static final String ENROLLMENT_ALREADY_ENROLLED = "enrollment.alreadyEnrolled";
    public static final String ENROLLMENT_ENDED = "enrollment.ended";
    public static final String ENROLLMENT_IN_USE = "enrollment.inUse";
    public static final String CLASS_OVER_CAPACITY = "class.overCapacity";
    public static final String CLASS_HAS_STUDENTS = "class.hasStudents";

    // F-103 field codes (errors[].code)
    public static final String ENROLLMENT_LEVEL_INVALID = "enrollment.levelInvalid";
    public static final String ENROLLMENT_CLASS_INVALID = "enrollment.classInvalid";
    public static final String ENROLLMENT_DATE_INVALID = "enrollment.dateInvalid";
    public static final String ENROLLMENT_NOT_CANDIDATE = "enrollment.notCandidate";

    // F-104 fees
    public static final String FEE_PLAN_NOT_FOUND = "feePlan.notFound";
    public static final String FEE_PLAN_ALREADY_EXISTS = "feePlan.alreadyExists";
    public static final String FEE_PLAN_ACTIVE = "feePlan.active";
    public static final String FEE_PLAN_NOT_ACTIVE = "feePlan.notActive";
    public static final String FEE_PLAN_INCOMPLETE = "feePlan.incomplete";
    public static final String FEE_NOT_FOUND = "fee.notFound";
    public static final String FEE_DUPLICATE_SERVICE = "fee.duplicateService";
    public static final String FEE_IN_USE = "fee.inUse";

    public static final String SERVICE_NOT_PRICED = "service.notPriced";
    public static final String SERVICE_HAS_SUBSCRIBERS = "service.hasSubscribers";
    public static final String SUBSCRIPTION_NOT_FOUND = "subscription.notFound";
    public static final String SUBSCRIPTION_OVERLAP = "subscription.overlap";
    public static final String STUDENT_DISCOUNT_NOT_FOUND = "studentDiscount.notFound";
    public static final String STUDENT_DISCOUNT_OVERLAP = "studentDiscount.overlap";
    public static final String FAMILY_ALREADY_STAFF = "family.alreadyStaff";
    public static final String FEE_REVIEW_NOT_FOUND = "feeReview.notFound";
    public static final String FEE_REVIEW_DECIDED = "feeReview.decided";

    public static final String INSTALLMENT_NOT_FOUND = "installment.notFound";
    public static final String INSTALLMENT_CANCELLED = "installment.cancelled";
    public static final String INSTALLMENT_PAID = "installment.paid";
    public static final String INSTALLMENT_ALREADY_DUE = "installment.alreadyDue";

    // F-104 field codes (errors[].code)
    public static final String FEE_MONTH_INVALID = "fee.monthInvalid";
    public static final String FEE_PERIOD_INVALID = "fee.periodInvalid";
    public static final String FEE_PRICE_MISSING = "fee.priceMissing";
    public static final String FEE_SERVICE_REQUIRED = "fee.serviceRequired";
    public static final String SUBSCRIPTION_NOT_ENROLLED = "subscription.notEnrolled";
    public static final String DISCOUNT_RATE_OR_AMOUNT = "discount.rateOrAmount";

    // F-105 payments
    public static final String PAYMENT_NOT_FOUND = "payment.notFound";
    public static final String PAYMENT_EXCEEDS_INSTALLMENT = "payment.exceedsInstallment";
    public static final String PAYMENT_POSSIBLE_DUPLICATE = "payment.possibleDuplicate";
    public static final String PAYMENT_KEY_REUSED = "payment.keyReused";
    public static final String PAYMENT_ACADEMIC_YEAR_MISSING = "payment.academicYearMissing";
    public static final String RECEIPT_ARABIC_NAME_MISSING = "receipt.arabicNameMissing";
    public static final String PAYMENT_CANCELLED = "payment.cancelled";
    public static final String PAYMENT_REFUNDED = "payment.refunded";
    public static final String PAYMENT_MEANS_NOT_FOUND = "paymentMeans.notFound";
    public static final String CHEQUE_INVALID_STATUS = "cheque.invalidStatus";
    public static final String CHEQUE_REFUNDED = "cheque.refunded";
    public static final String CREDIT_USE_NOT_FOUND = "creditUse.notFound";
    public static final String CREDIT_USE_UNDONE = "creditUse.undone";
    public static final String REFUND_NOT_FOUND = "refund.notFound";
    public static final String REFUND_EXCEEDS_CREDIT = "refund.exceedsCredit";
    public static final String REFUND_CANCELLED = "refund.cancelled";
    public static final String CREDIT_USE_EXCEEDS_CREDIT = "creditUse.exceedsCredit";

    // F-106
    public static final String CHEQUE_DEPOSITED = "cheque.deposited";
    public static final String PAYMENT_CREDIT_AVAILABLE = "payment.creditAvailable";
    public static final String PAYMENT_UNDO_NOT_ALLOWED = "payment.undoNotAllowed";

    // F-105 field codes (errors[].code)
    public static final String PAYMENT_DATE_NOT_ALLOWED = "payment.dateNotAllowed";
    public static final String PAYMENT_OTHER_ESTABLISHMENT = "payment.otherEstablishment";
    public static final String PAYMENT_SHARING_MISMATCH = "payment.sharingMismatch";

    // F-109 import: field codes of `file`, then conflicts
    public static final String IMPORT_NOT_XLSX = "import.notXlsx";
    // F-110: with the codes of the import, on the field "file"
    public static final String OPENING_BALANCE_NOT_THE_FILE = "openingBalance.notTheFile";
    public static final String OPENING_BALANCE_OTHER_START = "openingBalance.otherStart";
    public static final String IMPORT_EMPTY = "import.empty";
    public static final String IMPORT_NO_NAME_COLUMN = "import.noNameColumn";
    public static final String IMPORT_TOO_MANY_ROWS = "import.tooManyRows";
    public static final String IMPORT_TOO_LARGE = "import.tooLarge";
    public static final String IMPORT_NOT_FOUND = "import.notFound";
    public static final String IMPORT_CHANGED = "import.changed";
    public static final String IMPORT_CHANGED_SINCE = "import.changedSince";
    public static final String IMPORT_ALREADY_UNDONE = "import.alreadyUndone";

    /** Audit-only code (never an HTTP response): the invitation email could not be handed to the provider. */
    public static final String MAIL_DELIVERY_FAILED = "mail.deliveryFailed";

    /** Field-level validation codes ({@code errors[].code}). */
    public static final String VALIDATION_REQUIRED = "validation.required";

    public static final String VALIDATION_INVALID = "validation.invalid";
    public static final String VALIDATION_TOO_LONG = "validation.tooLong";
    public static final String VALIDATION_FORMAT = "validation.format";

    private ProblemCodes() {}
}
