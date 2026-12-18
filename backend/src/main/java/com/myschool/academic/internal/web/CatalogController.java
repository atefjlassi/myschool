package com.myschool.academic.internal.web;

import com.myschool.academic.internal.service.CatalogService;
import com.myschool.api.CatalogApi;
import com.myschool.api.model.Catalog;
import java.util.concurrent.TimeUnit;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.context.request.ServletWebRequest;

/** {@code GET /api/v1/catalog/cycles} (F-101 AC-11, AC-12): global, read-only, cacheable per release. */
@RestController
@RequiredArgsConstructor
class CatalogController implements CatalogApi {

    private final CatalogService catalogService;

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<Catalog> getCatalog() {
        CatalogService.Snapshot snapshot = catalogService.catalog();
        String etag = "\"" + snapshot.version() + "\"";
        CacheControl cacheControl = CacheControl.maxAge(1, TimeUnit.HOURS).cachePrivate();
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes
                && new ServletWebRequest(attributes.getRequest()).checkNotModified(etag)) {
            return ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(etag)
                    .cacheControl(cacheControl)
                    .build();
        }
        return ResponseEntity.ok().eTag(etag).cacheControl(cacheControl).body(AcademicWebMapper.toCatalog(snapshot));
    }
}
