# GhostPaper — Secure Examination Vault

GhostPaper is a full-stack **Node.js + Express + React (Vite + PWA)** platform for cryptographic examination paper custody, trustee quorum approvals, timed release, forensic leak tracing, and offline vault access (`<= 200`-byte `.gpauth` HMAC-SHA256 authorization tokens + Web Crypto AES-256-GCM decryption).

## Architecture

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite, Installable PWA (`frontend/` → `dist/`)
- **Backend:** Express.js API server with AES-256-GCM encryption, 3-of-5 Shamir Secret Sharing over GF(256), scrypt password hashing, TF-IDF leak tracing, and persistent JSON store (`server.ts`, `server/` → `dist-server/server.mjs`)
- **Offline Data Store:** `paper_generation/` (bundled question bank & manifest papers)
- **Runtime Persistence:** Stored in `DATA_DIR` (defaults to `./data`), containing `ghostpaper-db.json`, `share_storage.key`, and `offline_signing.key`

---

## Local Development

**Requirements:** Node.js 20+ (Node 22+ recommended)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

---

## Build & Production Run (Any Node.js Host / VPS)

```bash
npm install
npm run build:all
NODE_ENV=production PORT=3000 DATA_DIR=/var/lib/ghostpaper/data npm run start:bundle
```

*(On Node 22+, you can also run `NODE_ENV=production npm start` directly against `server.ts`.)*

Health check endpoints:
- `GET /healthz`
- `GET /api/health`

---

## Environment Variables

Copy `.env.example` to `.env` and configure as needed:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | Set to `production` to serve built `dist/` static files without Vite |
| `PORT` | `3000` | HTTP port injected by your host or reverse proxy |
| `HOST` | `0.0.0.0` | Bind address |
| `DATA_DIR` | `./data` | Directory for persisted database & auto-generated keys (mount a persistent volume here) |
| `CORS_ORIGINS` | *(empty)* | Comma-separated allowed origins when deploying the frontend separately (e.g. `https://app.example.com`) |
| `SHARE_STORAGE_KEY_HEX` | *(auto-generated)* | Optional 64-char hex (32-byte) key for encrypting stored trustee shares |
| `OFFLINE_SIGNING_KEY_HEX` | *(auto-generated)* | Optional 64-char hex (32-byte) key for signing `<= 200`-byte `.gpauth` tokens |
| `VITE_API_BASE_URL` | *(empty)* | Optional frontend build-time API URL when hosting `dist/` separately from the backend |

Generate 32-byte hex keys cleanly with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Deploy Anywhere

### 1. Docker / Docker Compose (VPS, Linux, Windows, macOS, NAS)

```bash
docker compose up --build -d
```

Data persists automatically in the named volume `ghostpaper_data` mounted at `/app/data`.

Or build & run the Docker image directly:

```bash
docker build -t ghostpaper .
docker run -d \
  --name ghostpaper \
  -p 3000:3000 \
  -v ghostpaper_data:/app/data \
  --restart unless-stopped \
  ghostpaper
```

### 2. Render (`render.yaml`)

1. Push this repository to GitHub/GitLab.
2. In Render, choose **New → Blueprint** and select this repository.
3. Render automatically creates the Node service, mounts the persistent disk at `/app/data`, and checks `/healthz`.

### 3. Railway (`railway.json`)

1. Push this repository to GitHub.
2. Create a new Railway project from the repo — Railway automatically uses `Dockerfile` and `railway.json`.
3. Attach a **Volume** mounted at `/app/data` so accounts, papers, and keys persist across redeploys.

### 4. Google Cloud Run / Container Platforms

```bash
gcloud run deploy ghostpaper \
  --source . \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production,SHARE_STORAGE_KEY_HEX=<64-hex>,OFFLINE_SIGNING_KEY_HEX=<64-hex>
```

*(Because Cloud Run containers are stateless by default, provide `SHARE_STORAGE_KEY_HEX` and `OFFLINE_SIGNING_KEY_HEX` or mount a persistent volume at `/app/data`.)*

### 5. Embed Inside Another Web Platform (Separate Frontend + Backend)

- **Backend:** Deploy the Docker container or Node server and set `CORS_ORIGINS=https://your-portal.example.com`.
- **Frontend:** Build the static bundle pointing to your backend API:

```bash
VITE_API_BASE_URL=https://api.your-domain.com npm run build
```

Upload the generated `dist/` folder to **Vercel**, **Netlify**, **Cloudflare Pages**, **Nginx**, or **S3/CDN**. Because the server does not send `X-Frame-Options: DENY`, GhostPaper can also be embedded inside an internal college portal `<iframe>` over HTTPS.

### 6. Package as an Android / iOS App (Capacitor)

A ready-to-use `capacitor.config.json` is included pointing `webDir` to `dist/`. On a local machine with Android Studio (Android) or Xcode (macOS):

```bash
npm install
VITE_API_BASE_URL=https://your-deployed-backend.com npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap sync
npx cap open android
```

From Android Studio, build a signed `.apk` or `.aab`. (Ensure your backend sets `CORS_ORIGINS=https://localhost,capacitor://localhost`.)

---

## Account Provisioning Security

- Public self-registration is disabled (`POST /api/auth/register` returns `403`).
- On first launch with no administrator, the login page shows a one-time **Set Up Administrator** flow (`POST /api/auth/bootstrap-admin`), which permanently locks once the first Administrator is created.
- Trustees and Examination Centre operators are registered strictly by signed-in Administrators inside the dashboard.
- Offline paper vaults work without internet once sealed and saved on-device, requiring the `<= 200`-byte `.gpauth` file, registered UTC exam time, and authorized password.

## Verification

```bash
npm run lint
npm test
npm run build:all
```
