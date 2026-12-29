FROM node:24-alpine

# Install real network diagnostic binaries used by pingService, traceRouteService, and networkHealthService.
RUN apk add --no-cache iputils-ping traceroute iproute2

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

RUN mkdir -p /app/data && chown -R node:node /app
USER node

ENV NODE_ENV=production
ENV PORT=5000
ENV NED_DB_PATH=/app/data/ned.sqlite

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/api/health || exit 1

CMD ["node", "server.js"]
