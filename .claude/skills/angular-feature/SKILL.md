---
name: angular-feature
description: Scaffold an Angular feature (lazy route, signal store, list/detail/form components, FR/AR translations, role guard, tests) following MySchool frontend conventions. Use when adding a new screen or feature area in frontend/.
argument-hint: <feature-name>  e.g. payments
---

# Scaffold feature `$ARGUMENTS`

Rules: `frontend/CLAUDE.md`. Terms: `docs/product/glossary.md`.

## Files
```
src/app/features/<name>/
  <name>.routes.ts
  data/<name>.store.ts
  ui/<name>-list.component.ts
  ui/<name>-form.component.ts
  ui/<name>-detail.component.ts   # if needed
```
Register the lazy route in `app.routes.ts` with `canMatch: [roleGuard([...roles from x-roles])]`.

## Store pattern
```ts
@Injectable()
export class PaymentsStore {
  private readonly api = inject(PaymentsApiService); // generated
  readonly filter = signal<PaymentFilter>({ page: 0, size: 20 });
  readonly payments = rxResource({
    params: () => this.filter(),
    stream: ({ params }) => this.api.listPayments(params),
  });
  readonly total = computed(() => this.payments.value()?.totalElements ?? 0);
}
```
(Adapt to the resource API of the installed Angular version.)

## Components
- Standalone, `OnPush`, `inject()`, signal inputs/outputs, `@if/@for`.
- Angular Material table + paginator for lists; reactive typed forms; `mat-error` with translated messages.
- Empty state, loading state, error state (translated ProblemDetail `code`).
- Text only via `{{ 'payments.list.title' | transloco }}`.

## i18n
Add keys under `<name>.*` to `src/assets/i18n/fr.json` and `ar.json`. Same key set in both — a test checks parity.

## RTL
Logical CSS properties only; directional icons use the `flipRtl` class.

## Tests
- Store test (mock generated API).
- Component test rendering in `fr` and in `ar` (assert `dir="rtl"` and that key labels render).
