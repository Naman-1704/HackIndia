# Optional: run the whole app in a container (e.g. on a VPS, Railway, Render, Fly.io).
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
VOLUME ["/app/data"]
CMD ["node", "src/server.js"]
