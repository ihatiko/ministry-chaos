# Мульти-таргетная сборка: один общий build-этап + два образа под ключ.
#   • api — Node-бэкенд (Express + SQLite + игровой мастер на LLM).
#   • web — Angie (angie-minimal): отдаёт собранный SPA и проксирует /api на api.
# docker-compose поднимает оба таргета; общий build-этап кэшируется BuildKit.

# --- build: собираем shared + client + server ---
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
RUN npm run build

# --- api: Node-бэкенд (API игрового мастера) ---
# Клиент здесь не нужен — статику отдаёт Angie; сервер за прокси получает только /api.
FROM node:22-bookworm-slim AS api
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
RUN npm ci --omit=dev --workspace server --workspace shared
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/server/dist server/dist
COPY prompts prompts
COPY config config
EXPOSE 3000
CMD ["node", "server/dist/index.js"]

# --- web: Angie (angie-minimal) — статика SPA + reverse-proxy /api → api:3000 ---
FROM docker.angie.software/angie:minimal AS web
COPY deploy/angie/default.conf /etc/angie/http.d/default.conf
COPY --from=build /app/client/dist /usr/share/angie/html
EXPOSE 80
