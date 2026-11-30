# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /app
# Desktop tooling stays in the repository, but no Electron binary is needed here.
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js jsconfig.json ./
COPY src/ ./src/
COPY public/ ./public/
COPY backend/ ./backend/
COPY lib/ ./lib/
RUN npm test && npm run build

FROM node:24-bookworm-slim AS production-dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3100
COPY --from=production-dependencies /app/package.json /app/package-lock.json ./
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/backend/server.js /app/backend/permissions.js /app/backend/config.js ./backend/
COPY config.ini ./config.ini
COPY --from=build /app/lib/loadKlassenUndSchueler.js ./lib/
USER node
EXPOSE 3100
CMD ["npm", "start"]
