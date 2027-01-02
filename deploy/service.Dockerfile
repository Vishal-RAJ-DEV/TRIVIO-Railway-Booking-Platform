FROM node:22.21.0-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app/service

FROM base AS build
ARG SERVICE
COPY ${SERVICE}/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY ${SERVICE}/ ./
# The five database owners need the Prisma CLI at runtime for migrate deploy.
RUN if [ -f prisma.config.ts ]; then node node_modules/prisma/build/index.js generate; \
    else npm prune --omit=dev --ignore-scripts --no-audit --no-fund; fi

FROM base
ENV NODE_ENV=production
COPY --from=build /app/service/ ./
COPY shared/ /app/shared/
COPY deploy/start-service.js /app/start-service.js
RUN mkdir -p logs && chown node:node logs
USER node
CMD ["node", "/app/start-service.js"]
