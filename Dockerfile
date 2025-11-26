# syntax=docker/dockerfile:1

# --- СТАДИЯ 1: Базовый образ ---
FROM node:22-alpine AS base
# Установка dumb-init для корректной обработки сигналов процесса (рекомендуется)
RUN apk --no-cache add dumb-init
RUN mkdir -p /home/node/app && chown node:node /home/node/app
WORKDIR /home/node/app
USER node
RUN mkdir tmp

# --- СТАДИЯ 2: Установка зависимостей (включая devDependencies) ---
FROM base AS dependencies
COPY --chown=node:node ./package*.json ./
RUN npm ci --prefer-offline --no-audit

# --- СТАДИЯ 3: Сборка приложения ---
FROM dependencies AS build
COPY --chown=node:node . .
RUN node ace build --production

# --- СТАДИЯ 4: Финальный образ для продакшена (только production dependencies) ---
FROM base AS production
ENV NODE_ENV=production
ENV PORT=3333
ENV HOST=0.0.0.0

# Копирование только production зависимостей
COPY --chown=node:node ./package*.json ./
RUN npm ci --production --prefer-offline --no-audit --silent

# Копирование собранного приложения из стадии "build"
COPY --chown=node:node --from=build /home/node/app/build ./build

# Запуск приложения с использованием dumb-init
CMD ["dumb-init", "node", "build/server.js"]