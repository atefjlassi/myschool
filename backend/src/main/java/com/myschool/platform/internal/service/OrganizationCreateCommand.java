package com.myschool.platform.internal.service;

import java.time.LocalDate;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.ToString;

/** Create request after bean validation (generated DTO mapped by the web layer). */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OrganizationCreateCommand {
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
}
