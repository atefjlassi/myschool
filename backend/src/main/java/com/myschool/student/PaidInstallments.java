package com.myschool.student;

/** What to do with later installments already paid or covered when a student leaves or changes level (F-105 AC-30). */
public enum PaidInstallments {
    /** They stay paid. */
    KEEP,
    /** Cancelled, or at the new price; what is too much becomes credit. */
    RELEASE,
    /** OWNER or DIRECTOR decides in "to verify". */
    LATER
}
