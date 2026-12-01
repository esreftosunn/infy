FROM node:22-bookworm-slim

# 16:9 PDF teklif sunumu üretimi için Chromium + Türkçe fontlar
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    fonts-liberation \
    fonts-dejavu-core \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.js ./
COPY db ./db
COPY lib ./lib
COPY public ./public

ENV NODE_ENV=production
ENV PORT=3030
ENV DB_FILE=/data/infy.db
ENV CHROME_PATH=/usr/bin/chromium

EXPOSE 3030

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3030)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
