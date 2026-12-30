import { BanknoteIcon, PlusIcon, SearchIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Link } from '@/i18n/navigation';

const chalkButton = buttonVariants({ variant: 'chalk', size: 'lg', className: 'max-sm:flex-1' });

/** What the office does all day: find a student, register one, take a payment. */
export function HomeActions({
  canSearch,
  canRegister,
  canPay,
}: {
  canSearch: boolean;
  canRegister: boolean;
  canPay: boolean;
}) {
  const t = useTranslations('home');
  const tPayments = useTranslations('payments');
  return (
    <div className="flex flex-col gap-3">
      {canSearch && <StudentSearch />}
      {(canRegister || canPay) && (
        <div className="flex flex-wrap gap-2">
          {canRegister && (
            <Link href="/students/new" className={chalkButton} data-testid="home-new">
              <PlusIcon data-icon="inline-start" />
              {t('new')}
            </Link>
          )}
          {canPay && (
            <Link href="/payments/new" className={chalkButton} data-testid="home-pay">
              <BanknoteIcon data-icon="inline-start" />
              {tPayments('new')}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/** A plain GET form: works before hydration and lands on the student list. */
function StudentSearch() {
  const t = useTranslations('home');
  const locale = useLocale();
  return (
    <form
      role="search"
      action={`/${locale}/students`}
      method="get"
      className="flex items-center gap-2 rounded-xl bg-card p-1.5 ps-3.5 text-foreground focus-within:ring-3 focus-within:ring-ring"
    >
      <Label htmlFor="home-search" className="sr-only">
        {t('searchLabel')}
      </Label>
      {/* The search looks at every status: the result may be an archived student. */}
      <input type="hidden" name="status" value="ALL" />
      <SearchIcon aria-hidden className="size-4.5 shrink-0 text-muted-foreground" />
      <Input
        id="home-search"
        name="q"
        type="search"
        dir="auto"
        autoComplete="off"
        required
        minLength={2}
        maxLength={100}
        placeholder={t('searchLabel')}
        aria-description={t('searchPlaceholder')}
        className="h-10 border-0 bg-transparent px-1 focus-visible:ring-0 md:text-base dark:bg-transparent"
        data-testid="home-search"
      />
      <Button type="submit" className="h-10 px-4" data-testid="home-search-submit">
        {t('searchSubmit')}
      </Button>
    </form>
  );
}
