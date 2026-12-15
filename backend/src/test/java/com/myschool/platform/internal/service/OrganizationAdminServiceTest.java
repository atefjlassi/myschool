package com.myschool.platform.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.web.FieldValidationException;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Sort;

/** F-004 AC-10: list helpers (sort whitelist, LIKE escaping). */
class OrganizationAdminServiceTest {

    // AC-10
    @Test
    void sort_whitelistedField_directionAndIdTieBreak() {
        Sort sort = OrganizationAdminService.sort("legalNameFr,asc");

        assertThat(sort.getOrderFor("legalNameFr").getDirection()).isEqualTo(Sort.Direction.ASC);
        assertThat(sort.getOrderFor("id")).isNotNull();
        assertThat(OrganizationAdminService.sort(null).getOrderFor("createdAt").getDirection())
                .isEqualTo(Sort.Direction.DESC);
    }

    // AC-10: anything else is a 400
    @Test
    void sort_unknownField_throwsFieldValidation() {
        assertThatThrownBy(() -> OrganizationAdminService.sort("phone,asc"))
                .isInstanceOf(FieldValidationException.class);
        assertThatThrownBy(() -> OrganizationAdminService.sort("createdAt,up"))
                .isInstanceOf(FieldValidationException.class);
    }

    // AC-10: % and _ in the search term are literal
    @Test
    void escapeLike_wildcards_escaped() {
        assertThat(OrganizationAdminService.escapeLike("50%_a\\b")).isEqualTo("50\\%\\_a\\\\b");
    }
}
