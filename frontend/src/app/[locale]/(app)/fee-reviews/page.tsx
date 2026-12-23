import { getLocale, setRequestLocale } from 'next-intl/server';
import { FeeReviewsView } from '@/features/fees/components/FeeReviewsView';
import { decideReview } from '@/features/fees/student-actions';
import { loadReviewsPage } from '@/features/fees/student-data';
import { redirect } from '@/i18n/navigation';

/** "À vérifier" (F-104 AC-30, rule 4): OWNER and DIRECTOR; the others are told so. */
export default async function FeeReviewsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/fee-reviews'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const page = Math.max(0, Math.trunc(Number((await searchParams).page ?? 0)) || 0);
  const { access, reviews, months } = await loadReviewsPage(page);
  // The last item of the last page was decided: back to the page before.
  if (reviews && page > 0 && reviews.content.length === 0) {
    const last = Math.max(0, reviews.page.totalPages - 1);
    return redirect({
      href: last > 0 ? `/fee-reviews?page=${last}` : '/fee-reviews',
      locale: await getLocale(),
    });
  }
  return (
    <FeeReviewsView
      tenantId={access.tenantId}
      reviews={reviews}
      months={months}
      showEstablishment={access.establishments.length >= 2}
      readOnly={access.suspended}
      action={decideReview}
    />
  );
}
