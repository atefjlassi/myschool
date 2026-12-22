package com.myschool.student.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.platform.OrganizationApi;
import com.myschool.platform.OrganizationPlan;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.student.StudentStatus;
import com.myschool.student.internal.domain.StudentRepository;
import java.time.LocalDate;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/** F-102 AC-36, review #5: {@code planUsage} only when the organization has a plan limit. */
class StudentPlanUsageTest {

    private static final UUID TENANT = UUID.randomUUID();

    private final StudentRepository studentRepository = mock(StudentRepository.class);
    private final OrganizationApi organizationApi = mock(OrganizationApi.class);
    private StudentSearchService service;

    @BeforeEach
    void setUp() {
        service = new StudentSearchService(
                mock(JdbcClient.class),
                mock(StudentAccess.class),
                mock(StudentViews.class),
                mock(StudentRules.class),
                mock(EnrollmentViews.class),
                mock(AcademicStructureApi.class),
                studentRepository,
                organizationApi,
                mock(TenantContext.class),
                mock(Transactions.class));
    }

    @Test
    void planUsage_noPlan_absent() {
        when(organizationApi.findPlan(TENANT)).thenReturn(Optional.empty());

        assertThat(service.planUsage(TENANT)).isNull();
        verifyNoInteractions(studentRepository);
    }

    @Test
    void planUsage_overLimit_exceeded() {
        when(organizationApi.findPlan(TENANT))
                .thenReturn(Optional.of(new OrganizationPlan(2, LocalDate.of(2027, 9, 30))));
        when(studentRepository.countByStatus(StudentStatus.ACTIVE)).thenReturn(3L);

        var usage = service.planUsage(TENANT);

        assertThat(usage.getActiveStudents()).isEqualTo(3);
        assertThat(usage.getMaxStudents()).isEqualTo(2);
        assertThat(usage.getExceeded()).isTrue();
    }

    @Test
    void planUsage_atLimit_notExceeded() {
        when(organizationApi.findPlan(TENANT))
                .thenReturn(Optional.of(new OrganizationPlan(3, LocalDate.of(2027, 9, 30))));
        when(studentRepository.countByStatus(StudentStatus.ACTIVE)).thenReturn(3L);

        assertThat(service.planUsage(TENANT).getExceeded()).isFalse();
    }
}
