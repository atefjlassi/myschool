---
name: spring-module
description: Scaffold a backend aggregate (entity, repository, service, mapper, controller, migration, tests) in a Spring Modulith module following MySchool conventions. Use when adding a new entity/aggregate or a new module in backend/.
argument-hint: <module> <Aggregate>  e.g. finance Payment
---

# Scaffold `$ARGUMENTS`

Base package `com.myschool`. Module layout and rules: `backend/CLAUDE.md`.

## Files to produce
A **new module** needs `package-info.java` annotated with `@org.springframework.modulith.ApplicationModule` — module detection is `explicitly-annotated`, so an unannotated package is NOT a module and boundaries won't be checked.
```
com/myschool/<module>/
  package-info.java                      # @ApplicationModule (new module only)
  <Module>Api.java                       # only if other modules need it
  internal/domain/<Aggregate>.java
  internal/domain/<Aggregate>Repository.java
  internal/service/<Aggregate>Service.java
  internal/mapper/<Aggregate>Mapper.java
  internal/web/<Aggregate>Controller.java   # implements generated <Aggregate>sApi
src/main/resources/db/migration/V<yyyyMMddHHmm>__create_<table>.sql
src/test/java/com/myschool/<module>/...
```

## Templates

Entity:
```java
@Entity
@Table(name = "payment")
@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor
public class Payment extends TenantAwareEntity {
    @Column(nullable = false, precision = 12, scale = 3)
    private BigDecimal amount;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentMethod method;
}
```

Service:
```java
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class PaymentService {
    private final PaymentRepository paymentRepository;
    private final PaymentMapper paymentMapper;

    @Transactional
    public PaymentDto record(RecordPaymentRequest request) { ... }
}
```

Controller:
```java
@RestController
@RequiredArgsConstructor
class PaymentController implements PaymentsApi {
    private final PaymentService paymentService;

    @Override
    @PreAuthorize("hasAnyRole('SECRETARY','ACCOUNTANT','OWNER')")
    public ResponseEntity<PaymentDto> recordPayment(RecordPaymentRequest request) { ... }
}
```

Mapper: MapStruct `@Mapper(componentModel = "spring")`, never map `tenantId` from requests.

Migration:
```sql
CREATE TABLE payment (
    id               UUID PRIMARY KEY,
    tenant_id        UUID           NOT NULL,
    establishment_id UUID           NOT NULL,
    amount           NUMERIC(12,3)  NOT NULL CHECK (amount > 0),
    method           VARCHAR(20)    NOT NULL,
    created_at       TIMESTAMPTZ    NOT NULL,
    created_by       VARCHAR(100)   NOT NULL,
    updated_at       TIMESTAMPTZ,
    updated_by       VARCHAR(100),
    version          BIGINT         NOT NULL DEFAULT 0
);
CREATE INDEX ix_payment_tenant_establishment ON payment (tenant_id, establishment_id);
```

## Tests (mandatory)
- `<Aggregate>ServiceTest` — Mockito, AssertJ, business rules.
- `<Aggregate>ControllerTest` — MockMvc: 2xx, 400 validation, 403 wrong role.
- `<Aggregate>TenantIsolationIT` — Testcontainers: create in tenant A, query as tenant B → not found / empty.
- Keep `ModularityTest` (`ApplicationModules.of(...).verify()`) green.

Run `mvn spotless:apply` and `mvn verify` at the end.
