import { getMe } from '@/features/me/data';
import { HomeContent } from '@/features/shell/HomeContent';
import { getSystemInfo, type SystemInfo } from '@/features/system/data';
import { SystemInfoCard } from '@/features/system/SystemInfoCard';

/** Home (AC-22) + backend version footer line (F-001). */
export default async function HomePage({ searchParams }: PageProps<'/[locale]'>) {
  const { tenantChanged } = await searchParams;
  const me = await getMe(); // cached: same call as the layout
  let info: SystemInfo | undefined;
  try {
    info = await getSystemInfo();
  } catch (e) {
    console.error('Failed to load system info', e instanceof Error ? e.message : e);
  }

  return (
    <div className="flex flex-col gap-10">
      <HomeContent me={me} tenantChanged={tenantChanged === '1'} />
      <footer className="border-t pt-3">
        {info ? <SystemInfoCard info={info} /> : <SystemInfoCard error />}
      </footer>
    </div>
  );
}
