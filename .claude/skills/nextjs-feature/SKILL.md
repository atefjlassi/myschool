---
name: nextjs-feature
description: Scaffold a Next.js feature (App Router routes under [locale], server-side data functions, Server Actions, client components, zod schemas, FR/AR messages, role checks, tests) following MySchool frontend conventions. Use when adding a new screen or feature area in frontend/.
argument-hint: <feature-name>  e.g. payments
---

# Scaffold feature `$ARGUMENTS`

Rules: `frontend/CLAUDE.md`, ADR-0007. Terms: `docs/product/glossary.md`.

## Files
```
src/app/[locale]/(app)/<name>/
  page.tsx            # Server Component: list (reads searchParams for page/filter)
  [id]/page.tsx       # detail (if needed)
  new/page.tsx        # create form page (if needed)
  loading.tsx  error.tsx
  actions.ts          # 'use server' — mutations
src/features/<name>/
  data.ts             # 'server-only' — typed calls via the API client
  schema.ts           # zod schemas shared by form + action
  <Name>Table.tsx     # presentational (server or client)
  <Name>Form.tsx      # 'use client' — react-hook-form + zodResolver
```

## Data function (server-only)
`api()` is created lazily on first use, so `next build` doesn't need `BACKEND_URL`.
```ts
import 'server-only';
import { api } from '@/lib/api/client';

export async function listPayments(params: { page: number; size: number }) {
  const { data, error } = await api().GET('/api/v1/payments', { params: { query: params } });
  if (error) throw toAppError(error); // ProblemDetail → typed error with i18n code
  return data;
}
```

## Server Action
```ts
'use server';
import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api/client';
import { requireRole } from '@/lib/auth';
import { recordPaymentSchema } from '@/features/payments/schema';

export async function recordPayment(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole(['SECRETARY', 'ACCOUNTANT', 'OWNER']); // from x-roles
  const parsed = recordPaymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: parsed.error.flatten().fieldErrors };
  const { error } = await api().POST('/api/v1/payments', { body: parsed.data });
  if (error) return { code: error.code };   // translated on the client
  revalidatePath('/[locale]/payments', 'page');
  return { ok: true };
}
```
(`requireRole`/session helpers arrive with F-003; until then leave a `// TODO(F-003)` and keep the call site.)

## UI
- Lists: shadcn `Table` + pagination via `searchParams` (shareable URLs).
- Forms: shadcn `Form` components, `useActionState`, field errors + translated `code`.
- Empty, loading (`loading.tsx`), error (`error.tsx`) states.
- Text via `getTranslations('<name>')` / `useTranslations('<name>')`.

## i18n
Add keys under `<name>.*` to `messages/fr.json` and `messages/ar.json` — same key set (parity test).

## RTL
Logical utilities only; directional icons `rtl:rotate-180`.

## Tests
- `schema.test.ts` — zod rules.
- Component tests for form/table rendered in `fr` and `ar` (assert `dir`, key labels).
- Playwright: extend `e2e/stub-backend` with the endpoint's contract-shaped responses; test the main flow.
