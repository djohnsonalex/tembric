# syntax=docker/dockerfile:1

FROM node:22.12.0-slim AS build

WORKDIR /app

RUN npm install -g pnpm@10.33.1

COPY . .

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @tembric/runtime... run build

FROM node:22.12.0-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV TEMBRIC_RUNTIME_MODE=bundle
ENV TEMBRIC_RUNTIME_DATA_DIR=/data

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/runtime ./apps/runtime
COPY --from=build /app/packages ./packages

RUN mkdir -p /data && chown -R node:node /app /data

USER node
WORKDIR /app/apps/runtime

EXPOSE 3000

CMD ["node", "dist/index.js"]
