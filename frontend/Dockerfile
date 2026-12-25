# Frontend image (x64 and arm64), a Node server (ADR-0007). Build from the repository root: the API contract is
# outside frontend/.
#   docker build -f frontend/Dockerfile -t myschool-frontend .
FROM node:24-slim AS build
WORKDIR /src/frontend
ENV NEXT_TELEMETRY_DISABLED=1
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY docs/api ../docs/api
COPY frontend ./
RUN npm run build && mkdir -p public

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /src/frontend/.next/standalone ./
COPY --from=build --chown=node:node /src/frontend/.next/static ./.next/static
COPY --from=build --chown=node:node /src/frontend/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
