import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { DataList, DataRow } from '@/components/Facts';
import { Section } from '@/components/Section';
import { TableFrame } from '@/components/TableFrame';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { Establishment } from './types';

/** Overview page: names, director and address in both languages, then the other details. */
export function EstablishmentIdentity({
  establishment: e,
  cycles,
  actions,
}: {
  establishment: Establishment;
  cycles: string;
  actions: ReactNode;
}) {
  const t = useTranslations('setup');
  const bilingual: Array<[string, string, string | null | undefined, string | null | undefined]> = [
    ['name', t('establishments.establishment'), e.nameFr, e.nameAr],
    ['director', t('establishments.director'), e.directorNameFr, e.directorNameAr],
    ['address', t('establishments.address'), e.addressFr, e.addressAr],
  ];
  const details: Array<[string, ReactNode]> = [
    [t('establishments.cycle'), cycles],
    [t('fields.phone'), e.phone ? <bdi dir="ltr">{e.phone}</bdi> : null],
    [
      t('establishments.authorizationNumber'),
      e.authorizationNumber ? <bdi dir="ltr">{e.authorizationNumber}</bdi> : null,
    ],
  ];
  const missing = <span className="text-muted-foreground">{t('establishments.notProvided')}</span>;
  return (
    <Section
      title={t('establishments.identity')}
      testId="establishment-identity"
      actions={actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    >
      <TableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <span className="sr-only">{t('establishments.identity')}</span>
              </TableHead>
              <TableHead>{t('establishments.french')}</TableHead>
              <TableHead>{t('establishments.arabic')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bilingual.map(([key, term, french, arabic]) => (
              <TableRow key={key}>
                <TableHead scope="row" className="font-normal text-muted-foreground">
                  {term}
                </TableHead>
                <TableCell className="font-medium">
                  {french ? (
                    <bdi lang="fr" data-testid={key === 'name' ? 'establishment-name' : undefined}>
                      {french}
                    </bdi>
                  ) : (
                    missing
                  )}
                </TableCell>
                <TableCell className="font-medium">
                  {arabic ? <bdi lang="ar">{arabic}</bdi> : missing}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableFrame>
      <DataList>
        {details.map(([term, value]) => (
          <DataRow key={term} label={term}>
            {value ?? missing}
          </DataRow>
        ))}
      </DataList>
    </Section>
  );
}
