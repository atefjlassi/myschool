import { CheckIcon, PlusIcon, XIcon } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { DesignDialogDemo } from './DesignDialogDemo';

const BADGE_COLORS = ['primary', 'success', 'error', 'warning', 'info', 'gray'] as const;

/** ADR-0012 §5: every ui component in FR and AR, for design review. Not served in production. */
export default async function DesignPage({ params }: PageProps<'/[locale]/design'>) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('design');

  return (
    <main className="mx-auto grid max-w-5xl gap-6 p-4 sm:p-6" data-testid="design-page">
      <h1 className="text-title-lg font-semibold text-gray-800 dark:text-white/90">{t('title')}</h1>

      <Section title={t('buttons')}>
        <div className="flex flex-wrap gap-3">
          <Button>
            <PlusIcon />
            {t('primary')}
          </Button>
          <Button variant="outline">{t('outline')}</Button>
          <Button variant="ghost">{t('ghost')}</Button>
          <Button variant="destructive">{t('destructive')}</Button>
          <Button disabled>{t('disabled')}</Button>
          <Button variant="link">{t('link')}</Button>
        </div>
      </Section>

      <Section title={t('badges')}>
        <div className="flex flex-wrap gap-2">
          {BADGE_COLORS.map((color) => (
            <Badge key={color} color={color}>
              {t(`badge.${color}`)}
            </Badge>
          ))}
          <Badge color="success">
            <CheckIcon />
            {t('badge.withIcon')}
          </Badge>
          <Badge color="error" variant="solid">
            <XIcon />
            {t('badge.solid')}
          </Badge>
        </div>
      </Section>

      <Section title={t('fields')}>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field>
            <FieldLabel>{t('nameFr')}</FieldLabel>
            <Input defaultValue="Ben Salah" />
            <FieldDescription>{t('nameFrHint')}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel>{t('nameAr')}</FieldLabel>
            <Input dir="rtl" defaultValue="بن صالح" />
            <FieldDescription>{t('nameArHint')}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel>{t('amount')}</FieldLabel>
            <Input
              inputMode="decimal"
              defaultValue="450,2500"
              aria-invalid
              className="tabular-nums"
            />
            <FieldError>{t('amountError')}</FieldError>
          </Field>
          <Field>
            <FieldLabel>{t('select')}</FieldLabel>
            <NativeSelect defaultValue="cash">
              <option value="cash">{t('cash')}</option>
              <option value="cheque">{t('cheque')}</option>
            </NativeSelect>
          </Field>
        </div>
      </Section>

      <Section title={t('dialog')}>
        <DesignDialogDemo />
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <h2 className="px-6 py-5 text-base font-medium text-gray-800 dark:text-white/90">{title}</h2>
      <div className="border-t border-gray-100 p-4 sm:p-6 dark:border-gray-800">{children}</div>
    </section>
  );
}
