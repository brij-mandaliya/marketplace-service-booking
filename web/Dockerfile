# syntax=docker/dockerfile:1.7
# ---------------------------------------------------------------------------
# Frontend image: Next.js 14 standalone output.
# NEXT_PUBLIC_* values are inlined at build time, so they are build args.
# ---------------------------------------------------------------------------
FROM node:25-alpine AS deps

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund


FROM node:25-alpine AS builder

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

ARG NEXT_PUBLIC_API_URL=/api/v1
# Test mode (simulated payments + demo credentials) is opt-in: only "true" enables it.
ARG NEXT_PUBLIC_TEST_MODE=false
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ARG API_PROXY_TARGET=http://127.0.0.1:8000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_TEST_MODE=$NEXT_PUBLIC_TEST_MODE \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    API_PROXY_TARGET=$API_PROXY_TARGET

COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build


FROM node:25-alpine AS runner

WORKDIR /app

# Server components (service metadata, sitemap) fetch the API at runtime.
ARG API_PROXY_TARGET=http://127.0.0.1:8000
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    API_PROXY_TARGET=$API_PROXY_TARGET

RUN addgroup -S --gid 1001 nodejs \
    && adduser -S --uid 1001 nextjs -G nodejs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
