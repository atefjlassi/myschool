package com.myschool.shared.audit;

import java.util.List;

/** A page of audit rows, newest first. */
public record AuditPage(List<AuditRecord> content, int page, int size, long totalElements) {

    public int totalPages() {
        return size == 0 ? 0 : (int) ((totalElements + size - 1) / size);
    }
}
