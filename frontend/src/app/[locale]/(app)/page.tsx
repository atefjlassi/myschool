import { cookies } from 'next/headers';
import { unstable_rethrow } from 'next/navigation';
import { getFeeTodo } from '@/features/fees/student-data';
import { BOARD_COOKIE } from '@/features/home/board-cookie';
import { getHomeData } from '@/features/home/data';
import { HomeBoard } from '@/features/home/HomeBoard';
import { HomeDashboard } from '@/features/home/HomeDashboard';
import { loadHomeMoney } from '@/features/payments/tracking/data';
import { getMe } from '@/features/me/data';
import { fetchSetupProgress } from '@/features/setup/data';
import { ResumeSetupCard } from '@/features/setup/ResumeSetupCard';
import { resumeStep } from '@/features/setup/steps';
import type { SetupProgress } from '@/features/setup/types';
import { HomeContent } from '@/features/shell/HomeContent';
import { onlyTeaches } from '@/features/shell/nav-items';
import { READ_ROLES, requireStudentsAccess } from '@/features/students/data';
import { getSystemInfo, type SystemInfo } from '@/features/system/data';
import { SystemInfoCard } from '@/features/system/SystemInfoCard';
import { MyClassesView } from '@/features/teaching/components/MyClassesView';
import { loadMyClasses } from '@/features/teaching/data';
import { requireSession } from '@/lib/auth/get-session';
import { todayInTunis } from '@/lib/dates';

/**
 * Home: the staff dashboard (F-102 AC-37), "Mes classes" for a teacher (F-111 AC-11) or, for the
 * other users, the welcome of F-002 AC-22; then
 * the backend version footer line (F-001). While the setup is unfinished, an OWNER or DIRECTOR gets
 * a card to resume it; nobody is forced back to the wizard (F-101 AC-1a).
 */
export default async function HomePage({ params, searchParams }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  const { tenantChanged } = await searchParams;
  const me = await getMe(); // cached: same call as the layout
  let progress: SetupProgress | null = null;
  if (me.activeTenant && me.roles.some((role) => role === 'OWNER' || role === 'DIRECTOR')) {
    try {
      progress = await fetchSetupProgress(await requireSession());
    } catch (e) {
      // Login redirect (401) and other Next control flow must pass through.
      unstable_rethrow(e);
      // Never block the home page on the wizard check.
      console.error('Failed to load setup progress', e instanceof Error ? e.message : e);
    }
  }
  const next = resumeStep(progress);
  const today = todayInTunis();
  const boardWrites = (await cookies()).get(BOARD_COOKIE)?.value !== today;
  let dashboard: React.ReactNode = null;
  if (me.activeTenant && me.roles.some((role) => READ_ROLES.includes(role))) {
    const access = await requireStudentsAccess();
    const [data, fees, money] = await Promise.all([
      getHomeData(access.session, locale),
      getFeeTodo(access, locale),
      loadHomeMoney(access.session, access.establishments),
    ]);
    dashboard = (
      <HomeDashboard
        name={me.user.displayName}
        setup={progress && next ? <ResumeSetupCard progress={progress} next={next} /> : null}
        data={data}
        fees={fees}
        money={money}
        canWrite={access.canWrite}
        canPay={!access.suspended && access.establishments.length > 0}
        awaitingSetup={access.awaitingSetup}
        showEstablishment={access.establishments.length >= 2}
        today={today}
        boardWrites={boardWrites}
      />
    );
  }
  if (me.activeTenant && onlyTeaches(me.roles)) {
    dashboard = (
      <>
        <HomeBoard name={me.user.displayName} today={today} writes={boardWrites} />
        <MyClassesView data={await loadMyClasses(await requireSession())} onHome />
      </>
    );
  }
  let info: SystemInfo | undefined;
  try {
    info = await getSystemInfo();
  } catch (e) {
    console.error('Failed to load system info', e instanceof Error ? e.message : e);
  }

  return (
    <div className="flex flex-col gap-10">
      <HomeContent
        me={me}
        tenantChanged={tenantChanged === '1'}
        dashboard={dashboard}
        today={today}
        boardWrites={boardWrites}
      />
      <footer className="border-t pt-3">
        {info ? <SystemInfoCard info={info} /> : <SystemInfoCard error />}
      </footer>
    </div>
  );
}
