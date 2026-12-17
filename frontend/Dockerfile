# Stage 1: Build Angular 22 browser + SSR server bundle
FROM node:22-alpine AS builder
WORKDIR /app/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/angular.json frontend/tsconfig.json frontend/tsconfig.app.json ./
COPY frontend/public ./public
COPY frontend/src ./src
RUN npm run build

# Stage 2: Minimal Node SSR runtime image (non-root)
FROM node:22-alpine AS runner
WORKDIR /app/frontend

ENV NODE_ENV=production
ENV PORT=4000

COPY --from=builder /app/frontend/package.json ./package.json
COPY --from=builder /app/frontend/package-lock.json ./package-lock.json
COPY --from=builder /app/frontend/dist ./dist

# Install only production server dependencies required by server.mjs / Angular SSR
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

RUN chown -R node:node /app/frontend
USER node

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/frontend/server/server.mjs"]
