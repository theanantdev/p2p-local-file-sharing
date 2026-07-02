FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json

RUN addgroup -S nodejs && adduser -S nodeuser -G nodejs && \
    chown -R nodeuser:nodejs /app
USER nodeuser
EXPOSE 3000



CMD ["node", "dist/server.cjs"]

