# Production image of the web app (see deploy/compose.yaml).
FROM node:24-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The deployment gate: an image is only built from code that passes its checks.
# Two test workers: each one starts an embedded PostgreSQL, and a builder may
# have little memory but see every CPU of a shared host.
RUN npm run lint && npx vitest run --maxWorkers=2
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
# The app applies the SQL migrations in ./drizzle on first use.
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
CMD ["npx", "next", "start", "-H", "0.0.0.0", "-p", "3000"]
