// Fails fast when the `node` on PATH can't run this project (ADR-0007, frontend/CLAUDE.md).
// npm runs this script with the same `node` the Next.js/Vitest/Playwright shims resolve from PATH,
// so a 32-bit or outdated install is caught here instead of hanging at "Compiling / ...".
const REQUIRED_MAJOR = 24;
const SUPPORTED_ARCHS = ['x64', 'arm64']; // Next.js ships no native compiler for ia32

const major = Number(process.versions.node.split('.')[0]);
const problems = [];
if (major < REQUIRED_MAJOR) problems.push(`Node >= ${REQUIRED_MAJOR} required`);
if (!SUPPORTED_ARCHS.includes(process.arch)) problems.push(`64-bit Node required`);

if (problems.length > 0) {
  console.error(
    `\n✖ ${problems.join(', ')} (found ${process.version} ${process.arch} at ${process.execPath}).\n` +
      `  Put a 64-bit Node ${REQUIRED_MAJOR}+ first on PATH, then retry. See README "Frontend".\n`,
  );
  process.exit(1);
}
