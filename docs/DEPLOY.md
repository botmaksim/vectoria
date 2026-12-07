# Vectoria Deployment Guide

Vectoria compiles into a static single-page web application (`dist/`) served by Nginx (`nginx.conf`). There is no backend runtime service or server-side database; all mathematical computations run client-side (browser main thread + WebGL + WebWorkers), and workspace auto-save uses browser `localStorage`.

---

## 1. System Requirements

### Option A: Containerized Deployment (Recommended)

- Linux VM or server (`x86_64` or `arm64`)
- **Docker Engine**: `>= 26.1`
- **Docker Compose plugin**: `>= v2.24`
- **Open TCP ports**:
  - `8080` (default `APP_HOST_PORT`) if accessed directly, or
  - `80` and `443` when fronted by a host reverse proxy (recommended for HTTPS)

### Option B: Bare-Metal Static Build + Host Nginx

- **Node.js**: `22.x` LTS (`v22.22.3` verified; required for building `dist/` and running `postinstall` to copy `mathlive` fonts)
- **npm**: `>= 10`
- **Nginx**: `>= 1.24` (container uses `nginx:alpine`)

---

## 2. Environment & Build Configuration

1. Clone the repository and prepare `.env`:

   ```bash
   git clone git@github.com:botmaksim/vectoria.git /opt/vectoria
   cd /opt/vectoria
   cp .env.example .env
   ```

2. Review and adjust `.env` values as needed:

   | Variable         | Default   | Purpose                                                                              |
   | ---------------- | --------- | ------------------------------------------------------------------------------------ |
   | `VITE_APP_HOST`  | `0.0.0.0` | Local Vite dev host (unused in production Nginx container)                           |
   | `VITE_APP_PORT`  | `3000`    | Local Vite dev port (unused in production Nginx container)                           |
   | `VITE_BASE_URL`  | `/`       | Public base URL prefix baked into asset links during `npm run build` / Docker build  |
   | `VITE_LOG_LEVEL` | `INFO`    | Browser console log verbosity (`DEBUG`, `INFO`, `WARN`, `ERROR`) baked at build time |
   | `APP_HOST_PORT`  | `8080`    | Host port mapped to container port `80` in `docker-compose.yml`                      |

> [!NOTE]
> Vectoria requires **zero API keys, database credentials, or external secrets**. Because `VITE_BASE_URL` and `VITE_LOG_LEVEL` are evaluated at Vite bundle time, changing them for production requires rebuilding the static assets (`docker compose build --no-cache` or `npm run build`).

> [!NOTE]
> Vectoria uses no server-side database, so no database migration or seed step is required during initial setup or upgrades.

---

## 3. Deploying with Docker & Docker Compose

### Step 1: Deterministic Clean Image Build

Build cleanly without layer cache when deploying a fresh release or updating dependencies:

```bash
docker compose build --no-cache
```

Alternatively, pass explicit build arguments or invoke `docker build` / CMake shortcuts:

```bash
docker build --no-cache \
  --build-arg VITE_BASE_URL=/ \
  --build-arg VITE_LOG_LEVEL=INFO \
  -t vectoria-app:latest .
```

_(Note: [../CMakeLists.txt](../CMakeLists.txt) also provides `cmake --build build --target docker-build` and `docker-up` shortcuts targeting `8080:80`.)_

### Step 2: Start the Service

```bash
docker compose up -d
```

### Step 3: Verify Healthcheck and Routing

Check container health and verify HTTP endpoints:

```bash
docker compose ps
docker exec vectoria wget -q -O- http://127.0.0.1/health
curl -I --noproxy '*' http://127.0.0.1:${APP_HOST_PORT:-8080}/
curl -I --noproxy '*' http://127.0.0.1:${APP_HOST_PORT:-8080}/health
```

Expected responses:

- `GET /health` -> `HTTP/1.1 200 OK`, `Content-Type: text/plain`, body `ok`
- `GET /` -> `HTTP/1.1 200 OK` serving `index.html`
- Any unknown path (SPA fallback via `try_files $uri $uri/ /index.html;`) -> `HTTP/1.1 200 OK`

Inside `Dockerfile` and `docker-compose.yml`, the built-in healthcheck polls `wget -q --spider http://127.0.0.1/health` every `30s` (`timeout: 5s`, `retries: 3`, `start_period: 10s`).

---

## 4. Direct Deployment Without Docker (Host Nginx)

If deploying directly on a Linux server without Docker:

```bash
cd /opt/vectoria
cp .env.example .env
# Edit .env if serving under a custom VITE_BASE_URL or VITE_LOG_LEVEL
npm ci
set -a && source .env && set +a
npm run build
sudo mkdir -p /var/www/vectoria
sudo rsync -a --delete dist/ /var/www/vectoria/
```

Configure `/etc/nginx/sites-available/vectoria.conf` based on [../nginx.conf](../nginx.conf), replacing `root /usr/share/nginx/html;` with `root /var/www/vectoria;`:

```bash
sudo ln -sf /etc/nginx/sites-available/vectoria.conf /etc/nginx/sites-enabled/vectoria.conf
sudo nginx -t
sudo systemctl reload nginx
```

Verify static assets and fonts are served cleanly (`ls -la /var/www/vectoria/mathlive-fonts`).

---

## 5. Host Reverse Proxy & HTTPS (TLS)

When exposing Vectoria to the public internet, run `docker compose` bound locally (e.g., set `127.0.0.1:${APP_HOST_PORT:-8080}:80` in an override file or firewall port `8080`) behind a TLS-terminating host Nginx instance:

```nginx
server {
    listen 80;
    server_name vectoria.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name vectoria.example.com;

    ssl_certificate     /etc/letsencrypt/live/vectoria.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/vectoria.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Issue certificates cleanly with Certbot (`sudo certbot --nginx -d vectoria.example.com`) and open firewall ports `80/tcp` and `443/tcp` (`sudo ufw allow 'Nginx Full'`).

If serving under a subpath (for example `https://example.com/vectoria/`), set `VITE_BASE_URL=/vectoria/` in `.env`, rebuild cleanly (`docker compose build --no-cache`), and strip or rewrite the prefix in the upstream proxy if needed.

---

## 6. Safe Updates, Logs & Troubleshooting

### Safe Release Upgrade

1. Preserve the current working image before rebuilding so instant rollback stays available:

   ```bash
   docker tag vectoria-app:latest vectoria-app:previous
   ```

2. Pull verified changes and rebuild deterministically:

   ```bash
   git pull --ff-only origin main
   docker compose build --no-cache
   docker compose up -d
   ```

3. Verify the container status becomes `healthy` and `/health` returns `ok`:

   ```bash
   docker compose ps
   docker exec vectoria wget -q -O- http://127.0.0.1/health
   ```

### Viewing Logs

```bash
docker compose logs -f vectoria
```

_(Nginx access logs and runtime worker notices stream to container `stdout`/`stderr`; `/health` requests have `access_log off;` to keep logs clean.)_

### Common Troubleshooting

| Symptom                              | Likely Cause                                               | Fix                                                                       |
| ------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| Blank math symbols in `<math-field>` | `postinstall` was skipped (`public/mathlive-fonts/` empty) | Run `npm ci` cleanly or rebuild with `docker compose build --no-cache`    |
| 404 on `/assets/*` under a subpath   | `VITE_BASE_URL` built as `/` while served at `/subpath/`   | Set `VITE_BASE_URL=/subpath/` in `.env` and rebuild                       |
| Port allocation failure on startup   | Port `8080` already bound on host                          | Set `APP_HOST_PORT=8081` (or free port) in `.env` and restart             |
| Stale JS/CSS served after upgrade    | Aggressive client/proxy caching of `index.html`            | Keep `index.html` uncached (`try_files`) and cache only hashed `/assets/` |

---

## 7. Rollback Procedure

If a release exhibits regressions after upgrade:

### Instant Image Rollback (Docker)

```bash
docker tag vectoria-app:previous vectoria-app:latest
docker compose up -d --no-build
```

Verify recovery via `docker compose ps` and `docker exec vectoria wget -q -O- http://127.0.0.1/health`.

### Source-Level Rollback

```bash
git checkout <previous-known-good-tag-or-commit>
docker compose build --no-cache
docker compose up -d
```
