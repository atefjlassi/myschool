package com.myschool.platform.internal.web;

import com.myschool.api.EstablishmentsApi;
import com.myschool.api.model.Establishment;
import com.myschool.api.model.EstablishmentCreateRequest;
import com.myschool.api.model.EstablishmentPage;
import com.myschool.api.model.EstablishmentUpdateRequest;
import com.myschool.platform.internal.service.EstablishmentService;
import com.myschool.shared.web.PresentFieldsAdvice;
import java.net.URI;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /api/v1/establishments/**} (F-101 step 2, AC-2, AC-10): only {@code OWNER} writes;
 * {@code {establishmentId}} operations check the establishment scope (ADR-0014).
 */
@RestController
@RequiredArgsConstructor
class EstablishmentController implements EstablishmentsApi {

    private final EstablishmentService establishmentService;

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<EstablishmentPage> listEstablishments(Integer page, Integer size, String sort) {
        return ResponseEntity.ok(SetupWebMapper.toPage(establishmentService.list(page, size, sort)));
    }

    @Override
    @PreAuthorize("hasRole('OWNER')")
    public ResponseEntity<Establishment> createEstablishment(EstablishmentCreateRequest request) {
        Establishment created = SetupWebMapper.toDto(establishmentService.create(SetupWebMapper.toData(request)));
        return ResponseEntity.created(URI.create(PATH_GET_ESTABLISHMENT.replace(
                        "{establishmentId}", created.getId().toString())))
                .body(created);
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER', 'DIRECTOR')")
    public ResponseEntity<Establishment> getEstablishment(UUID establishmentId) {
        return ResponseEntity.ok(SetupWebMapper.toDto(establishmentService.get(establishmentId)));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER')")
    public ResponseEntity<Establishment> updateEstablishment(UUID establishmentId, EstablishmentUpdateRequest request) {
        return ResponseEntity.ok(SetupWebMapper.toDto(establishmentService.update(
                establishmentId, SetupWebMapper.toData(request, PresentFieldsAdvice.present()))));
    }

    @Override
    @PreAuthorize("@establishmentAccess.can(#establishmentId, 'OWNER')")
    public ResponseEntity<Void> deleteEstablishment(UUID establishmentId, Long version) {
        establishmentService.delete(establishmentId, version);
        return ResponseEntity.noContent().build();
    }
}
