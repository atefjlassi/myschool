// Stub of the Spring API for Playwright: Next fetches data server-side, so page.route
// cannot fake it (ADR-0007). Responses must stay shaped like docs/api/openapi.yaml.
import { createServer } from 'node:http';

const port = Number(process.env.STUB_BACKEND_PORT ?? 4010);

const routes = {
  'GET /api/v1/system/info': {
    status: 200,
    body: { name: 'myschool-backend', version: '9.9.9-e2e', buildTime: '2026-12-05T00:00:00Z' },
  },
  // Readiness probe for Playwright's webServer.
  'GET /health': { status: 200, body: { status: 'UP' } },
};

const server = createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://stub').pathname;
  const route = routes[`${req.method} ${path}`];
  const status = route?.status ?? 404;
  const body = route?.body ?? {
    type: 'about:blank',
    title: 'Not Found',
    status: 404,
    detail: `No stub for ${req.method} ${path}`,
  };
  res.writeHead(status, {
    'Content-Type': route ? 'application/json' : 'application/problem+json',
  });
  res.end(JSON.stringify(body));
});

server.listen(port, () => {
  console.log(`stub backend listening on http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
