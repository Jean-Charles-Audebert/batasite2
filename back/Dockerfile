# Backend Dockerfile
FROM node:20-alpine

WORKDIR /app

ENV NODE_ENV=production

# Dépendances de production uniquement
COPY package*.json ./
RUN npm ci --omit=dev

# Code de l'application
COPY src ./src

# Les médias sont dans le volume monté sur /app/uploads (voir docker-compose.yml)
RUN mkdir -p /app/uploads/content

EXPOSE 5000

CMD ["node", "src/server.js"]
