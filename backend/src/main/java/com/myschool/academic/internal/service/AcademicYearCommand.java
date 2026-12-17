package com.myschool.academic.internal.service;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** Creation or full replacement of an academic year and its terms. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AcademicYearCommand {

    private String label;
    private LocalDate startDate;
    private LocalDate endDate;

    @Builder.Default
    private List<TermCommand> terms = new ArrayList<>();

    /** Required by a replacement, ignored by a creation. */
    private Long version;

    /** One term of the request. */
    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TermCommand {
        private Integer ordinal;
        private LocalDate startDate;
        private LocalDate endDate;
    }
}
