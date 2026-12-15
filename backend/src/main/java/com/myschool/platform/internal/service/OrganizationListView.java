package com.myschool.platform.internal.service;

import java.util.List;

/** A page of organizations for the console list (AC-10). */
public record OrganizationListView(List<OrganizationView> content, int page, int size, long totalElements) {

    public int totalPages() {
        return (int) ((totalElements + size - 1) / size);
    }
}
