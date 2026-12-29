import { Toaster } from '@/components/ui/sonner';
import { render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import catalog from '../../../e2e/stub/catalog.json';
import { messages } from '../../../test/intl';
import { EMPTY_ESTABLISHMENT } from './EstablishmentForm';
import { establishmentItems, remainingCycles } from './establishment-split';
import { EstablishmentsManager } from './EstablishmentsManager';
import type { Catalog, Establishment } from './types';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/setup/establishments',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => sessionStorage.clear());

const CYCLES = (catalog as Catalog).cycles;
const TENANT = '0193b1c2-7a00-7000-8000-00000000000d';

describe('Decision 1: one establishment per cycle', () => {
  const values = {
    ...EMPTY_ESTABLISHMENT,
    nameFr: 'École N',
    nameAr: 'مدرسة ن',
    cycles: ['SECONDARY', 'PRIMARY', 'PREPARATORY'],
  };

  it('builds one item per cycle in catalog order, with suffixed FR/AR names', () => {
    const items = establishmentItems(values, CYCLES, true);
    expect(items.map((i) => [i.nameFr, i.cycles])).toEqual([
      ['École N — Primaire', ['PRIMARY']],
      ['École N — Préparatoire (collège)', ['PREPARATORY']],
      ['École N — Secondaire', ['SECONDARY']],
    ]);
    expect(items[0].nameAr).toBe('مدرسة ن — المرحلة الابتدائية');
    expect(establishmentItems(values, CYCLES, false)).toEqual([values]);
  });

  it('after a partial failure only the cycles not created remain', () => {
    expect(remainingCycles(values, CYCLES, 1)).toEqual(['PREPARATORY', 'SECONDARY']);
    expect(remainingCycles(values, CYCLES, 2)).toEqual(['SECONDARY']);
  });

  it('a retry after a partial failure stays one-per-cycle for the remaining cycles', async () => {
    const create = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, code: 'establishment.duplicateName', created: 1 })
      .mockResolvedValueOnce({ ok: true });
    const user = userEvent.setup();
    const actions = { create, update: vi.fn(), remove: vi.fn(), complete: vi.fn() };
    const props = {
      tenantId: TENANT,
      view: 'wizard' as const,
      cycles: CYCLES,
      organization: { legalNameFr: 'École N', legalNameAr: null },
      canManage: true,
      actions,
    };
    const { rerender } = render(<EstablishmentsManager {...props} establishments={[]} />, {
      wrapper: ({ children }) => (
        <NextIntlClientProvider locale="fr" messages={messages.fr} timeZone="Africa/Tunis">
          <Toaster dir="ltr" label="toasts" />
          {children}
        </NextIntlClientProvider>
      ),
    });
    await user.click(screen.getByTestId('establishment-add'));
    const dialog = await screen.findByTestId('establishment-dialog');
    await user.type(
      within(dialog).getByLabelText(/Nom de l'établissement \(français\)/),
      'École N',
    );
    await user.click(within(dialog).getByTestId('cycle-PRIMARY'));
    await user.click(within(dialog).getByTestId('cycle-SECONDARY'));
    await user.click(within(dialog).getByTestId('split-per-cycle'));
    await user.click(within(dialog).getByTestId('establishment-submit'));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0].items.map((i: { nameFr: string }) => i.nameFr)).toEqual([
      'École N — Primaire',
      'École N — Secondaire',
    ]);

    // The primary one now exists (the list refreshed); the dialog keeps split mode.
    const created = {
      id: 'e1',
      nameFr: 'École N — Primaire',
      cycles: ['PRIMARY'],
    } as Establishment;
    rerender(<EstablishmentsManager {...props} establishments={[created]} />);
    expect(await screen.findByTestId('establishment-form-error')).toBeVisible();
    expect(screen.getByTestId('cycle-PRIMARY')).not.toBeChecked();
    expect(screen.getByTestId('split-per-cycle')).toBeChecked();
    expect(screen.getByTestId('split-names')).toHaveTextContent('École N — Secondaire');
    await user.click(screen.getByTestId('establishment-submit'));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(create.mock.calls[1][0].items).toEqual([
      expect.objectContaining({ nameFr: 'École N — Secondaire', cycles: ['SECONDARY'] }),
    ]);
  });
});
