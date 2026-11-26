# Jober remote browser — headed Chromium in Xvfb, exposed through noVNC.
# The Playwright base image already ships the browsers, so no download at build time.
FROM mcr.microsoft.com/playwright:v1.49.1-noble

ENV DEBIAN_FRONTEND=noninteractive \
    DISPLAY=:99 \
    PORT=8080 \
    NODE_ENV=production

RUN apt-get update && apt-get install -y --no-install-recommends \
      xvfb x11vnc novnc websockify python3-websockify \
      fluxbox x11-utils dbus-x11 fonts-liberation fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY automation/browser/package.json ./package.json
RUN npm install --omit=dev --no-audit --no-fund

COPY automation/browser/server.mjs ./server.mjs
# Single source of truth for the fill logic, shared with the extension/bookmarklet.
COPY extension/filler.js ./filler.js
COPY automation/browser/entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh && mkdir -p /data/shots

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["./entrypoint.sh"]
