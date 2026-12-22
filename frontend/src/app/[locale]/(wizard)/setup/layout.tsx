import { setRequestLocale } from 'next-intl/server';
import { DraftScopeProvider } from '@/components/use-form-draft';
import { getMe } from '@/features/me/data';
import { getSetupProgress, requireSetupAccess } from '@/features/setup/data';
import { WizardShell } from '@/features/setup/WizardShell';
import { TenantBanners } from '@/features/shell/TenantBanners';
import { todayInTunis } from '@/lib/dates';

/**
 * Setup wizard frame (docs/design/ui-redesign): its own shell, where the steps replace the menu.
 * `OWNER` or `DIRECTOR` (forbidden page otherwise); a DIRECTOR sees only their establishments' steps.
 */
export default async function SetupLayout({ children, params }: LayoutProps<'/[locale]/setup'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { tenantId } = await requireSetupAccess();
  const [me, progress] = await Promise.all([getMe(), getSetupProgress()]);
  return (
    <WizardShell
      me={me}
      activeTenantId={tenantId}
      progress={progress}
      banners={<TenantBanners me={me} today={todayInTunis()} />}
    >
      {/* F-101 AC-11: unsaved wizard drafts are keyed per signed-in user. */}
      <DraftScopeProvider userId={me.user.id}>{children}</DraftScopeProvider>
    </WizardShell>
  );
}
