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
  const missing = <span className="text-warning italic">{t('preview.missingAr')}</span>;
  return (
    <figure
      data-testid="document-header-preview"
      className="rounded-xl bg-card p-4 ring-1 ring-border sm:p-6"
    >
      <figcaption className="mb-3 text-xs font-medium text-muted-foreground">
        {t('preview.title')}
      </figcaption>
      <div dir="ltr" className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div
          dir="ltr"
          lang="fr"
          data-testid="preview-fr"
          className="flex flex-col gap-0.5 text-start text-sm"
        >
          <strong>{data.organizationNameFr}</strong>
          {data.nameFr !== undefined && <span>{data.nameFr || '—'}</span>}
          {data.addressFr && <span className="text-muted-foreground">{data.addressFr}</span>}
          {data.phone && <span className="text-muted-foreground tabular-nums">{data.phone}</span>}
          {data.authorizationNumber && (
            <span className="text-xs text-muted-foreground">{data.authorizationNumber}</span>
          )}
          {data.taxId && <span className="text-xs text-muted-foreground">MF {data.taxId}</span>}
        </div>
        <div
          aria-hidden
          className="flex size-14 shrink-0 items-center justify-center self-center rounded-lg border border-dashed text-muted-foreground"
        >
          <ImageIcon className="size-5" />
        </div>
        <div
          dir="rtl"
          lang="ar"
          data-testid="preview-ar"
          className="flex flex-col gap-0.5 text-start text-sm"
        >
          <strong>{data.organizationNameAr || missing}</strong>
          {data.nameFr !== undefined && <span>{data.nameAr || missing}</span>}
          {data.addressAr && <span className="text-muted-foreground">{data.addressAr}</span>}
          {data.phone && (
            <span dir="ltr" className="text-muted-foreground tabular-nums">
              {data.phone}
            </span>
          )}
        </div>
      </div>
    </figure>
  );
}
