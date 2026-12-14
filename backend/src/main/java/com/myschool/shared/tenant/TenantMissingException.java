package com.myschool.shared.tenant;

import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import org.springframework.http.HttpStatus;

/** No active tenant in the current scope: {@code 403 tenant.missing}. */
public class TenantMissingException extends ApiProblemException {

    public TenantMissingException() {
        super(HttpStatus.FORBIDDEN, ProblemCodes.TENANT_MISSING, "No active tenant in the current scope");
    }
}
