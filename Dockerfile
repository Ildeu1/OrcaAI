FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
# Copias explícitas: credenciais, bancos e backups locais nunca entram na imagem.
COPY package.json server.mjs manage.mjs backup.mjs ./
COPY src/ ./src/
COPY public/ ./public/
RUN node --check server.mjs && node --check public/sw.js
EXPOSE 8787
CMD ["node", "server.mjs"]
