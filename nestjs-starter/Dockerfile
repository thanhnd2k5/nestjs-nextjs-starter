FROM node:24-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.34.4 --activate
COPY package.json pnpm-lock.yaml ./

FROM base AS deps
COPY prisma.config.ts ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

FROM deps AS migrator
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM deps AS builder
COPY nest-cli.json tsconfig*.json ./
COPY src ./src
# Generate with the compiler settings present so CJS imports match the emitted files.
RUN pnpm exec prisma generate && pnpm run build

FROM base AS prod-deps
# The Prisma client is compiled into dist by the builder.
RUN pnpm install --prod --ignore-scripts --frozen-lockfile

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3001
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY package.json ./
USER node
RUN node -e "require('./dist/generated/prisma/client.js')"

FROM runtime AS worker
ENV APP_MODE=worker
CMD ["node", "dist/worker.js"]

FROM runtime AS api
ENV APP_MODE=api
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
