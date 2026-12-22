package com.myschool.student.internal.web;

import com.myschool.api.StudentImportsApi;
import com.myschool.api.model.StudentImport;
import com.myschool.api.model.StudentImportPage;
import com.myschool.api.model.StudentImportPreview;
import com.myschool.api.model.StudentImportRequest;
import com.myschool.student.internal.service.StudentImportService;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** F-109: Excel import of students. The upload is limited by {@code spring.servlet.multipart}. */
@RestController
@RequiredArgsConstructor
class StudentImportController implements StudentImportsApi {

    private final StudentImportService service;

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentImportPreview> previewStudentImport(UUID establishmentId, MultipartFile file) {
        try {
            return ResponseEntity.ok(service.preview(establishmentId, file.getOriginalFilename(), file.getBytes()));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentImport> createStudentImport(UUID establishmentId, StudentImportRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(establishmentId, request));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR', 'SECRETARY')")
    public ResponseEntity<StudentImportPage> listStudentImports(UUID establishmentId, Integer page, Integer size) {
        return ResponseEntity.ok(service.list(establishmentId, page, size));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<StudentImport> undoStudentImport(UUID establishmentId, UUID studentImportId) {
        return ResponseEntity.ok(service.undo(establishmentId, studentImportId));
    }
}
