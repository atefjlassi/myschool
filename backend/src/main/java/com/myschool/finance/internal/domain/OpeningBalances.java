package com.myschool.finance.internal.domain;

/** What an opening balance is called wherever a fee has a name (F-110). The names are copied on receipts. */
public final class OpeningBalances {

    /** Period key of a debt from before the first month billed. */
    public static final String PERIOD = "OPENING";

    /** In the place of the kind of a fee: API and receipts. */
    public static final String KIND = "OPENING_BALANCE";

    public static final String NAME_FR = "Solde d'ouverture";

    /** [VERIFY] by a native speaker. */
    public static final String NAME_AR = "الرصيد الافتتاحي";

    /** What a student still owed, or had paid ahead. */
    public enum Kind {
        OWED,
        PAID_AHEAD
    }

    public enum Source {
        MANUAL,
        EXCEL
    }

    private OpeningBalances() {}
}
