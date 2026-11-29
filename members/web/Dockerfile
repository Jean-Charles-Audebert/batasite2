# Application membres (PWA) — à construire depuis la racine du dépôt :
#   docker build -f members/web/Dockerfile .
FROM node:20-alpine AS build
WORKDIR /app
COPY members/web/package*.json ./
RUN npm ci
COPY members/web/ ./
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY members/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY members/web/security-headers.conf /etc/nginx/snippets/security-headers.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
