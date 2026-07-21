# Étape 1 : build de l'application Vue
FROM node:22-alpine AS build
WORKDIR /app

# URL du backend « cuite » dans le build :
#   dev/local : http://localhost:8000 (défaut)
#   production: /api  (reverse proxy nginx, voir docker-compose.prod.yml)
ARG VITE_API_URL=http://localhost:8000
ENV VITE_API_URL=$VITE_API_URL

COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build-only

# Étape 2 : service statique nginx (SPA + reverse proxy /api)
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
