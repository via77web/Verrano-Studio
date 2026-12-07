# VERRANO render/generation worker for Cloudflare Containers.
# Build context is the repo root (see cloud/render/wrangler.jsonc).
FROM node:22-bookworm-slim
# FFmpeg with drawtext/libass, plus fonts for on-screen text.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core fonts-liberation ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm install --no-save tsx@4
COPY tsconfig.json ./
COPY src ./src
ENV NODE_ENV=production WORKER_EXIT_WHEN_IDLE_S=90
# Health port so the platform sees the container as started.
EXPOSE 8080
CMD ["sh", "-c", "node -e \"require('http').createServer((q,r)=>r.end('ok')).listen(8080)\" & exec npx tsx src/worker/index.ts"]
