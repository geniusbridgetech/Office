# Putting GBT Office online

This puts the **API** (Node/Fastify + live chat) and the **web app** (React build) on one Linux server:

| Address | What runs there |
|---|---|
| `https://office.geniusbridgetech.com` | Web app (files from `Web/dist`, served by Nginx) |
| `https://api.geniusbridgetech.com` | API + live chat (PM2 keeps `Api/index.js` running on port 2100; Nginx forwards to it) |

Use different names if you prefer — just change them everywhere below, in `deploy/nginx-gbt-office.conf` and in `Web/.env.production`.

> **Shared hosting (cPanel) is not enough.** Live chat needs a long-running Node process and WebSockets.
> Use a small VPS: Ubuntu 22.04/24.04, 2 GB RAM (e.g. DigitalOcean, Hostinger VPS, AWS Lightsail).

---

## 1. Point the domains at the server

In your domain's DNS settings add two **A records** pointing to the server's IP address:

- `office` → `YOUR.SERVER.IP`
- `api` → `YOUR.SERVER.IP`

## 2. Install the software (once, on the server)

```bash
sudo apt update && sudo apt -y upgrade
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt -y install nodejs nginx mariadb-server certbot python3-certbot-nginx git
sudo npm install -g pm2
sudo mysql_secure_installation
```

## 3. Move the database

On your **Mac** (XAMPP MariaDB on port 3307), export the real database:

```bash
/Applications/XAMPP/xamppfiles/bin/mysqldump -h 127.0.0.1 -P 3307 -u root -p --routines gbt > gbt.sql
```

Copy it to the server (`scp gbt.sql user@YOUR.SERVER.IP:~`), then on the **server**:

```bash
sudo mysql -e "CREATE DATABASE gbt CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sudo mysql -e "CREATE USER 'gbt'@'localhost' IDENTIFIED BY 'A-STRONG-PASSWORD';"
sudo mysql -e "GRANT ALL PRIVILEGES ON gbt.* TO 'gbt'@'localhost'; FLUSH PRIVILEGES;"
sudo mysql gbt < ~/gbt.sql
# Remove old plain-text passwords (logins keep working)
sudo mysql gbt < /var/www/gbt-office/Api/Database/migrations/001_remove_plaintext_passwords.sql   # after step 4
```

## 4. Put the API on the server

Easiest is a **private** GitHub repository (`git push` from your Mac, `git clone` on the server).
Without GitHub, copy the folder with `rsync` and skip `node_modules`, `dist`, `.env`:

```bash
# from the Mac, in /Applications/GBT/Office
rsync -av --exclude node_modules --exclude dist --exclude dist-electron --exclude .env \
  ./ user@YOUR.SERVER.IP:/var/www/gbt-office/
```

Also copy files people already sent in chat (they are not in git):

```bash
rsync -av Api/public/chat_uploads/ user@YOUR.SERVER.IP:/var/www/gbt-office/Api/public/chat_uploads/
```

On the **server**:

```bash
cd /var/www/gbt-office/Api
npm ci --omit=dev
cp .env.example .env
nano .env
```

Fill in `.env` on the server:

```
JWT_KEY=<run: openssl rand -hex 32>      # new value — never reuse the Mac one
PORT=2100
HOST=127.0.0.1
TRUST_PROXY=true
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=gbt
DB_PASS=A-STRONG-PASSWORD
DB_DATABASE=gbt
SMS_AUTHKEY=...                          # same values as on the Mac
CALLMEBOT_API_KEY=...
WHATSAPP_API_KEY=...
SEED_DEMO_DATA=false
```

`Database/constant.json` is still required (the `DB_*` values above override it). Copy `Database/constant.example.json` to `Database/constant.json`.
If you use push notifications, also copy `Api/Notification/Notification.json` (Firebase key) to the server — it is not in git.

Start it and make it survive reboots:

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup        # run the command it prints
pm2 logs gbt-api   # should show "Connected to db..."
```

Changing `JWT_KEY` logs everyone out once — that is expected.

## 5. Build the web app (on your Mac)

```bash
cd /Applications/GBT/Office/Web
cp .env.production.example .env.production     # contains VITE_API_BASE_URL=https://api.geniusbridgetech.com
npm run build
rsync -av --delete dist/ user@YOUR.SERVER.IP:/var/www/gbt-office/web/
```

## 6. Nginx + HTTPS (on the server)

```bash
sudo cp /var/www/gbt-office/deploy/nginx-gbt-office.conf /etc/nginx/sites-available/gbt-office
sudo ln -s /etc/nginx/sites-available/gbt-office /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d office.geniusbridgetech.com -d api.geniusbridgetech.com
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

Port 2100 and the database stay closed to the internet; only Nginx (80/443) is open.

## 7. Check it works

- `https://api.geniusbridgetech.com/` shows `{"status":"OK","message":"API is healthy"}`
- `https://office.geniusbridgetech.com` → sign in → Dashboard, Pipeline, Users load
- GBTConnect: open the same chat on two devices — messages, typing and read ticks appear live
- Send a photo in chat — it shows for the other person

## Updating later

```bash
# API (server)
cd /var/www/gbt-office && git pull        # or rsync again from the Mac
cd Api && npm ci --omit=dev && pm2 restart gbt-api

# Web app (Mac)
cd /Applications/GBT/Office/Web && npm run build
rsync -av --delete dist/ user@YOUR.SERVER.IP:/var/www/gbt-office/web/
```

## Desktop and mobile apps

They use the same `Web/.env.production`, so build them **after** creating it:

```bash
npm run electron:build     # macOS / Windows / Linux installers in dist-electron/
npm run cap:sync           # then open Android Studio / Xcode with cap:open:android / cap:open:ios
```

## Backups (do this from day one)

Run nightly on the server (`crontab -e`):

```
0 2 * * * mysqldump gbt | gzip > /var/backups/gbt-$(date +\%F).sql.gz
30 2 * * * tar czf /var/backups/chat-uploads-$(date +\%F).tgz -C /var/www/gbt-office/Api/public chat_uploads
0 3 * * * find /var/backups -name 'gbt-*' -mtime +14 -delete
```

Copy backups off the server regularly (e.g. to Google Drive or another machine).

## Testing without touching live data

Run the automated tests against a copy, never the live database:

```bash
cd Api
npm run test:setup-db                       # copies gbt → gbt_test with test accounts
DB_DATABASE=gbt_test PORT=2101 node index.js
npm run test:pipeline && npm run test:chat  # in another terminal
npm run test:security
```
