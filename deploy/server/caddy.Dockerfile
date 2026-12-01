FROM node:26.13.1-trixie-slim AS build
WORKDIR /src
RUN npm install --global pnpm@12.24.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY packages/api-client/package.json packages/api-client/package.json
RUN pnpm install --frozen-lockfile
COPY apps/web/ apps/web/
COPY packages/api-client/ packages/api-client/
RUN pnpm --dir apps/web build

FROM caddy:2.11.8-alpine
COPY deploy/server/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/apps/web/dist/ /srv/
