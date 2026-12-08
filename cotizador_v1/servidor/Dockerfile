# Bot de cotizaciones por WhatsApp (Chatwoot). Construir desde la raíz del repo:
#   docker build -f servidor/Dockerfile -t cotizador-bot .
FROM node:24-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY src ./src
COPY public ./public
COPY servidor ./servidor
ENV NODE_ENV=production CARPETA_DATOS=/app/datos
VOLUME ["/app/datos"]
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+(process.env.PUERTO||3001)+'/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["pnpm", "servidor"]
