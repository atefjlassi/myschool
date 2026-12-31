# Roadmap

Status: `idea` → `spec` → `approved` → `in-progress` → `done`.
Each feature has a spec in `docs/features/<id>-<slug>.md` once it reaches `spec`.

## R0 — Foundation (no customer-visible value)
| ID | Feature | Status |
|---|---|---|
| F-001 | Monorepo, Docker Compose (Postgres, Keycloak), CI | done |
| F-002 | Tenancy + authentication + app shell: tenant resolution & RLS, isolation test harness, Keycloak login via Next.js BFF (ADR-0008), memberships & roles, FR/AR + RTL shell | done |
| ~~F-003~~ | *Merged into F-002 on 2026-12-13 — tenancy can't be tested end to end without real tokens* | — |
| F-004 | Platform console: organizations, plan & lifecycle, owner invitation, password reset/policy, minimal audit log | done |
| F-005 | Tenant-facing audit (access/changes to student & payment data); minimal platform audit folded into F-004 on 2026-12-15 | idea |
| F-006 | One staff account per organization (ADR-0013): staff roles bound to one organization, parents keep one account; invitation refusal, seed split | done |
| F-007 | Branded login pages (platform polish): Keycloak login + e-mail theme `myschool`, FR/AR + RTL, split layout, neutral errors, language carried back into the app | done |

## R1 — "Inscriptions & Paiements" (first sellable version)
Goal: an owner can onboard mid-year, enroll students and know exactly who owes what.
Onboarding is **assisted** (we create the organization); self-serve signup is "Later".
| ID | Feature | Status |
|---|---|---|
| F-101 | Establishments & academic structure: setup wizard from the Tunisian template | done |
| F-102 | Families, students & guardians (bilingual) | done |
| F-109 | Excel import (families + students) with preview and error report | done |
| F-103 | Enrollment into classes | done |
| F-104 | Services & fee plans, sibling/staff discounts | done |
| F-105 | Payments (cash, cheque incl. post-dated, transfer), family receipts PDF | done |
| F-110 | Opening balances for mid-year onboarding | idea |
| F-106 | Payment table by class, unpaid dashboard & cheque due-date tracking | done |
| F-107 | Staff accounts: owner and director invite, change and stop directors, secretaries and accountants, per school | in-progress |
| F-111 | Teachers: invite them, choose their classes for each school year; a teacher sees only the students of these classes ("Mes classes") | idea |

## R1.1 — before September 2027
| ID | Feature | Status |
|---|---|---|
| F-108 | Yearly rollover: copy structure, promote students | idea |

## R2 — "Pédagogie"
| ID | Feature | Status |
|---|---|---|
| F-201 | Subjects, coefficients per level/section, subject of each teacher in their classes (F-111) | idea |
| F-202 | Attendance (absences, lateness, justifications) | idea |
| F-203 | Evaluations & marks entry (devoirs de contrôle / synthèse) | idea |
| F-204 | Averages (trimestrielle, annuelle) with configurable rules | idea |
| F-205 | Bulletin PDF (FR/AR), class ranking, decisions | idea |
| F-206 | Certificates (attestation de présence / d'inscription) | idea |

## R3 — "Familles"
| ID | Feature | Status |
|---|---|---|
| F-301 | Parent portal (mobile-first): grades, absences, balance, receipts | idea |
| F-302 | Notifications: SMS + email (absence, unpaid, announcements) | idea |
| F-303 | Announcements & messaging | idea |

## Later
Self-serve signup + trial, timetable (manual), homework, online admissions, analytics, tenant subscription billing, multi-establishment consolidated reports, online payment.
