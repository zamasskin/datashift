# Multi-stage Dockerfile for production

# ---- Build stage ----
FROM node:20-alpine AS build
WORKDIR /app

# Install dependencies first (better layer caching)
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund

# Copy source
COPY . .

# Build TypeScript and any configured assets
RUN npm run build

# ---- Runtime stage ----
FROM node:20-alpine AS runtime
WORKDIR /app

# Set production env
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3333

# Create non-root user for security
RUN adduser -D -u 10001 appuser

# Install production dependencies in runtime stage
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/package-lock.json* ./
RUN npm ci --omit=dev --no-audit --no-fund

# Copy build output and static assets
COPY --from=build /app/build ./build
COPY --from=build /app/build/public ./public
COPY --from=build /app/build/resources ./resources
COPY --from=build /app/docker-entrypoint.sh ./docker-entrypoint.sh

# Ensure entrypoint is executable
RUN chmod +x ./docker-entrypoint.sh

# Expose application port
EXPOSE 3333

USER appuser

# Use entrypoint to run migrations and then start server
ENTRYPOINT ["sh", "./docker-entrypoint.sh"]