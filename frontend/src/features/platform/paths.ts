/** Platform console paths. The console is French-only (F-004 §10.1), hence the fixed `/fr`. */
export const CONSOLE_ORGANIZATIONS = '/fr/platform/organizations';
export const CONSOLE_AUDIT = '/fr/platform/audit';

export function organizationPath(organizationId: string): string {
  return `${CONSOLE_ORGANIZATIONS}/${organizationId}`;
}
