FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl fontconfig fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci && npm run generate
COPY --chown=node:node . .
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
