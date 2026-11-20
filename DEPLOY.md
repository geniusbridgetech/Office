# Updating the live server — office.geniusbridgetech.com

Your server (`144.31.146.244`, Nginx + HTTPS) already runs an **older** version:

| Address | What runs there |
|---|---|
| `https://office.geniusbridgetech.com` | Web app (React build, served by Nginx) |
| `https://office.geniusbridgetech.com:2100` | API + live chat (Node) |

We keep **the same addresses**, so desktop and mobile apps that are already installed keep working.
After the update, Nginx handles HTTPS on port 2100 and passes requests to Node on `127.0.0.1:2101`.

> **Do this soon.** The old API on the server still has the security holes fixed in this version
> (for example, password-reset codes visible to anyone).

> **The server's database is the real one.** Do **not** import your Mac's database over it.
> The new code adds its new tables and columns by itself the first time it starts.

All commands below run **on the server** (`ssh user@144.31.146.244`) unless they say "Mac".

---

## 1. Look at what is running now

```bash
sudo ss -ltnp | grep -E ':(80|443|2100) '   # which program uses each port (nginx or node?)
pm2 ls 2>/dev/null                          # is the old API run by PM2?
ls /var/www /home/*/                        # where is the current code?
sudo certbot certificates                   # certificate paths for office.geniusbridgetech.com
mysql -e "SHOW DATABASES;"                  # name of the live database (gbt?)
node -v                                     # must be v20 or newer for this version
```

If `node -v` is older than v20: `curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt -y install nodejs && sudo npm i -g pm2`

Note the folder of the current app, the database name, and the certificate paths.

## 2. Back up everything first

```bash
sudo mkdir -p /var/backups/gbt && cd /var/backups/gbt
sudo mysqldump --routines gbt | gzip | sudo tee before-update-$(date +%F).sql.gz > /dev/null
sudo tar czf before-update-code-$(date +%F).tgz /path/to/current/app        # folder from step 1
sudo cp -r /etc/nginx /var/backups/gbt/nginx-before-update
```

## 3. Upload the new code

From the **Mac**, in `/Applications/GBT/Office` (or `git push` to a private GitHub repo and `git clone` on the server):

```bash
rsync -av --exclude node_modules --exclude dist --exclude dist-electron --exclude .env \
  --exclude Database/constant.json --exclude Notification/Notification.json --exclude public/chat_uploads \
  ./ user@144.31.146.244:/var/www/gbt-office/
```

If the old app lived somewhere else, also copy its chat files and Firebase key across on the server:

```bash
cp -rn /path/to/current/app/Api/public/chat_uploads/. /var/www/gbt-office/Api/public/chat_uploads/
cp /path/to/current/app/Api/Notification/Notification.json /var/www/gbt-office/Api/Notification/ 2>/dev/null
cp /path/to/current/app/Api/Database/constant.json /var/www/gbt-office/Api/Database/
```

## 4. Configure the API

```bash
cd /var/www/gbt-office/Api
npm ci --omit=dev
cp .env.example .env
nano .env
```

```
JWT_KEY=<keep the value from the old server's .env so nobody is logged out, or make a new one: openssl rand -hex 32>
PORT=2101
HOST=127.0.0.1
TRUST_PROXY=true
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=<live database user>
DB_PASS=<live database password>
DB_DATABASE=gbt
SMS_AUTHKEY=...
CALLMEBOT_API_KEY=...
WHATSAPP_API_KEY=...
SEED_DEMO_DATA=false
```

(Old login tokens never expire and are rejected by the new version, so everyone signs in once anyway.)

## 5. Build the web app (Mac)

```bash
cd /Applications/GBT/Office/Web
cp .env.production.example .env.production      # VITE_API_BASE_URL=https://office.geniusbridgetech.com:2100
npm run build
rsync -av --delete dist/ user@144.31.146.244:/var/www/gbt-office/web/
```

## 6. Switch over (about a minute of downtime)

```bash
# stop the old API (use whichever matches step 1)
pm2 stop all            # if it ran under PM2
# sudo systemctl stop <service>   or   sudo kill <pid from ss>

# start the new API
cd /var/www/gbt-office/Api
pm2 start ecosystem.config.cjs
pm2 save && pm2 startup        # run the command pm2 startup prints
pm2 logs gbt-api --lines 30    # should say "Connected to db..." and listen on 127.0.0.1:2101

# Nginx: web app + API on :2100
sudo cp /var/www/gbt-office/deploy/nginx-gbt-office.conf /etc/nginx/sites-available/gbt-office
# edit certificate paths / root folder if step 1 showed different ones, and disable the old site file
sudo ln -sf /etc/nginx/sites-available/gbt-office /etc/nginx/sites-enabled/gbt-office
sudo nginx -t && sudo systemctl reload nginx

# Remove plain-text passwords still stored in the live database (logins keep working)
mysql gbt < /var/www/gbt-office/Api/Database/migrations/001_remove_plaintext_passwords.sql
```

Firewall: ports 80, 443 and 2100 open; 2101 and the database closed.

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80,443,2100/tcp && sudo ufw enable
```

## 7. Check it works

- `https://office.geniusbridgetech.com:2100/` → `{"status":"OK","message":"API is healthy"}`
- `https://office.geniusbridgetech.com` → sign in → Dashboard, Pipeline and Users load
- GBTConnect on two devices: messages, typing and blue read ticks appear live; a photo shows for the other person

**If something is wrong**, roll back: `pm2 stop gbt-api`, start the old API again,
restore `/var/backups/gbt/nginx-before-update` to `/etc/nginx`, and `sudo systemctl reload nginx`.

## Updating later

```bash
# API (server)
cd /var/www/gbt-office && git pull        # or rsync again from the Mac
cd Api && npm ci --omit=dev && pm2 restart gbt-api

# Web app (Mac)
cd /Applications/GBT/Office/Web && npm run build
rsync -av --delete dist/ user@144.31.146.244:/var/www/gbt-office/web/
```

## Desktop and mobile apps

They use the same `Web/.env.production`, so build them **after** creating it:

```bash
npm run electron:build     # installers in dist-electron/
npm run cap:sync           # then cap:open:android / cap:open:ios
```

## Backups (daily)

`sudo crontab -e`:

```
0 2 * * * mysqldump gbt | gzip > /var/backups/gbt/gbt-$(date +\%F).sql.gz
30 2 * * * tar czf /var/backups/gbt/chat-uploads-$(date +\%F).tgz -C /var/www/gbt-office/Api/public chat_uploads
0 3 * * * find /var/backups/gbt -name 'gbt-*' -mtime +14 -delete
```

Copy backups off the server regularly.

## Testing without touching live data

```bash
cd Api
npm run test:setup-db                       # copies gbt → gbt_test with test accounts
DB_DATABASE=gbt_test PORT=2102 node index.js
API_URL=http://127.0.0.1:2102 npm run test:pipeline
API_URL=http://127.0.0.1:2102 npm run test:chat
npm run test:security
```

## Apply Assistant: paid AI option (optional)

- After pulling, run `npm install` in `Api/` (adds `@anthropic-ai/sdk`).
- Either add `ANTHROPIC_API_KEY=sk-ant-...` to `Api/.env` and restart PM2, or let the Admin paste the key in
  GBT Office → Applications → AI (Paid). Without a key, everyone stays on the Free plan.
- Do NOT set `APPLY_AUTO_SUBMIT_TEST_HOSTS` in production (it is only for local tests).

## GBTConnect calls and meetings (TURN server — recommended)

Calls and meetings connect browsers directly. On most office and home networks that works with the
free Google STUN server that is already set. People on strict networks (some mobile data, corporate
firewalls) need a TURN relay. Install the free `coturn` on the same server:

```bash
sudo apt install coturn
sudo nano /etc/turnserver.conf   # set: listening-port=3478, fingerprint, lt-cred-mech,
                                 #      user=gbt:CHOOSE_A_PASSWORD, realm=office.geniusbridgetech.com,
                                 #      external-ip=YOUR_SERVER_PUBLIC_IP
sudo systemctl enable --now coturn
sudo ufw allow 3478/tcp && sudo ufw allow 3478/udp && sudo ufw allow 49152:65535/udp
```

Then add to `Api/.env` and restart PM2:

```
TURN_URL=turn:office.geniusbridgetech.com:3478?transport=udp,turn:office.geniusbridgetech.com:3478?transport=tcp
TURN_USERNAME=gbt
TURN_PASSWORD=CHOOSE_A_PASSWORD
```

Calls need HTTPS (already the case for office.geniusbridgetech.com). Up to about 8 people per call works well.

## GBT Mail: email to and from outside addresses (optional)

Mail between colleagues works as soon as the update is live. Every active user's address is
`<username>@geniusbridgetech.com`. To also send to and receive from outside addresses (clients, Gmail…):

1. Pick a mail provider for the domain that lets one account send as every address on it
   (Google Workspace, Zoho Mail, Microsoft 365, Amazon SES, Brevo…). Follow its steps to add the
   **MX, SPF, DKIM and DMARC** DNS records for `geniusbridgetech.com`. Without SPF/DKIM, outside mail lands in spam.
2. In that provider, create **one catch-all mailbox** that receives mail for any address on the domain.
3. Add these lines to `Api/.env` on the server (they stay on the server; they are never stored in the database or shown in the app):

```
MAIL_DOMAIN=geniusbridgetech.com
SMTP_HOST=smtp.your-provider.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=the-sending-account
SMTP_PASS=its-app-password
IMAP_HOST=imap.your-provider.com
IMAP_PORT=993
IMAP_USER=the-catch-all-mailbox
IMAP_PASS=its-app-password
```

4. Restart the API. GBT checks the catch-all mailbox every minute and puts each message in the right person's inbox.
   Mail → Settings shows whether outside sending and receiving are switched on.

### Hostinger (the domain's current mail host)

`geniusbridgetech.com` has its MX records on Hostinger (`mx1/mx2.hostinger.com`), so mail from Gmail goes to Hostinger,
not to the GBT server. GBT only sees it once it can log in to a Hostinger mailbox:

1. hPanel → **Emails** → create one mailbox, e.g. `inbox@geniusbridgetech.com`.
2. hPanel → Emails → **Catch-all** (or Forwarders → catch-all): send all unknown addresses to `inbox@geniusbridgetech.com`.
   If a separate Hostinger mailbox already exists for a person (e.g. `devang@`), mail for them stays in that mailbox and never
   reaches the catch-all. Delete it, or add a forwarder `devang@ → inbox@`.
3. In `Api/.env` on the server:

```
MAIL_DOMAIN=geniusbridgetech.com
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=inbox@geniusbridgetech.com
SMTP_PASS=the-mailbox-password
IMAP_HOST=imap.hostinger.com
IMAP_PORT=993
IMAP_USER=inbox@geniusbridgetech.com
IMAP_PASS=the-mailbox-password
```

4. Check it: `cd Api && node tests/mail-check.js` (all three lines must say OK), then `pm2 restart all`.
5. Send a test from Gmail to `devang@geniusbridgetech.com`; it shows in GBT Mail within a minute.

Don't open the catch-all mailbox in Hostinger webmail: GBT imports **unread** messages, so mail you read there first is skipped.

## Sign in with Google / Apple, and company workspaces

Anyone can now continue with Google or Apple. The first time, they choose:

- **Business**: a new workspace with the company name they type (for example "Shareeramtech"). They are its Admin,
  add their own staff from Users, and everything (users, chat, mail, docs, pipeline) is separate from GBT and from
  every other company. GBT Office is only the product name.
- **Personal**: a space just for them with Docs, Sheets and Mail (no chat or company pages).

Each workspace gets its own database named `<main database>_w<number>` (for example `gbt_office_w2`). The database
user in `Api/Database/constant.json` must be allowed to create those, for example in MariaDB:

```
GRANT ALL PRIVILEGES ON `gbt_office\_w%`.* TO 'your_db_user'@'localhost';
GRANT CREATE ON *.* TO 'your_db_user'@'localhost';
FLUSH PRIVILEGES;
```

Include the `gbt_office_w*` databases in the daily backup (`mysqldump --all-databases` already does).

Add to `Api/.env`, then restart the API:

```
GOOGLE_CLIENT_ID=324126498163-hop6fp0at7lficbvli1d1ebtkmik61th.apps.googleusercontent.com
APPLE_SERVICE_ID=com.geniusbridgetech.office.signin
APPLE_REDIRECT_URI=https://office.geniusbridgetech.com
```

- Google: Google Cloud console → APIs & Services → Credentials → OAuth client ID (Web application). Add
  `https://office.geniusbridgetech.com` (and `http://localhost:5173` for testing) to Authorized JavaScript origins.
- Apple: Apple Developer → Identifiers → Services ID with "Sign in with Apple", domain `office.geniusbridgetech.com`
  and return URL `https://office.geniusbridgetech.com`.

Until these are set, the buttons explain that sign-in with Google / Apple isn't set up yet; email + password keeps working.

## One-app addresses (mail., meet., docs., excel., attendance., chat.)

The same web build runs at every address. The first part of the address decides what it shows
(`Web/src/Components/Utils/appMode.js`); every address talks to the same Office API.

| Address | Shows |
|---|---|
| office.geniusbridgetech.com | everything |
| mail.geniusbridgetech.com | Mail |
| meet.geniusbridgetech.com | Meet (meeting invite links point here; outside guests join here) |
| docs.geniusbridgetech.com | Docs |
| excel.geniusbridgetech.com | Sheets |
| attendance.geniusbridgetech.com | Attendance |
| chat.geniusbridgetech.com | Chat |

Setup:
1. Create each subdomain with HTTPS (camera and microphone on Meet need HTTPS).
2. Upload the contents of `gbt-office-web-build.zip` to each subdomain's folder — the same files everywhere
   (or point all the subdomains at the office folder).
3. Google sign-in: in Google Cloud → Credentials → the OAuth client → Authorized JavaScript origins, add each
   address (`https://mail.geniusbridgetech.com`, …).
4. The API already accepts every `*.geniusbridgetech.com` address (`Api/Utils/Origins.js`); nothing to change.

People sign in once per address (browsers keep sign-ins separate for each address).
Build for the live server without editing the config file:
`VITE_API_BASE_URL=https://office.geniusbridgetech.com:2100 npx vite build`
