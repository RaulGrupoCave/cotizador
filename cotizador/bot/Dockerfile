# Bot de cotizaciones por WhatsApp. Construir desde la carpeta cotizador/ (necesita bot/ y nucleo/):
#   docker build -f bot/Dockerfile -t cotizador-bot .
FROM node:24-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY nucleo/package.json nucleo/
COPY bot/package.json bot/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --filter @cotizador/bot...
COPY nucleo ./nucleo
COPY bot ./bot
WORKDIR /app/bot
ENV NODE_ENV=production CARPETA_DATOS=/app/datos
VOLUME ["/app/datos"]
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+(process.env.PUERTO||3001)+'/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["pnpm", "servidor"]
