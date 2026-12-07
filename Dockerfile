FROM node:22-alpine AS builder

WORKDIR /app

ARG VITE_BASE_URL=/
ARG VITE_LOG_LEVEL=INFO
ENV VITE_BASE_URL=${VITE_BASE_URL}
ENV VITE_LOG_LEVEL=${VITE_LOG_LEVEL}

COPY package*.json ./
COPY public/favicon.svg ./public/favicon.svg
RUN npm ci

COPY index.html svelte.config.js tsconfig*.json vite.config.ts ./
COPY src ./src

RUN npm run build

FROM nginx:alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --retries=3 --start-period=10s \
  CMD wget -q --spider http://127.0.0.1/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
