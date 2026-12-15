package com.myschool.platform.internal.service;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.ToString;

/**
 * Merge-patch of an organization: a property not in {@link #present} is unchanged; a present {@code
 * null} clears a nullable property (and is rejected on a required one).
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OrganizationPatch {

    public static final String SLUG = "slug";
    public static final String LEGAL_NAME_FR = "legalNameFr";
    public static final String LEGAL_NAME_AR = "legalNameAr";
    public static final String TAX_ID = "taxId";
    public static final String PHONE = "phone";
    public static final String EMAIL = "email";
    public static final String ADDRESS_FR = "addressFr";
    public static final String ADDRESS_AR = "addressAr";
    public static final String PLAN_MAX_STUDENTS = "planMaxStudents";
    public static final String PLAN_EXPIRES_ON = "planExpiresOn";

    private Long version;

    @Builder.Default
    private Set<String> present = new HashSet<>();

    private String slug;
    private String legalNameFr;
    private String legalNameAr;
    private String taxId;

    @ToString.Exclude
    private String phone;

    @ToString.Exclude
    private String email;

    @ToString.Exclude
    private String addressFr;

    @ToString.Exclude
    private String addressAr;

    private Integer planMaxStudents;
    private LocalDate planExpiresOn;

    public boolean has(String property) {
        return present.contains(property);
    }
}
