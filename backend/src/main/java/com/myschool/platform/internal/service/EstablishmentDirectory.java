package com.myschool.platform.internal.service;

import com.myschool.platform.EstablishmentApi;
import com.myschool.platform.EstablishmentSummary;
import com.myschool.platform.internal.domain.Establishment;
import com.myschool.platform.internal.domain.EstablishmentRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** {@link EstablishmentApi} over the current tenant's establishments. */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class EstablishmentDirectory implements EstablishmentApi {

    private final EstablishmentRepository repository;

    @Override
    public Optional<EstablishmentSummary> findSummary(UUID establishmentId) {
        return repository.findById(establishmentId).map(EstablishmentDirectory::summary);
    }

    @Override
    public List<EstablishmentSummary> findAll() {
        return repository.findAllByOrderByCreatedAtAscIdAsc().stream()
                .map(EstablishmentDirectory::summary)
                .toList();
    }

    @Override
    public boolean exists(UUID establishmentId) {
        return repository.existsById(establishmentId);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean lock(UUID establishmentId) {
        return repository.findForUpdateById(establishmentId).isPresent();
    }

    static EstablishmentSummary summary(Establishment e) {
        return new EstablishmentSummary(e.getId(), e.getNameFr(), e.getNameAr(), List.copyOf(e.getCycles()));
    }
}
