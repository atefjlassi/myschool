package com.myschool.finance.internal.web;

import com.myschool.api.OpeningBalanceFilesApi;
import com.myschool.api.model.OpeningBalanceFilePreview;
import com.myschool.api.model.OpeningBalanceFileRequest;
import com.myschool.finance.internal.service.OpeningBalanceFileService;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** The Excel file of the opening balances (F-110). The upload is limited by {@code spring.servlet.multipart}. */
@RestController
@RequiredArgsConstructor
class OpeningBalanceFileController implements OpeningBalanceFilesApi {

    private static final MediaType XLSX =
            MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");

    private final OpeningBalanceFileService service;

    /** Never cached: it holds names of minors. */
    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Resource> createOpeningBalanceFile(UUID establishmentId, OpeningBalanceFileRequest request) {
        byte[] file = service.create(
                establishmentId,
                request.getSchoolClassId(),
                request.getLanguage() == OpeningBalanceFileRequest.LanguageEnum.AR);
        return ResponseEntity.ok()
                .contentType(XLSX)
                .cacheControl(CacheControl.noStore())
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment()
                                .filename("soldes-ouverture.xlsx")
                                .build()
                                .toString())
                .body(new ByteArrayResource(file));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<OpeningBalanceFilePreview> previewOpeningBalanceFile(
            UUID establishmentId, MultipartFile file) {
        try {
            return ResponseEntity.ok(service.preview(establishmentId, file.getOriginalFilename(), file.getBytes()));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
