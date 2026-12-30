import { CheckIcon, PlusIcon, XIcon } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pageTitleClass } from '@/components/page-title-class';
import { Section, SectionStack } from '@/components/Section';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SelectInput } from '@/components/SelectInput';
import { DesignDialogDemo } from './DesignDialogDemo';

const BADGES = [
  ['primary', 'default'],
  ['success', 'success'],
  ['error', 'destructive'],
  ['warning', 'warning'],
  ['info', 'info'],
  ['gray', 'secondary'],
] as const;

/** Every ui component in FR and AR, for design review. Not served in production. */
export default async function DesignPage({ params }: PageProps<'/[locale]/design'>) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('design');

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 p-4 sm:p-8" data-testid="design-page">
      <h1 className={pageTitleClass}>{t('title')}</h1>

      <SectionStack>
        <Section title={t('buttons')}>
          <div className="flex flex-wrap gap-3">
            <Button>
              <PlusIcon data-icon="inline-start" />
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
            {BADGES.map(([name, variant]) => (
              <Badge key={name} variant={variant}>
                {t(`badge.${name}`)}
              </Badge>
            ))}
            <Badge variant="success">
              <CheckIcon data-icon="inline-start" />
              {t('badge.withIcon')}
            </Badge>
            <Badge variant="outline">
              <XIcon data-icon="inline-start" />
              {t('badge.solid')}
            </Badge>
          </div>
        </Section>

        <Section sheet title={t('fields')}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="design-name-fr">{t('nameFr')}</FieldLabel>
              <Input id="design-name-fr" defaultValue="Ben Salah" />
              <FieldDescription>{t('nameFrHint')}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="design-name-ar">{t('nameAr')}</FieldLabel>
              <Input id="design-name-ar" dir="rtl" defaultValue="بن صالح" />
              <FieldDescription>{t('nameArHint')}</FieldDescription>
            </Field>
            <Field data-invalid>
              <FieldLabel htmlFor="design-amount">{t('amount')}</FieldLabel>
              <Input
                id="design-amount"
                inputMode="decimal"
                defaultValue="450,2500"
                aria-invalid
                className="tabular-nums"
              />
              <FieldError>{t('amountError')}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="design-select">{t('select')}</FieldLabel>
              <SelectInput
                id="design-select"
                className="w-full"
                defaultValue="cash"
                options={[
                  { value: 'cash', label: t('cash') },
                  { value: 'cheque', label: t('cheque') },
                ]}
              />
            </Field>
          </div>
        </Section>

        <Section title={t('dialog')}>
          <DesignDialogDemo />
        </Section>
      </SectionStack>
    </main>
  );
}
