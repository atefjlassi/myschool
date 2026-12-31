# Backend conventions

Stack: Java 21, Spring Boot 4.2 (Spring Framework 7, Hibernate 7, Jackson 3), Maven, PostgreSQL, Flyway, Spring Modulith, MapStruct, Lombok, Keycloak (OAuth2 resource server).

## Architecture: modular monolith (ADR-0001)
Base package `com.myschool`. One top-level package per module; other modules access it only through its public API (root package) or events.

| Module | Owns |
|---|---|
| `platform` | Tenants (organizations), establishments, subscriptions, platform admin |
| `identity` | Users, roles, Keycloak sync, current-user/tenant context |
| `academic` | Academic years, terms, cycles, levels, sections, classes, subjects, coefficients |
| `student` | Students, guardians, enrollment |
| `finance` | Fee plans, invoices, payments (cash/cheque/transfer), receipts |
| `attendance` | Absences, lateness, justifications |
| `grading` | Evaluations, marks, averages, report cards (bulletins) |
| `teaching` | Link between teachers and classes, "Mes classes" (ADR-0029). Above `identity`, `academic` and `student`: none of them depends on it |
| `communication` | Announcements, notifications (email/SMS) |
| `shared` | Base entity, tenant plumbing, errors, audit — no business logic |

`ApplicationModules.of(MySchoolApplication.class).verify()` runs in tests: boundary violations fail the build.

Inside a module:
```
com.myschool.<module>
├── <Module>Api.java / events      # public surface
├── internal/domain/               # entities, repositories
├── internal/service/
├── internal/web/                  # controllers implement generated OpenAPI interfaces
└── internal/mapper/               # MapStruct
```

## Rules
- DI: `@RequiredArgsConstructor` + `final` fields. Never `@Autowired`.
- Entities: `@Getter @Setter @Builder @NoArgsConstructor @AllArgsConstructor`. Never `@Data`. Extend `TenantAwareEntity` (has `@TenantId tenantId`, audit fields, `@Version`).
- DTOs are generated from OpenAPI; hand-written internal DTOs use `@Data @Builder @NoArgsConstructor @AllArgsConstructor`.
- Money: `BigDecimal`, scale 3, `RoundingMode.HALF_UP`, column `NUMERIC(12,3)`. Never `double`/`float`.
- Averages/grades: `BigDecimal`, scale 2.
- IDs: `UUID`.
- Every controller method has `@PreAuthorize` with an explicit role. No endpoint is open by default.
- Errors: RFC 9457 `ProblemDetail`, with an i18n `code` (frontend translates; backend never returns user-facing FR/AR text except in generated PDFs).
- Native/JdbcClient queries on `membership` must always filter `tenant_id` (the self-read policy also returns the caller's rows in other tenants).
- Native/JdbcClient queries on `invitation` must always filter `tenant_id` or `token_hash` (the `invitation_token_read` policy exposes the row matching the current token hash).
- Audit: use `AuditLog` (`record` in the business transaction, `recordIndependently`/`guard` for denied/error); never write PII into audit rows (ADR-0010).
- Schema changes only via Flyway: `src/main/resources/db/migration/V<yyyyMMddHHmm>__<snake_description>.sql`. Never edit a committed migration.
- No PII in logs (names, phone numbers, CIN).

## Tests
- JUnit 5, Mockito, AssertJ (`assertThat` only — never `assertEquals`), MockMvc.
- Integration tests use Testcontainers PostgreSQL.
- **Every new repository/endpoint gets a tenant-isolation test**: data created in tenant A is invisible from tenant B.
- Naming: `methodName_condition_expectedResult`.

## Commands
- `mvn verify` — build + all tests
- `mvn spotless:apply` — format
- `mvn spring-boot:run -Dspring-boot.run.profiles=local`
