package com.myschool.student.internal.service;

import com.myschool.api.model.StudentNumberingUpdateRequest;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.StudentAuditActions;
import com.myschool.student.internal.domain.MatriculeSequencer;
import com.myschool.student.internal.domain.StudentNumbering;
import com.myschool.student.internal.domain.StudentNumberingRepository;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * Settings → Matricules (F-102 AC-27, design 5): read (OWNER, DIRECTOR) and update prefix/width (OWNER).
 * The row is created lazily ({@code ensureSettingsRow}), then read as an entity; {@code nextMatricule} is a
 * preview (no lock, may be overtaken). {@code next_number} is never changed here.
 */
@Service
@RequiredArgsConstructor
public class StudentNumberingService {

    private final MatriculeSequencer sequencer;
    private final StudentNumberingRepository repository;
    private final AuditLog auditLog;
    private final Transactions transactions;
    private final TenantContext tenantContext;

    public com.myschool.api.model.StudentNumbering get() {
        return transactions.inTransaction(() -> view(load()));
    }

    public com.myschool.api.model.StudentNumbering update(StudentNumberingUpdateRequest request) {
        AuditEntry entry = AuditEntry.builder(StudentAuditActions.STUDENT_NUMBERING_UPDATED)
                .tenantId(tenantContext.requireTenant())
                .target(StudentAuditActions.TARGET_ORGANIZATION, tenantContext.requireTenant())
                .build();
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    StudentNumbering numbering = load();
                    StudentService.checkVersion(numbering.getVersion(), request.getVersion());
                    List<ApiProblem.FieldError> errors = new ArrayList<>();
                    String prefix = request.getPrefix() == null ? "" : request.getPrefix();
                    if (!MatriculeSequencer.PREFIX_FORMAT.matcher(prefix).matches()) {
                        errors.add(new ApiProblem.FieldError("prefix", ProblemCodes.STUDENT_NUMBERING_PREFIX_FORMAT));
                    }
                    Integer width = request.getWidth();
                    if (width == null || width < MatriculeSequencer.MIN_WIDTH || width > MatriculeSequencer.MAX_WIDTH) {
                        errors.add(new ApiProblem.FieldError("width", ProblemCodes.VALIDATION_INVALID));
                    }
                    StudentRules.throwIfAny(errors);
                    numbering.setPrefix(prefix);
                    numbering.setWidth(width);
                    repository.saveAndFlush(numbering);
                    auditLog.record(entry);
                    return view(numbering);
                }));
    }

    private StudentNumbering load() {
        sequencer.ensureSettingsRow();
        return repository.findFirstByOrderByIdAsc().orElseThrow();
    }

    private com.myschool.api.model.StudentNumbering view(StudentNumbering numbering) {
        MatriculeSequencer.Settings settings =
                new MatriculeSequencer.Settings(numbering.getPrefix(), numbering.getWidth(), numbering.getNextNumber());
        return new com.myschool.api.model.StudentNumbering()
                .prefix(numbering.getPrefix())
                .width(numbering.getWidth())
                .nextNumber(numbering.getNextNumber())
                .nextMatricule(sequencer.preview(settings))
                .version(numbering.getVersion());
    }
}
