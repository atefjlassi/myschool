import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Deployed as a Node server (Docker image), not static files — ADR-0007.
  output: 'standalone',
  experimental: {
    // No upgrade reminders in AGENTS.md: versions change only through an approved spec/ADR.
    agentUpgrade: false,
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
