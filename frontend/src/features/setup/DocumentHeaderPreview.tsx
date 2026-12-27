import { ImageIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

export type HeaderData = {
  organizationNameFr: string;
  organizationNameAr?: string | null;
  /** The establishment; left out for the organization alone. */
  nameFr?: string;
  nameAr?: string | null;
  addressFr?: string | null;
  addressAr?: string | null;
  phone?: string | null;
  authorizationNumber?: string | null;
  taxId?: string | null;
};

/**
 * Document header preview (step 2, design §8.4): like a Tunisian letterhead, a French block
 * (`dir="ltr"`) and an Arabic block (`dir="rtl"`) on opposite sides around a logo placeholder
 * (logo deferred to F-105). The letterhead layout is the same in both UI languages; the blocks
 * stack on narrow screens. Missing AR values show a placeholder.
 */
export function DocumentHeaderPreview({ data }: { data: HeaderData }) {
  const t = useTranslations('setup');
  const missing = (
    <span className="text-amber-700 italic dark:text-amber-400">{t('preview.missingAr')}</span>
  );
  return (
    <figure
      data-testid="document-header-preview"
      className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-white/3"
    >
      <figcaption className="mb-3 text-xs font-medium text-gray-600 dark:text-gray-400">
        {t('preview.title')}
      </figcaption>
      <div dir="ltr" className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div
          dir="ltr"
          lang="fr"
          data-testid="preview-fr"
          className="flex flex-col gap-0.5 text-start text-sm"
        >
          <strong className="text-gray-800 dark:text-white/90">{data.organizationNameFr}</strong>
          {data.nameFr !== undefined && <span>{data.nameFr || '—'}</span>}
          {data.addressFr && <span className="text-gray-600">{data.addressFr}</span>}
          {data.phone && <span className="text-gray-600 tabular-nums">{data.phone}</span>}
          {data.authorizationNumber && (
            <span className="text-xs text-gray-600">{data.authorizationNumber}</span>
          )}
          {data.taxId && <span className="text-xs text-gray-600">MF {data.taxId}</span>}
        </div>
        <div
          aria-hidden
          className="flex size-14 shrink-0 items-center justify-center self-center rounded-lg border border-dashed border-gray-300 text-gray-400 dark:border-gray-700"
        >
          <ImageIcon className="size-5" />
        </div>
        <div
          dir="rtl"
          lang="ar"
          data-testid="preview-ar"
          className="flex flex-col gap-0.5 text-start text-sm"
        >
          <strong className="text-gray-800 dark:text-white/90">
            {data.organizationNameAr || missing}
          </strong>
          {data.nameFr !== undefined && <span>{data.nameAr || missing}</span>}
          {data.addressAr && <span className="text-gray-600">{data.addressAr}</span>}
          {data.phone && (
            <span dir="ltr" className="text-gray-600 tabular-nums">
              {data.phone}
            </span>
          )}
        </div>
      </div>
    </figure>
  );
}
