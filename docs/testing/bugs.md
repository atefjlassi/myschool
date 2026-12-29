# Bugs to fix

Found during the manual tests. They are collected here first and fixed later. No real name, e-mail or phone number in this file.

**Status:** `open` → `fixing` → `fixed` (with the pull request).

| ID | Title | Feature | Found | Status |
|---|---|---|---|---|
| [BUG-001](#bug-001--a-person-who-accepted-an-invitation-can-be-invited-again) | A person who accepted an invitation can be invited again | F-004 | 2026-12-25 | fixed ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [BUG-002](#bug-002--invitation-form-the-fields-are-not-on-one-line-when-there-is-an-error) | Invitation form: the fields are not on one line when there is an error | F-004 | 2026-12-25 | fixed ([#38](https://github.com/atefjlassi/myschool/pull/38)) |
| [BUG-003](#bug-003--a-search-still-pending-brings-the-user-back-to-the-list) | A search still pending brings the user back to the list | F-102 | 2026-12-29 | fixed ([#40](https://github.com/atefjlassi/myschool/pull/40)) |

---

## BUG-001 — A person who accepted an invitation can be invited again

**Screen:** platform console → organization → invitations · **As:** platform administrator

**Steps**
1. Invite a person to an organization.
2. The person accepts the invitation.
3. Invite the same e-mail to the same organization again.

**Today:** the second invitation is created and sent.

**Expected:** it is refused, no e-mail is sent, and a clear message says that this person is already a member of the organization.

**Notes for the fix**
- Cause: `PlatformInvitationService.create` refuses only when an invitation with the same e-mail and role is still `PENDING`. It never checks for an active membership in the same organization. `resend` must follow the same rule.
- Check the **active membership**, not the old `ACCEPTED` invitation: a person whose access was removed must be able to come back with a new invitation (F-004 design: a `REVOKED` membership is reactivated).
- Needs a new error code in `docs/api/openapi.yaml`, a FR and AR message (Arabic [VERIFY]), and a new acceptance criterion in F-004.
- **Done:** `409 invitation.alreadyMember` when the account already has the invited role in the organization (F-004 AC-22). A member with another role can still be invited as owner.
- F-107 (staff invitations) needs the same rule. To decide there: a member who is invited with **another role**.

---

## BUG-002 — Invitation form: the fields are not on one line when there is an error

**Screen:** platform console → organization → "Invitation du promoteur" · **As:** platform administrator

**Steps**
1. On a computer screen, type an e-mail that belongs to another organization, for example `parent@myschool.local`.
2. Click "Envoyer l'invitation".

**Today:** the error appears under the e-mail field. The language list and the button move down: they are no longer on the same line as the e-mail field.

**Expected:** the e-mail field, the language list and the button stay on one line, with or without an error. Only the error text is below. On a phone, the fields stay one under the other.

**Notes for the fix**
- Cause: `frontend/src/features/platform/InviteOwnerForm.tsx` aligns the three columns at the bottom (`sm:items-end`). The error makes the first column taller, so the two others go down.
- Align at the top instead, and keep the room of the label above the button. The button is also a little smaller than the fields (`h-10`, fields `h-11`): use the size `lg`.
- Check with a short error, a long error on two lines, and in Arabic.
- Other forms use the same alignment, look at them with an error too: `MeansFields.tsx` (payments), `student-import/rows.tsx`, `DiscountDialogs.tsx`, `AuditFilters.tsx`, `OrganizationFilters.tsx`.
- **Done:** the row is aligned at the top (`FieldAction.tsx` keeps the button on the line of the fields). The cash line of a payment had the same problem and is fixed too. In the four other files, the error is not inside the row, or there is none: no change.

---

## BUG-003 — A search still pending brings the user back to the list

**Screen:** Élèves, Familles · **As:** anyone who sees the lists

**Steps**
1. Open "Élèves". Type a name in the search.
2. At once, click "Familles" (or a row, or another tab). It is easier to see on a slow network.

**Today:** the page does not open: the user stays on `/students?q=…`. With a tab, the search wins and the tab is lost.

**Expected:** the page the user clicked opens and stays. With a tab of the same list, the tab opens and then the search applies to it.

**Notes for the fix**
- Cause: `ListFilters.tsx` waits 300 ms, then calls `router.replace`. The list stays mounted while the next page loads, so the timer still runs, and Next drops the older navigation for the newer one. Clearing the timer on unmount is too late.
- **Done:** Next tells when a navigation starts (`instrumentation-client.ts`, `lib/navigation-start.ts`). A link, a row or Back stops the pending search. If the user stays on the same list, the search starts again there. The family list uses the same component.
- Found by a test that failed once: `e2e/families.spec.ts`, AC-20. Tests: "BUG-003" in `e2e/lists-home.spec.ts` and `ListFilters.test.tsx`.
