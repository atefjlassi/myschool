# Vision

## Problem
Private school owners in Tunisia run enrollment, fee collection, grades and parent communication on paper, Excel and WhatsApp. Unpaid fees and post-dated cheques are tracked by hand; report cards are typed manually each term.

## Product
A multi-tenant SaaS: an owner signs up their organization (one or more establishments), and their staff, teachers and parents use it in French or Arabic.

## Customer vs users
- **Customer (pays):** school owner (promoteur), sometimes a group owning several establishments.
- **Users:** owner, director, secretary, accountant, teacher, parent, student (later).
- **Platform admin:** us — onboard tenants, support, subscriptions.

## Scope covered
Préscolaire (optional), primaire (1ère–6ème année de base), collège (7ème–9ème), lycée (1ère–4ème secondaire). Tunisian curriculum first; grading rules are configurable so other curricula can follow.

## Principles
1. Solve the owner's money problem first — it's what they pay for.
2. Works on a cheap Android phone for parents and teachers; desktop for the secretary.
3. Bilingual by design, not translated afterwards.
4. Official-looking PDFs (receipts, bulletins, certificates) — owners judge the product by its paper.
5. Data of minors handled with care: least privilege, audit trail.

## Non-goals (for now)
Online payment, public school support, HR/payroll, LMS/e-learning, native mobile apps, auto-generated timetables.

## Open questions
- Pricing model: per student/year? per establishment/month?
- Hosting location (Tunisia vs EU) — data-protection implications to check with INPDP rules.
- SMS provider for Tunisian numbers.
