# syntax=docker/dockerfile:1
# scripts/build-image.sh supplies versions from package.json (or user overrides).
ARG NODE_VERSION
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# npm prepare must be available before the dependency layer runs.
COPY .husky/install.mjs ./.husky/install.mjs
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ARG CODEX_VERSION
ARG CLAUDE_VERSION
RUN apt-get update && apt-get install -y --no-install-recommends git openssh-client ca-certificates tini \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global @openai/codex@${CODEX_VERSION} @anthropic-ai/claude-code@${CLAUDE_VERSION} \
    && npm cache clean --force
ARG VCS_REF=unknown
LABEL org.opencontainers.image.source="https://github.com/givingwu/flowtory-snapshot" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.revision=$VCS_REF
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node server/api ./server/api
COPY --chown=node:node server/application ./server/application
COPY --chown=node:node server/adapters ./server/adapters
COPY --chown=node:node server/domain ./server/domain
COPY --chown=node:node server/engine ./server/engine
COPY --chown=node:node server/storage ./server/storage
COPY --chown=node:node shared ./shared
COPY --chown=node:node scripts/container-start.mts scripts/container-health.mts ./scripts/
RUN mkdir -p /data /projects && chown node:node /data /projects
ENV NODE_ENV=production FLOWTORY_DATA_DIR=/data FLOWTORY_PORT=4173 FLOWTORY_BIND_HOST=0.0.0.0 HOME=/home/node
USER node
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 CMD ["node", "scripts/container-health.mts"]
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "scripts/container-start.mts"]
