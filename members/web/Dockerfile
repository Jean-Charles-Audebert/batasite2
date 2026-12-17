# Application membres (PWA) — à construire depuis la racine du dépôt :
#   docker build -f members/web/Dockerfile --build-arg VITE_APP_NAME="…" --build-arg VITE_APP_SHORT_NAME="…" \
#     --build-arg VITE_THEME_COLOR="#…" .
# Ces trois valeurs ne servent qu'à l'appli installée (manifeste PWA) ; le reste vient de l'API.
FROM node:20-alpine AS build
WORKDIR /app
COPY members/web/package*.json ./
RUN npm ci
COPY members/web/ ./
ARG VITE_APP_NAME="Espace membres"
ARG VITE_APP_SHORT_NAME="Membres"
ARG VITE_THEME_COLOR="#0f766e"
ENV VITE_APP_NAME=$VITE_APP_NAME VITE_APP_SHORT_NAME=$VITE_APP_SHORT_NAME VITE_THEME_COLOR=$VITE_THEME_COLOR
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY members/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY members/web/security-headers.conf /etc/nginx/snippets/security-headers.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
