# Hilde: one Bun process serves the API, the WebSockets and the built web client.
FROM oven/bun:1.4 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM oven/bun:1.4
WORKDIR /app
ENV NODE_ENV=production
# the server has no runtime dependencies beyond Bun itself: nothing to install here
COPY package.json ./
COPY --from=build /app/dist ./dist
COPY server ./server
COPY shared ./shared
EXPOSE 3000
CMD ["bun", "server/index.ts"]
