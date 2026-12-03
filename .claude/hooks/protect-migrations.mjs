// PreToolUse (Edit|Write): block changes to Flyway migrations already committed to git.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

const filePath = JSON.parse(raw || '{}')?.tool_input?.file_path ?? '';
const isMigration = /[\\/]db[\\/]migration[\\/]V[^\\/]*\.sql$/i.test(filePath);

if (!isMigration || !existsSync(filePath)) process.exit(0);

try {
  execFileSync('git', ['ls-files', '--error-unmatch', filePath], { stdio: 'ignore' });
} catch {
  process.exit(0); // not tracked yet: still a draft, editing allowed
}

console.error(
  `Blocked: ${filePath} is a committed Flyway migration. ` +
  'Create a new migration (db-migration skill) instead of editing it.'
);
process.exit(2);
