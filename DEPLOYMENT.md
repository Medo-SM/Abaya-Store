# Deployment Guide

This guide covers deploying Abaya Store to a production server. The app is a
single Node.js process (Express + SQLite) that serves both the storefront and
the admin panel, so it needs a host that can run Node.js and keep a persistent
disk. Static-only hosting will not work.

For server setup examples, see:

- `deploy/abaya-store.service` — systemd unit
- `deploy/abaya-store.env.example` — production environment file
- `deploy/nginx.conf.example` — Nginx HTTPS reverse proxy
- `deploy/Caddyfile.example` — Caddy automatic-HTTPS reverse proxy

---

## 1. Requirements

- Linux server (VPS, dedicated host, or container platform) with a public
  domain name
- **Node.js 22 or 24 LTS** (minimum supported is Node.js 18, which is
  end-of-life)
- `npm`
- A reverse proxy with HTTPS: **Nginx** or **Caddy**
- Persistent writable storage for:
  - the SQLite database (`DB_PATH`)
  - admin-uploaded images (`UPLOAD_DIR`)
- Build tools (`python3`, `make`, `g++`) if `better-sqlite3` has no prebuilt
  binary for your Node version/platform

The app binds to `127.0.0.1:3000` by default. Only the reverse proxy should be
reachable from the internet.

---

## 2. Environment variables

The server **does not load `.env` files automatically**. Provide variables via
systemd `EnvironmentFile=`, your process manager, or your hosting platform.

| Variable | Required in production | Example | Notes |
|---|---|---|---|
| `NODE_ENV` | Recommended | `production` | Enables secure cookies |
| `PORT` | No | `3000` | HTTP port for Node |
| `HOST` | Yes | `127.0.0.1` | Keep on loopback behind a proxy |
| `TRUST_PROXY` | Yes, behind a proxy | `1` | Trust one proxy hop for `X-Forwarded-For` / `X-Forwarded-Proto`. Do not set if Node is directly exposed. |
| `DB_PATH` | Yes | `/var/lib/abaya-store/shop.db` | SQLite file; parent directory is created automatically |
| `UPLOAD_DIR` | Yes | `/var/lib/abaya-store/uploads` | Uploaded images directory; created automatically |
| `COOKIE_SECURE` | Recommended | `1` | Marks session cookies `Secure`; `NODE_ENV=production` also enables this |
| `ADMIN_NAME` | First run | `Store Admin` | Seeds the first admin only when no admin exists |
| `ADMIN_EMAIL` | First run | `owner@example.com` | Seeds the first admin only when no admin exists |
| `ADMIN_PASSWORD` | First run | a long unique password | Seeds the first admin only when no admin exists |
| `WHATSAPP_NUMBER` | First run | `967771234567` | Digits only; initial value only. Change later in **Admin → Settings**. |
| `OAUTH_BASE_URL` | If using OAuth | `https://your-shop.example` | Public HTTPS origin for OAuth callback URLs |
| `GOOGLE_CLIENT_ID` | Optional | | Enables Google sign-in with the secret below |
| `GOOGLE_CLIENT_SECRET` | Optional | | Google OAuth client secret |
| `APPLE_CLIENT_ID` | Optional | | Apple Service ID |
| `APPLE_TEAM_ID` | Optional | | Apple Developer Team ID |
| `APPLE_KEY_ID` | Optional | | Sign in with Apple key ID |
| `APPLE_PRIVATE_KEY` | Optional | `-----BEGIN PRIVATE KEY-----\n...` | `.p8` key contents; literal `\n` newlines are accepted |

`ADMIN_*` and `WHATSAPP_NUMBER` only seed an empty database. Once the database
exists, manage the shop from the admin panel. The contact email is managed
from **Admin → Settings** as well.

---

## 3. Deploy on a VPS (systemd + Nginx or Caddy)

The example below deploys to `/opt/abaya-store` with state in
`/var/lib/abaya-store`.

### 3.1 Prepare the server and app user

```bash
sudo useradd --system --home /opt/abaya-store --shell /usr/sbin/nologin abaya
sudo mkdir -p /opt/abaya-store
sudo chown abaya:abaya /opt/abaya-store
```

Place the application files in `/opt/abaya-store` as the `abaya` user, then
install production dependencies:

```bash
cd /opt/abaya-store
npm ci --omit=dev
```

### 3.2 Create the environment file

```bash
sudo cp deploy/abaya-store.env.example /etc/abaya-store.env
sudo chown root:abaya /etc/abaya-store.env
sudo chmod 640 /etc/abaya-store.env
sudo nano /etc/abaya-store.env
```

At minimum, set:

```ini
PORT=3000
HOST=127.0.0.1
DB_PATH=/var/lib/abaya-store/shop.db
UPLOAD_DIR=/var/lib/abaya-store/uploads
TRUST_PROXY=1
NODE_ENV=production
COOKIE_SECURE=1
ADMIN_NAME=Store Admin
ADMIN_EMAIL=owner@example.com
ADMIN_PASSWORD=a-long-unique-password
WHATSAPP_NUMBER=967771234567
```

Use a password manager to generate `ADMIN_PASSWORD`. Do not commit this file.

### 3.3 Install the systemd service

```bash
sudo cp deploy/abaya-store.service /etc/systemd/system/abaya-store.service
sudo systemctl daemon-reload
sudo systemctl enable --now abaya-store
sudo systemctl status abaya-store
```

Check the service path and Node binary before starting if your setup differs
from `/opt/abaya-store` and `/usr/bin/node`. The unit uses `StateDirectory=` to
create and own `/var/lib/abaya-store`. If you modify paths, make sure
`DB_PATH` and `UPLOAD_DIR` are writable by the `abaya` user.

View logs:

```bash
sudo journalctl -u abaya-store -f
```

Verify the app is responding locally:

```bash
curl http://127.0.0.1:3000/api/health
# {"ok":true,"service":"abaya-store"}
```

### 3.4 Configure the reverse proxy

Choose **one** of the two examples below. Both forward client IP and protocol
headers, which require `TRUST_PROXY=1` in the app environment.

#### Option A: Nginx

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/abaya-store
sudo nano /etc/nginx/sites-available/abaya-store
# Replace your-shop.example and the TLS certificate paths.
sudo ln -s /etc/nginx/sites-available/abaya-store /etc/nginx/sites-enabled/abaya-store
sudo nginx -t
sudo systemctl reload nginx
```

The example redirects HTTP to HTTPS, proxies to `127.0.0.1:3000`, and allows
`6 MB` request bodies so the app's 5 MB upload limit is reachable. If you do
not have certificates yet, obtain them with Certbot or your CA first, then
enable the TLS server block.

#### Option B: Caddy

```bash
sudo cp deploy/Caddyfile.example /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile
# Replace your-shop.example with your domain.
sudo systemctl reload caddy
```

Caddy obtains and renews TLS certificates automatically and sends
`X-Forwarded-For` / `X-Forwarded-Proto`. Make sure DNS points the domain to the
server and ports 80 and 443 are open.

Do not serve `/opt/abaya-store` directly from the web server. Always proxy to
Node so files such as `server.js`, `db.js`, and the SQLite database stay
private.

### 3.5 First-run configuration

1. Open `https://your-shop.example/api/health` and confirm it returns `{"ok":true,"service":"abaya-store"}`.
2. Sign in at `/account.html` using the seeded admin email/password, then open `/admin.html`.
3. If you need to change the admin password, do it now (see README's
   "Change the admin password" section and stop the server first).
4. Open **Admin → Settings** and set:
   - the real WhatsApp number
   - the contact email shown on the contact page
   - the shop name
5. Open **Admin → Products** and review or replace the seeded catalogue.
6. Open **Admin → Homepage Offer** and update or disable the seeded offer.
7. Place a test order end-to-end (including the WhatsApp confirmation flow),
   then cancel it so stock is restored.

Do not reuse the default `admin@abayastore.local` / `admin123` credentials in
production.

---

## 4. Social login (optional)

If you enable Google or Apple sign-in, set `OAUTH_BASE_URL` to the public HTTPS
origin and configure the provider credentials. Register these callback URLs
with each provider:

- Google: `https://your-shop.example/api/auth/oauth/google/callback`
- Apple: `https://your-shop.example/api/auth/oauth/apple/callback`

Restart the service after changing environment variables:

```bash
sudo systemctl restart abaya-store
```

The Google and Apple buttons appear only when the corresponding variables are
configured. Without them, email/password sign-in continues to work.

---

## 5. Containers and platform-as-a-service

If you deploy with Docker or a Node hosting platform, keep these constraints:

- **Single instance only.** SQLite uses a local file and the auth rate limiter
  is in-memory. Do not use clustering, multiple replicas, or autoscaling
  against the same database.
- **Persistent volume.** Mount a writable volume and point `DB_PATH` and
  `UPLOAD_DIR` into it (for example `/var/lib/abaya-store`). The app cannot
  store the database or uploads on an ephemeral filesystem.
- **Trust proxy.** Platforms that terminate HTTPS and forward requests need
  `TRUST_PROXY=1` (or the correct hop count) so rate limiting sees real client
  IPs and OAuth callback URLs use HTTPS.
- **Build tools.** `better-sqlite3` is a native module. Ensure the runtime
  image architecture/Node version has a prebuilt binary, or include
  `python3`, `make`, and `g++` during `npm ci --omit=dev`.
- **Port binding.** Most platforms inject `PORT`; set `HOST=0.0.0.0` if the
  platform's router connects from outside the container. Use `HOST=127.0.0.1`
  when a local reverse proxy in the same container/host connects.
- **One process.** Start with `npm start` (`node server.js`). There is no build
  step.

---

## 6. Data, backups, and restores

Persistent data consists of:

- the SQLite database at `DB_PATH` (plus `-wal` and `-shm` files while running)
- uploaded images at `UPLOAD_DIR`

Back them up together and store backups off the server. Example using the
systemd defaults:

```bash
# Consistent online SQLite backup
sudo -u abaya sqlite3 /var/lib/abaya-store/shop.db \
  ".backup '/var/lib/abaya-store/shop-$(date +%F).db'"

# Copy database backup and uploads off-server
sudo cp /var/lib/abaya-store/shop-*.db /path/to/offsite/backups/
sudo cp -a /var/lib/abaya-store/uploads /path/to/offsite/backups/uploads-$(date +%F)/
```

To restore:

1. Stop the service: `sudo systemctl stop abaya-store`.
2. Replace the database file and remove stale `shop.db-wal` / `shop.db-shm`.
3. Restore the uploads directory to `UPLOAD_DIR`.
4. Ensure ownership is still `abaya:abaya`.
5. Start the service and verify **Admin → Products** and **Admin → Orders**.

Schema upgrades run automatically at startup; there is no separate migration
command. Back up before upgrading anyway.

---

## 7. Updating the app

```bash
sudo systemctl stop abaya-store
# update files in /opt/abaya-store (git pull, release archive, etc.)
cd /opt/abaya-store
npm ci --omit=dev
sudo systemctl start abaya-store
sudo journalctl -u abaya-store -n 50 --no-pager
curl http://127.0.0.1:3000/api/health
```

Database migrations run automatically when the new server starts. Keep the
existing database and uploads directory in place.

---

## 8. Monitoring and maintenance

- Point uptime monitoring at `GET /api/health` (expects HTTP 200 with
  `{"ok":true,"service":"abaya-store"}`).
- Monitor disk space for the database and uploads volume.
- Schedule daily database and upload backups.
- Keep Node.js and npm dependencies updated; run `npm audit` regularly.
- Keep TLS certificates renewed (automatic with Caddy; use Certbot or similar
  with Nginx).
- Review admin accounts periodically. Promote staff only with the documented
  SQL command while the service is stopped.

---

## 9. Security checklist

- [ ] Change the seeded admin password before or immediately after first boot.
- [ ] Set a real WhatsApp number and contact email in **Admin → Settings**.
- [ ] Serve the site over HTTPS and set `NODE_ENV=production` and/or
      `COOKIE_SECURE=1`.
- [ ] Set `TRUST_PROXY=1` behind exactly one trusted reverse proxy, and leave
      it unset if Node is directly exposed.
- [ ] Keep `/etc/abaya-store.env`, the database, and uploads private
      (`chmod 640` for the env file, service-owned state directory).
- [ ] Do not commit `.env`, `data/shop.db`, or uploaded images to git.
- [ ] Do not expose ports 3000 or the project directory publicly; only expose
      80/443 at the reverse proxy.
- [ ] Disable or remove the seeded demo products/offer content before launch.
- [ ] Keep backups tested and stored off-server.

---

## 10. Post-deployment verification

- [ ] `curl https://your-shop.example/api/health` returns OK.
- [ ] Storefront loads in English and Arabic, including RTL layout.
- [ ] Product catalogue, filters, product details, and favorites work.
- [ ] Customer registration/login and admin login work over HTTPS.
- [ ] Admin settings save and the contact page shows the configured WhatsApp
      number and email.
- [ ] Admin image upload works and the image loads from `/images/uploads/...`.
- [ ] Admin can create/edit a product and update the homepage offer.
- [ ] Test order creates, decrements stock, opens WhatsApp with the correct
      message, and can be marked sent then confirmed in admin.
- [ ] Cancelling the test order restores stock.
- [ ] Uploaded images survive a server restart; database changes persist.
- [ ] Backups exist and restore has been tested.
- [ ] Configured OAuth buttons (if enabled) redirect back to the correct HTTPS
      callback URL.

---

## 11. Troubleshooting

| Symptom | Check |
|---|---|
| Service exits immediately | `journalctl -u abaya-store -n 100 --no-pager`; check `DB_PATH` / `UPLOAD_DIR` permissions and that Node is installed at the `ExecStart` path. |
| `EADDRINUSE` | Another process uses `PORT`; change `PORT` or stop the duplicate process. |
| 502 from Nginx/Caddy | Confirm `curl http://127.0.0.1:3000/api/health` works and the proxy points at the right `HOST`/`PORT`. |
| Login/register gets 429 too easily | Confirm `TRUST_PROXY=1` is set behind the proxy and the proxy sends `X-Forwarded-For`. |
| OAuth redirects to `http://` or wrong host | Set `OAUTH_BASE_URL` to the public HTTPS origin, set `TRUST_PROXY=1`, and confirm the proxy sends `X-Forwarded-Proto` and `Host`. |
| Uploaded image 404s | Check `UPLOAD_DIR` is writable and persistent, and that the proxy forwards `/images/uploads/...` to Node. |
| Secure cookies not set | Set `NODE_ENV=production` or `COOKIE_SECURE=1` and serve over HTTPS. |
| Database is locked | Ensure only one Node process uses the SQLite file; do not run multiple instances or cluster workers. |
| Data lost after redeploy | `DB_PATH` or `UPLOAD_DIR` pointed at an ephemeral filesystem; move both to a persistent volume. |
