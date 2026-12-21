/**
 * Storage side of the wizard drafts (AC-11), without React: the public invitation page clears
 * drafts on "switch account" without loading the draft hook. `use-form-draft` builds on it.
 */
export const DRAFT_PREFIX = 'myschool.draft.';

/** Removes every wizard draft of every user from this tab's sessionStorage. */
export function clearStoredDrafts() {
  try {
    const storage = window.sessionStorage;
    for (const key of Object.keys(storage))
      if (key.startsWith(DRAFT_PREFIX)) storage.removeItem(key);
  } catch {
    // Storage unavailable: nothing stored either.
  }
}
