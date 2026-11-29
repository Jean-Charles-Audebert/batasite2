# API membres — à construire depuis la racine du dépôt :
#   docker build -f members/api/Dockerfile .
FROM node:20-alpine

ENV NODE_ENV=production
WORKDIR /app/members/api

# Dépendances de production uniquement
COPY members/api/package*.json ./
RUN npm ci --omit=dev

# Briques communes (sans dépendance) puis code de l'API, à la même place que dans le dépôt
COPY shared /app/shared
COPY members/api/src ./src

# Avatars : dossier persistant (volume), seul dossier où l'API peut écrire
ENV AVATAR_DIR=/app/data/avatars
RUN mkdir -p /app/data/avatars && chown -R node:node /app/data

# Utilisateur non privilégié
USER node
EXPOSE 5100
CMD ["node", "src/server.js"]
