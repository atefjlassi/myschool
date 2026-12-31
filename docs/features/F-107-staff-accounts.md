# F-107 — Staff accounts (director, secretary, accountant)

- **Release:** R1
- **Status:** done, merged 2026-12-31 ([#47](https://github.com/atefjlassi/myschool/pull/47)) · approved (Gate 1, 2026-12-30), with the six decisions at the end · screens drawn on a [Claude Design canvas](https://claude.ai/artifact/7aUJRAuu5LXs2gy2W3ndRr), approved (Gate 1b, 2026-12-30) · design approved (Gate 2, 2026-12-30)
- **Modules:** `identity` (invitations, memberships, staff list); `platform` (establishments, read only)
- **Roles:** OWNER (all staff), DIRECTOR (secretaries and accountants of their schools); nobody else
- **Builds on:** F-004 (invitations), F-006 (one staff account per organization), F-101 (establishments), F-102 (Historique)
- **Followed by:** F-111 (teachers and their classes)

In this document, "school" means an establishment (établissement).

## Why
Today only the owner can get an account, and only MySchool can invite them. The other people of the school cannot work in the platform, although their roles and rights already exist on every page. With F-107 the school gives each person their own access, limited to their role and their school, and stops it the day the person leaves.

**Success:** an owner opens a school in the morning, and their secretary records a payment the same day, with their own account, without help from MySchool.

**It fails if:** people share one account because inviting is too hard; or a person who left can still open the platform; or a director can see or change another school's staff.

## User stories
- As an **owner**, I invite a director, a secretary or an accountant by e-mail, for one school or for all.
- As a **director**, I invite and stop the secretaries and accountants of my school, without waiting for the owner.
- As an **owner**, I see who has access, to what, and who gave it.
- As an **owner or director**, I stop an access at once when a person leaves.
- As an **invited person**, I receive an e-mail in French or Arabic, choose my password, and arrive in the right school.

## Words
- **Access:** one role in one place. The place is one school, or "Toutes les écoles". In the code: one `membership` row.
- A **person** has one or more accesses. Example: secretary of Primaire **and** accountant of Primaire.

## Who can do what

| Action | OWNER | DIRECTOR of all schools | DIRECTOR of one or more schools | Others |
|---|---|---|---|---|
| See owners and directors | yes | no | no | no |
| See secretaries and accountants | all | all | those who work in their schools, also through "Toutes les écoles" | no |
| Give or stop a DIRECTOR access | yes | no | no | no |
| Give or stop a SECRETARY or ACCOUNTANT access | any place | any place | only for their own schools, never "Toutes les écoles" | no |
| Change an OWNER | no (MySchool does it) | no | no | no |
| Change their own accesses | no | no | no | no |

## Acceptance criteria

**List**
- **AC-1** Given an OWNER, when they open "Paramètres → Personnel", then they see each person with an active OWNER, DIRECTOR, SECRETARY or ACCOUNTANT access: name, e-mail, accesses (role and place) and the date of their first access. The name opens the page of the person. An active person has no state label. The name is the one given at activation; if it is empty, the e-mail is shown.
- **AC-2** Pending and expired invitations are in the same list with the state "Invité" or "Invitation expirée". Accepted and cancelled invitations are not shown.
- **AC-3** People with no active access left are hidden. The tab "Accès arrêté" shows them, with the access they had, the date, and who stopped it.
- **AC-4** Given a DIRECTOR, then the list has only the people and invitations of the table above. For a person who also works elsewhere, only the accesses the director may see are shown, and nothing says that there are others.
- **AC-5** SECRETARY, ACCOUNTANT, TEACHER, PARENT and STUDENT do not see the menu entry, and every endpoint of this feature answers `403`.
- **AC-6** The list can be filtered by school and by role, and searched by name or e-mail.

**Invite**
- **AC-7** Given an e-mail, a role, a place and a language (FR or AR), when I invite, then an invitation valid 7 days is stored, the e-mail is sent, and the link is shown once so that I can also copy it. The link works only for a person who opens an account with the invited e-mail.
- **AC-8** No role is chosen in advance, and no place when there are several. A role or a place that I may not give is not offered. If it is sent anyway: `403 staff.accessNotAllowed`. Nothing is stored or sent.
- **AC-9** A school of another organization, or an unknown one: `404 establishment.notFound`.
- **AC-10** Given a person of this organization who already has this role in this place, or in "Toutes les écoles", then `409 invitation.alreadyMember`.
- **AC-11** Given a pending invitation for the same e-mail and role in the organization, then `409 invitation.alreadyPending`, also if it is for another school. The message tells a director who cannot see it to ask the owner.
- **AC-12** The invitation form never says that the e-mail belongs to another organization (ADR-0013 §3.4). The invitation is sent as usual, and the person is told when they accept (F-006 AC-6).
- **AC-13** If the e-mail cannot be sent, the invitation is kept, and a warning tells me to copy the link or to send it again.
- **AC-14** I can send a pending or expired invitation again (new link, 7 new days, the old link stops working) or cancel it. The rights are those of the table above.
- **AC-15** An organization sends at most 30 staff invitation e-mails per hour, new and repeated together. Over this: `429`, with the time to wait.

**Accept**
- **AC-16** Given an invitation for one school, when it is accepted, then the access is for **that school only**. Given "Toutes les écoles", then it is for all of them.
- **AC-17** After accepting, the person arrives on the home page and sees only the menus of their role and the data of their school.
- **AC-18** For a staff invitation, the pages that say "Contactez MySchool" say to contact the school instead.
- **AC-19** If the person who sent the invitation may no longer give this access, then it cannot be accepted: `409 invitation.noLongerValid`, with "Demandez une nouvelle invitation à votre école".

**Change and stop**
- **AC-20** For a person with an active access, I can add an access, change the role or the place of an access, and remove one after a confirmation that says what is left. The windows to add and change show the accesses of today. No new e-mail and no new acceptance are needed. The rights are those of the table above, for the access before **and** after the change.
- **AC-21** "Toutes les écoles" replaces the accesses with the same role for single schools. A single school cannot be added when the same role already covers all schools: `409 staff.accessExists`.
- **AC-22** "Arrêter l'accès" removes all the accesses of the person that I may manage, after a confirmation that names the person. For an owner this is every access.
- **AC-23** A stopped or changed access has effect on the next request of that person, also if they are signed in. With no access left, they see "Votre accès est arrêté" and can only sign out.
- **AC-24** Nobody can change or stop their own access: `409 staff.ownAccess`. An OWNER access cannot be changed here: `403 staff.accessNotAllowed`.
- **AC-25** When a DIRECTOR access is stopped or changed, the pending invitations this person sent and may no longer send are cancelled. The confirmation says how many.
- **AC-26** Payments, receipts and the Historique keep the name of a person whose access is stopped.
- **AC-27** A stopped person can get access again from the tab "Accès arrêté". If they have since joined another organization: `409 staff.accountUnavailable`, with "Ce compte ne peut plus être utilisé. Invitez une autre adresse e-mail." It does not say why.
- **AC-28** Two people change the same access at the same moment: the second gets `409`, and nothing is lost.

**Trace**
- **AC-29** Each invitation, repeat, cancel, acceptance, new access, change and stop is written in the audit log with who did it, in the same transaction, with ids only: no name and no e-mail.
- **AC-30** The OWNER opens "Historique" on a person: date, who, what (role and place), newest first. Directors do not see it.
- **AC-31** The Historique never shows that an acceptance was refused because of another organization (F-006, risk on tenant audit views).

**Elsewhere**
- **AC-32** The last page of the setup wizard has a working "Inviter le personnel" in place of "Bientôt".
- **AC-33** When the organization is `SUSPENDED`, the list can be read and every change answers `403 organization.suspended` (F-004 AC-8).
- **AC-34** No request can read or change the staff or the invitations of another organization (isolation tests, one per endpoint).

## Business rules
1. The rights of each role on the other pages do not change in F-107.
2. The number of owners cannot fall to zero here, because this feature never changes an OWNER access.
3. A person has the sum of the rights of their accesses. An accountant who also registers students needs SECRETARY too.
4. Stopping an access does not delete the account or the history. How long staff data is kept **[VERIFY with a lawyer, INPDP]**.
5. An account with no access left may join another organization (F-006).
6. The name typed at activation is printed on receipts. If the person leaves it empty, the receipt prints their e-mail, so the activation page must keep asking for the name (F-007).

## Approaches considered
| | For | Against |
|---|---|---|
| All four roles and the teachers' classes together | complete | long before the office staff can start |
| **Two steps: office staff (F-107), then teachers (F-111)** — **chosen by the user, 2026-12-30** | the people who enrol and take payments start sooner; each part is easy to test | teachers wait for the second step |
| Teachers later, with subjects and marks (R2) | no work done twice | teachers wait a long time |

Also decided by the user on 2026-12-30: owner **and** director manage staff; each person has their own e-mail, so there are no accounts with a user name only.

## Data
- `membership`: no new column. `establishment_id` empty means all schools; status `ACTIVE` or `REVOKED`.
- `invitation`: the column `establishment_id` exists but has no foreign key, and nothing reads it. It needs a composite foreign key to the establishment (ADR-0014).
- **Trap for the implementation:** `PublicInvitationService.accept` always creates the membership with an empty `establishment_id`. Without a change, an invitation for one school would open **all** schools. AC-16 needs its own test.
- `uq_invitation_pending` (organization, e-mail, role) stays: it gives AC-11.
- Personal data: name and e-mail of adults who work for the school. Never in logs or audit rows.

## API
Designed in `docs/api/openapi.yaml`, tag `staff`. All need OWNER or DIRECTOR; the history needs OWNER.

| Method and path | Use |
|---|---|
| `GET /staff` | the people and the pending invitations, in one answer |
| `GET /staff-members/{userId}` | one person |
| `POST /staff-members/{userId}/accesses` | add an access, also after a stop |
| `POST …/accesses/{accessId}/change`, `/remove` | change or remove one access |
| `POST /staff-members/{userId}/stop` | stop everything I may stop |
| `GET /staff-members/{userId}/history-events` | Historique |
| `POST /staff-invitations` | invite |
| `POST /staff-invitations/{invitationId}/resend`, `/revoke` | send again, cancel |

Changes to what exists: `InvitationRole` has the three new roles; the console keeps its own list with `OWNER` only; `GET /me` says `accessStopped`; accepting can answer `409 invitation.noLongerValid`.

## UI
Drawings come after the approval of this specification, on a Claude Design canvas.

| Screen | Content |
|---|---|
| **Paramètres → Personnel** | table (name, accesses, state, "⋮"), filters, button "Inviter"; cards on a phone |
| **Inviter** | e-mail, role with one line that explains it, place, language; then the link to copy |
| **Accès d'une personne** | its accesses, add, change, remove; "Arrêter l'accès"; "Historique" for the owner |
| **Empty** | "Aucune personne invitée pour le moment. Invitez votre première personne." |
| **No access left** | "Votre accès est arrêté" and sign out |

- With one school only, the place is not asked and not shown.
- Results are toasts (ADR-0024). Field errors stay next to the field.

| FR | AR **[VERIFY with a native speaker]** |
|---|---|
| Personnel | الموظفون |
| Inviter | دعوة |
| Toutes les écoles | كل المدارس |
| Invité / Invitation expirée | تمت دعوته / انتهت صلاحية الدعوة |
| Arrêter l'accès | إيقاف الدخول |
| Accès arrêté | تم إيقاف الدخول |

The existing role names stay (glossary): Directeur, Secrétaire, Comptable.

## Design (Gate 2, approved 2026-12-30)

Decision record: [ADR-0028](../adr/0028-staff-accesses-and-their-history.md). Module `identity` only; it reads schools through `platform.EstablishmentApi`.

### Tables (one new migration)
| Table | Change |
|---|---|
| `invitation` | composite foreign key `(tenant_id, establishment_id)` to `establishment` (ADR-0014) · new `sent_by UUID`, filled from `created_by` for existing rows · index `(tenant_id, sent_by) WHERE status = 'PENDING'` |
| `staff_access_event` (new) | `id`, `tenant_id`, `occurred_at`, `actor_user_id`, `action`, `role`, `establishment_id`, `previous_role`, `previous_establishment_id`, `user_id`, `invitation_id` · RLS enabled and forced, policy `tenant_isolation` · `myschool_app` may only `SELECT` and `INSERT` · checks: action in the list, `user_id` or `invitation_id` present, `previous_role` only for `ACCESS_CHANGED` · indexes `(tenant_id, user_id, occurred_at DESC)`, `(tenant_id, invitation_id)`, `(tenant_id, occurred_at)` for the hourly limit |
| `membership` | no change |

### Who may give what: `StaffAccessRules`
`mayGive(caller, role, establishmentId)`:
- `OWNER` role: always no.
- caller is OWNER: yes for the three roles, any place.
- caller is DIRECTOR of all schools: SECRETARY and ACCOUNTANT, any place.
- caller is DIRECTOR of some schools: SECRETARY and ACCOUNTANT, one of these schools, never all.
- otherwise no.

`maySee` is the same, plus: an OWNER sees owners; a director of some schools also sees SECRETARY and ACCOUNTANT of all schools. One unit test covers the whole table (caller × role × place).

### Operations
| Operation | Steps, in one transaction |
|---|---|
| Invite | rule → school exists → no active membership with this e-mail that covers role and place → no pending invitation → hourly limit → save with `sent_by` → events. The e-mail leaves after the commit. **No call to Keycloak:** an answer about another organization would be a leak (AC-12) |
| Resend, cancel | lock the invitation → `maySee`, else 404 → rule, else 403 → as today; resend sets `sent_by` |
| Accept | as today, plus: the sender's **current** grants pass the rule, else `invitation.noLongerValid` → grant for the **place of the invitation** → event. `OWNER` invitations come from the platform and skip the sender check |
| Add | lock → rule → organization guard (`account_binding_allows`), else `staff.accountUnavailable` → grant |
| Change | lock → version → rule on old and new → stop the old, grant the new |
| Remove, stop | lock → version (remove) → rule → stop → cancel pending invitations the person may no longer send |

- **Grant:** use the revoked row with the same role and place if there is one, else insert. All schools: also stop the single-school rows of this role.
- **Lock:** `SELECT … FOR UPDATE` on all rows of the person in this organization, in id order. A staff member has at least one row, so two changes on one person wait for each other.
- **After the commit:** `MembershipChanged` empties the cache of rights of F-002, so the next request is refused (AC-23).
- **Hourly limit:** counts `INVITED` and `INVITATION_RESENT` of the last hour in `staff_access_event`. Two requests at the same moment can pass the limit by one; accepted.
- **Shared code:** link, e-mail and resend logic move from `PlatformInvitationService` to a package-private `InvitationIssuer`, used by both services.

### Lists
- Two SQL reads for the list: the memberships of the four roles joined to `app_user`, and the pending invitations. `app_user` has **no** RLS, so each query starts from `membership` with an explicit `tenant_id`, like `StaffDirectoryService`.
- The person's history: events with their `user_id`, and events of the invitations they accepted.
- "Accès arrêté": the `ACCESS_STOPPED` events of the last stop.

### Personal data
- Names and e-mails only in the answers of `staff`. Records that carry an e-mail hide it in `toString()`.
- `app_user.display_name` holds the e-mail when no name was typed. The API then sends `displayName: null`.

### Frontend
- `features/staff`: data functions, server actions, `StaffTable`, `StaffCards`, `InviteDialog`, `AccessDialog`, `StopDialog`, `StaffHistory`. Pages `/settings/staff` and `/settings/staff/[userId]`.
- "Personnel" in the menu for OWNER and DIRECTOR; it is the second page of a director, so directors now get the submenu too.
- Home: when `accessStopped` is true, the chalkboard page "Votre accès est arrêté".
- Invitation pages: "contactez votre école" when the role is not `OWNER`.

### Build in parts, one branch
1. **Tables, rules, invitations:** migration, `StaffAccessRules`, invite, resend, cancel, accept; console limited to `OWNER`.
2. **Accesses:** list, person, add, change, remove, stop, history, `accessStopped`.
3. **Screens:** the 22 drawings, French and Arabic, wizard link, `MT-F107` scenarios.

### Where each criterion is tested
| Criteria | Test |
|---|---|
| Rights table, AC-8, AC-20, AC-24 | unit test of `StaffAccessRules`; role gate IT on each endpoint |
| AC-1 to AC-6 | `StaffListIT` (owner, director of all, director of one, others 403); component tests for filters |
| AC-7 to AC-15 | `StaffInvitationIT` |
| AC-16 to AC-19 | `StaffInvitationAcceptIT`; **AC-16 has its own test: a secretary of school 1 gets 403 on school 2** |
| AC-20 to AC-28 | `StaffAccessIT`, with two parallel changes for AC-28 |
| AC-29 to AC-31 | `StaffHistoryIT`; insert-only test on the new table |
| AC-32, AC-33 | stub browser test; `StaffListIT` with a suspended organization |
| AC-34 | isolation harness (new table) and one cross-organization test per endpoint |
| Screens | stub browser tests: invite, change, stop, FR and AR, accessibility |

### Gaps found, and what was decided
1. **Schools cannot be inactive** in the code, so AC-9 and AC-19 no longer speak of it.
2. **The platform console would show the staff invitations of each school,** with their e-mails, and could cancel them. Decided: `OWNER` invitations only.
3. **AC-27 lets an owner guess** that a former employee now works for another organization. Accepted: the message does not say it, and it concerns only a person who already worked there.
4. **An invited person can activate their account and then be refused** (AC-19), because only the last step checks the sender. Rare, and the message says what to do.
5. **Owners have no history before F-107.** Their page shows only what happens from now on.
6. **Found while building: the pages could not know two things.** Is the organization one school or several, and may this director give "Toutes les écoles"? `GET /staff` now says it (`severalSchools`, `mayGiveAllSchools`).
7. **Found while building: a director could invite their own e-mail address** and so change their own access. Refused with `409 staff.ownAccess` (AC-24).
8. **A person who works in two schools and is stopped by the director of one** looks stopped to that director, and still works for the owner. Nothing says that there is another access (AC-4).

## Out of scope
- **Teachers:** F-111 (see the roadmap). Until then, TEACHER is not offered and not listed.
- Adding or removing an owner from the school side.
- Accounts without e-mail; changing a person's e-mail or name from the school side.
- Rights per person ("this secretary may cancel a payment"): rights come from roles.
- Names of staff in French **and** Arabic. The person types one name when they activate the account. The receipt prints it as it is after "Reçu par", also in Arabic (F-105 decision 7). Two names come with report cards and certificates (F-205, F-206).
- An e-mail that tells a person that their access changed or stopped.

## Decisions taken while writing (approved 2026-12-30)
These were recommendations; the user approved all of them.
1. A director of one school sees people of "Toutes les écoles" who work in it, but cannot change them.
2. The pending invitations of a director are cancelled when their access stops (AC-25). Otherwise a director who leaves could keep a door open.
3. Only the owner sees the Historique (AC-30).
4. The link can be copied, for example to send it by WhatsApp (AC-7). It is safe: only the owner of the invited mailbox can use it.
5. At most 30 invitation e-mails per hour (AC-15).
6. People without access stay in the tab "Accès arrêté", so that access can be given back (AC-27).

## Open questions
None that blocks the drawings. **[VERIFY]**: how long staff data is kept (lawyer), Arabic words (native speaker).
