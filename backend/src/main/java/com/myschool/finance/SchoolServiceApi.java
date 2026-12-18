package com.myschool.finance;

import java.util.List;
import java.util.UUID;

/** Public API of finance for school services (F-104 pricing), current tenant only. */
public interface SchoolServiceApi {

    /** Active services of an establishment, in display order. */
    List<SchoolServiceRef> findActive(UUID establishmentId);
}
