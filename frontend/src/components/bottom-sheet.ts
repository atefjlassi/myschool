/**
 * Dialog → bottom sheet under 768 px (F-102 design §2 "Dialogs become bottom sheets with
 * full-width buttons", §6 touch targets). Add `SHEET_CONTENT` to `DialogContent` and
 * `SHEET_FOOTER` to `DialogFooter`. Important modifiers win over the dialog's centred position
 * and its `sm:max-w-*` widths whatever the CSS order of the variants.
 */
export const SHEET_CONTENT = [
  'max-md:inset-s-0! max-md:inset-e-0! max-md:top-auto! max-md:bottom-0!',
  'max-md:translate-x-0! max-md:translate-y-0!',
  'max-md:w-full! max-md:max-w-none! max-md:rounded-b-none! max-md:rounded-t-2xl!',
  'max-md:max-h-[90dvh] max-md:overflow-y-auto',
].join(' ');

export const SHEET_FOOTER = 'max-md:flex-col-reverse! max-md:*:w-full max-md:*:min-h-11';
