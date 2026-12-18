package com.myschool.platform.internal.service;

import java.util.HashSet;
import java.util.Set;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.ToString;

/**
 * Owner merge-patch of the organization profile (F-101 design 6.1): only the legal/contact subset.
 * A property not in {@link #present} is unchanged; a present {@code null} clears a nullable one.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OrganizationProfilePatch {

    private Long version;

    @Builder.Default
    private Set<String> present = new HashSet<>();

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

    public boolean has(String property) {
        return present.contains(property);
    }
}
