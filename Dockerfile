# QuotetoTax production image — multi-stage, non-root, standalone Next server.
# Build:  docker build -t quotetotax .
# Run:    docker run -p 3000:3000 --env-file .env \
#           -e DATABASE_URL=... quotetotax
# The default command runs `prisma migrate deploy` then the standalone server
# (evolves start.sh). Postgres must be reachable from the container.

# ---- deps ---------------------------------------------------------------
FROM node:24-alpine AS deps
WORKDIR /app
# libc6-compat: Prisma engines; openssl: crypto deps on musl
RUN apk add --no-cache libc6-compat openssl
COPY package.json package-lock.json ./
RUN npm ci

# ---- build --------------------------------------------------------------
FROM deps AS build
WORKDIR /app
COPY . .
# Build-time dummies only — assertEnvOk() throws at import without them
# (same approach as ci.yml). Overridden by real values at container runtime;
# never use these outside a throwaway build.
ENV NEXT_TELEMETRY_DISABLED=1 \
    BETTER_AUTH_SECRET=build-time-only-dummy-secret-0123456789abcdef \
    DATABASE_URL=postgresql://build-time:dummy@localhost:5432/build_only \
    DATABASE_URL_DIRECT=postgresql://build-time:dummy@localhost:5432/build_only
# NODE_ENV=production is implied by `next build`; distDir stays .next
RUN npx prisma generate && npm run build

# ---- runner -------------------------------------------------------------
FROM node:24-alpine AS runner
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# Non-root user (node image ships nodejs group + node user; add nextjs alias)
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 -G nodejs nextjs

# Production dependencies only
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Prisma CLI (for `migrate deploy` at boot) + the client generated in build
COPY --from=build /app/node_modules/prisma ./node_modules/prisma
COPY --from=build /app/node_modules/@prisma/engines ./node_modules/@prisma/engines
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/prisma ./prisma

# Runtime assets: the help guide is read from disk at request time
COPY --from=build /app/public ./public
COPY --from=build /app/docs/getting-started.md ./docs/getting-started.md

# Standalone server + static assets
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static

# Attachment storage (mount a volume here in production)
RUN mkdir -p /app/data/attachments && chown -R nextjs:nodejs /app
USER nextjs

EXPOSE 3000
# Migrations first, then the server — same contract as start.sh
CMD ["sh", "-c", "npx prisma migrate deploy && node server.js"]
