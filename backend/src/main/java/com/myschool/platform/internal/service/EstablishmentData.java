package com.myschool.platform.internal.service;

import com.myschool.platform.Cycle;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.ToString;

/**
 * Establishment fields of a create ({@code present} ignored) or merge-patch ({@code present} = the
 * properties sent; a present {@code null} clears a nullable property). PII excluded from toString.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class EstablishmentData {

    public static final String NAME_FR = "nameFr";
    public static final String NAME_AR = "nameAr";
    public static final String CYCLES = "cycles";
    public static final String ADDRESS_FR = "addressFr";
    public static final String ADDRESS_AR = "addressAr";
    public static final String PHONE = "phone";
    public static final String DIRECTOR_NAME_FR = "directorNameFr";
    public static final String DIRECTOR_NAME_AR = "directorNameAr";
    public static final String AUTHORIZATION_NUMBER = "authorizationNumber";

    private Long version;

    @Builder.Default
    private Set<String> present = new HashSet<>();

    private String nameFr;
    private String nameAr;
    private List<Cycle> cycles;

    @ToString.Exclude
    private String addressFr;

    @ToString.Exclude
    private String addressAr;

    @ToString.Exclude
    private String phone;

    @ToString.Exclude
    private String directorNameFr;

    @ToString.Exclude
    private String directorNameAr;

    private String authorizationNumber;

    public boolean has(String property) {
        return present.contains(property);
    }
}
