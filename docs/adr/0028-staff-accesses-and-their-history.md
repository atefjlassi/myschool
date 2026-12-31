# ADR-0028: A staff access is replaced, never edited, and has its own history

**Status:** accepted · 2026-12-30 · F-107 (Gate 2); builds on ADR-0010 (audit), ADR-0011 (invitations), ADR-0013 (one organization per staff account), ADR-0014 (establishment scope); detail in `docs/features/F-107-staff-accounts.md`, section "Design"

## Context
- Owners and directors give, change and stop accesses. An access is one `membership` row: a role, and one school or all schools.
- The owner wants to read, for each person, who did what, with the role and the school **at that time**.
- `audit_event` holds ids and codes only (ADR-0010). A row that says "membership X changed" does not say from what to what, and X may change again.
- `uq_membership_tenant_user_role_establishment` also covers revoked rows. Editing the role of a row in place can hit an old revoked row with the same values.
- An invitation to one school has always been accepted as an access to all schools, because only owners were invited.

## Decision
1. **Role and place of a membership never change.** A change revokes the old row and activates another one, new or revoked before, in one transaction. The id of the access changes with it.
2. **`staff_access_event`** (module `identity`, tenant-owned, RLS, insert-only) keeps the history that people read: action, role, place, previous role and place, who, when. Same transaction as the change. No name, no e-mail.
3. **`audit_event` is still written**, with ids only, for each action and each refusal. It is the proof; the new table is the page "Historique".
4. **The rights are one function**, `StaffAccessRules`: may this caller give this role in this place? Invite, resend, revoke, add, change, remove and stop all ask it, for the old and the new access.
5. **An invitation remembers its sender** (`invitation.sent_by`), and is checked again when it is accepted: the sender must still have the right to give this access.
6. **The staff list is one answer without pages.** The client filters and searches, so no name or e-mail is in a URL.
7. **The platform console sees and changes `OWNER` invitations only.**

## Alternatives rejected
- **Typed columns `role` and `place` in `audit_event`:** columns for one feature in a table shared by all modules.
- **Reading the history from `audit_event` and the current row:** wrong as soon as an access changes twice.
- **Role and place written in `audit_event.reason`:** a free text with a hidden format.
- **Editing the membership in place:** collides with revoked rows, and past events would show today's role.

## Consequences
+ The history is right for ever, and cannot show a refused acceptance, because refusals are never written in it.
+ The one-organization guard of ADR-0013 needs no change: it already counts active rows on insert and on update of `status`.
− Two rows are written for each action, one in each table.
− A school with one staff access or invitation, even an old one, cannot be deleted (`establishment.inUse`).
− An access stopped on one server is seen by another after at most 60 seconds (cache of F-002). There is one server today; with several, the cache needs a shared eviction.
