# ADR-0024: The result of an action is a toast

**Status:** accepted · 2026-12-29 · amends ADR-0021 §4

## Context

- The result of a save was written in the page, often at the top. After scrolling, the user did not see it.
- The product owner asked for toasts for every success, warning and error after an action (IMP-006, 2026-12-28), and approved the drawings and the library.

## Decision

1. **Library:** `sonner` 2 (MIT, no dependency), the one shadcn/ui uses. Its style is not used: a toast holds our `Notice`, with the theme colours in light and dark.
2. **One component:** `ResultToast` (`src/components/ResultToast.tsx`), written where the message would be. `FormFeedback`, `ActionErrorMessage` and `DoneStatus` use it. Do not call `toast()` elsewhere.
3. **How long:** a success closes after 4 seconds; a warning or an error stays until it is closed, until the next attempt works, or until its screen is left. Three at most.
4. **What stays in the page:** the message of a field, a question, a page or a part that could not be loaded, a state (suspended, archived, "À compléter"), and what to do next (print a receipt, copy a link, undo a decision). `ActionErrorMessage inPage` is for a state.
5. **Place:** under the header at the end side; full width on a phone. Above an open window, and closing it does not close the window.

## Consequences

- Good: the result is seen wherever the page is scrolled, and the page does not move.
- An error is announced at once to screen readers (`role="alert"`), the others politely.
- Tests: `renderWithIntl` has the toaster; a toast shows a moment after the action (`findBy…`).
- The login pages belong to Keycloak: their messages stay in the page.
