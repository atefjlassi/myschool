// PostToolUse (Edit|Write): run Prettier on edited frontend files, if Prettier is installed.
// Java formatting runs via `mvn spotless:apply` in the dev agents' final step (too slow per edit).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

const filePath = JSON.parse(raw || '{}')?.tool_input?.file_path ?? '';
const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const frontendDir = join(projectDir, 'frontend');

const inFrontend = /[\\/]frontend[\\/](?!node_modules[\\/]|\.next[\\/])/.test(filePath);
// .prettierignore handles the remaining exclusions (generated schema, CLAUDE.md, …)
const formattable = /\.(ts|tsx|mts|cts|js|mjs|css|json|md)$/.test(filePath);
const prettierBin = join(frontendDir, 'node_modules', 'prettier', 'bin', 'prettier.cjs');

if (!inFrontend || !formattable || !existsSync(prettierBin)) process.exit(0);

try {
  execFileSync(process.execPath, [prettierBin, '--write', '--log-level', 'warn', filePath], {
    cwd: frontendDir,
    stdio: ['ignore', 'ignore', 'inherit'],
  });
} catch {
  // Formatting failure must never block the edit; syntax errors surface at build time.
}
process.exit(0);
