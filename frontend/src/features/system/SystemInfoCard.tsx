import type { SystemInfo } from './data';

type Props = { info: SystemInfo; error?: never } | { info?: never; error: true };

/** Presentational: backend name + version, or an error state. Plain strings until i18n (F-003). */
export function SystemInfoCard(props: Props) {
  if (props.error) {
    return (
      <section
        role="alert"
        className="w-full max-w-md rounded-lg border border-red-300 bg-red-50 p-6 text-start text-red-800"
      >
        Backend unavailable.
      </section>
    );
  }

  const { name, version } = props.info;
  return (
    <section
      aria-label="Backend"
      className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 text-start shadow-sm"
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="font-medium text-zinc-500">Backend</dt>
        <dd data-testid="system-name">{name}</dd>
        <dt className="font-medium text-zinc-500">Version</dt>
        <dd data-testid="system-version" className="font-mono">
          {version}
        </dd>
      </dl>
    </section>
  );
}
