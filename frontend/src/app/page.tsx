import { getSystemInfo, type SystemInfo } from '@/features/system/data';
import { SystemInfoCard } from '@/features/system/SystemInfoCard';

// Render per request: the build must not call the backend.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let info: SystemInfo | undefined;
  try {
    info = await getSystemInfo();
  } catch (e) {
    console.error('Failed to load system info', e);
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-12">
      <h1 className="text-2xl font-semibold">MySchool</h1>
      {info ? <SystemInfoCard info={info} /> : <SystemInfoCard error />}
    </main>
  );
}
