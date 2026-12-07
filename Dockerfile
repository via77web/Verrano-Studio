# Worker image: generation + FFmpeg rendering. The web app runs separately (npm run build && npm start, or Vercel).
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-inter fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm install --no-save tsx@4
COPY tsconfig.json ./
COPY src ./src

ENV NODE_ENV=production
USER node
CMD ["npx", "tsx", "src/worker/index.ts"]
