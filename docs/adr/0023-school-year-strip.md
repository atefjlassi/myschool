# ADR-0023: The school year as a strip of months, and pages that open on the answer

**Status:** accepted · 2026-12-28 · amends ADR-0022 (layouts only: no new colour, font or component library)

## Context

- With the look settled (ADR-0022), the pages the office opens all day still made people read a lot to find one answer: is this family late, by how much, and for which months?
- A family page listed the same children twice, and the student's "Frais" tab was a long list of folded months. The classes page was 2 270 px high for nine levels.
- The product owner asked for a better use of the screens, **in the frontend only** (2026-12-28): no new endpoint and no change in `openapi.yaml`.

## Decision

1. **One picture of the money of a child:** `YearStrip` (`features/fees/components/YearStrip.tsx`), one box per month with what is left to pay, or the total once it is settled.
   - paid: green with a tick; covered by a cheque or bill: dashed green with an hourglass; late: red with a warning sign; to come: plain; nothing charged: dashed and empty;
   - a green line at the bottom of a box shows the part already received;
   - the state is never said by the colour alone: there is an icon, a legend, and a full sentence for screen readers.
   - the colours are the status colours of the theme. Tints stay reserved for sections and levels (ADR-0022 §3).
2. **Same strip on three pages:**
   - student, "Frais": the boxes are buttons that choose the month detailed under them. The oldest late month is open first;
   - family: one row per child, on the same months, so that the eye goes down a column;
   - new payment: only the months with something left. They fill in while the amount is typed, with the sharing the API proposes, or the one typed by hand. On a narrow screen this card comes after the amount.
3. **A money card opens on "En retard aujourd'hui"**, or says that nothing is late. Paid, covered, left and credit stay under it, always apart (F-105 AC-17). On a family page the late amount is shown only when every school of the family answered.
4. **Each thing once.** The family page lists the children in the money card only; the total line is shown when there are several schools.
5. **Classes:** one row per level with its classes side by side.
6. **Student search in the top bar** of every page, for the roles that read students, with Ctrl + K (Cmd + K on a Mac). The home page and the student list keep their own field, and the shortcut goes there. Under 1024 px it is a link to the student list.
7. **The plan-expiry banner is on the home page only.** The "suspended" banner stays on every page.

## Consequences

- Good: late months are seen at a glance, and the office can show a parent what a payment settles before saving it.
- Good: nine levels fit on one screen (about 880 px).
- Cost: the family page reads the fees of each child and the account of each school: a few more requests, sent together. None of them writes in the audit log. If one fails, only its part is missing.
- Cost: on the student page, comparing the detail of two months takes a click.
- The list of late families on the home page is not possible with the data of today. It belongs to F-106.
