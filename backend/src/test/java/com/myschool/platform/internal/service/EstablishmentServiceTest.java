package com.myschool.platform.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.myschool.platform.Cycle;
import com.myschool.platform.internal.domain.Establishment;
import com.myschool.platform.internal.domain.EstablishmentRepository;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.data.domain.Sort;

/** F-101 AC-2 / design 6.6: establishment business rules (Mockito). */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class EstablishmentServiceTest {

    private static final UUID TENANT = UUID.randomUUID();

    @Mock
    private EstablishmentRepository repository;

    @Mock
    private EstablishmentAccess establishmentAccess;

    @Mock
    private TenantContext tenantContext;

    @Mock
    private AuditLog auditLog;

    @Mock
    private Transactions transactions;

    private EstablishmentService service;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        service = new EstablishmentService(repository, establishmentAccess, tenantContext, auditLog, transactions);
        given(tenantContext.requireTenant()).willReturn(TENANT);
        given(auditLog.guard(any(), any())).willAnswer(call -> ((Supplier<Object>) call.getArgument(1)).get());
        given(transactions.inTransaction(any())).willAnswer(call -> ((Supplier<Object>) call.getArgument(0)).get());
        given(repository.saveAndFlush(any())).willAnswer(call -> call.getArgument(0));
    }

    // AC-2: name FR and at least one cycle; cycles sorted and de-duplicated; name AR optional
    @Test
    void create_valid_trimsSortsAndAudits() {
        Establishment created = service.create(EstablishmentData.builder()
                .nameFr("  École A  ")
                .cycles(Arrays.asList(Cycle.SECONDARY, Cycle.PRIMARY, Cycle.SECONDARY, null))
                .build());

        assertThat(created.getNameFr()).isEqualTo("École A");
        assertThat(created.getNameAr()).isNull();
        assertThat(created.getCycles()).containsExactly(Cycle.PRIMARY, Cycle.SECONDARY);
        ArgumentCaptor<AuditEntry> audit = ArgumentCaptor.forClass(AuditEntry.class);
        verify(auditLog).record(audit.capture());
        assertThat(audit.getValue().action()).isEqualTo("establishment.created");
        assertThat(audit.getValue().tenantId()).isEqualTo(TENANT);
        assertThat(audit.getValue().reason()).isNull();
    }

    // AC-2: blank name FR or no cycle -> field errors
    @Test
    void create_missingNameOrCycles_fieldErrors() {
        assertThatThrownBy(() -> service.create(EstablishmentData.builder()
                        .nameFr(" ")
                        .cycles(List.of(Cycle.PRIMARY))
                        .build()))
                .isInstanceOf(FieldValidationException.class)
                .hasMessageContaining("nameFr");
        assertThatThrownBy(() -> service.create(EstablishmentData.builder()
                        .nameFr("A")
                        .cycles(List.of())
                        .build()))
                .isInstanceOf(FieldValidationException.class)
                .hasMessageContaining("cycles");
        verify(repository, never()).saveAndFlush(any());
    }

    // Design 6.6: duplicate name FR -> 409 establishment.duplicateName, nothing saved
    @Test
    void create_duplicateName_conflict() {
        given(repository.existsByNameFr(eq("École A"), isNull())).willReturn(true);

        assertThatThrownBy(() -> service.create(EstablishmentData.builder()
                        .nameFr("École A")
                        .cycles(List.of(Cycle.PRIMARY))
                        .build()))
                .isInstanceOf(ApiProblemException.class)
                .extracting(e -> ((ApiProblemException) e).getCode())
                .isEqualTo("establishment.duplicateName");
        verify(repository, never()).saveAndFlush(any());
    }

    // Design 7: sort whitelist, default createdAt asc, id tie-break
    @Test
    void sort_values_whitelisted() {
        assertThat(EstablishmentService.sort(null))
                .isEqualTo(Sort.by(Sort.Direction.ASC, "createdAt").and(Sort.by(Sort.Direction.ASC, "id")));
        assertThat(EstablishmentService.sort("nameFr,desc").getOrderFor("nameFr"))
                .isEqualTo(Sort.Order.desc("nameFr"));
        assertThatThrownBy(() -> EstablishmentService.sort("phone,asc")).isInstanceOf(FieldValidationException.class);
    }
}
