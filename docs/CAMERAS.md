# Office cameras (CCTV) in GBT Office

Admins see their office cameras live in **Admin → Cameras**. Each workspace adds its own cameras; no other
workspace and no other role (HR, Manager, staff) can see them. Camera passwords are stored encrypted on the server
and never sent to the app.

How the video travels:

```
CP Plus recorder (office) ──RTSP──▶ go2rtc (on the CRM server) ──WebRTC──▶ Admin's app
                                          ▲
                     the CRM API tells go2rtc which camera to open, and only for an Admin
```

You set this up once: **1** go2rtc on the CRM server, **2** let the server reach the office recorder,
**3** add the cameras in the app.

---

## 1. Install go2rtc on the CRM server

go2rtc is a free, open-source video relay (github.com/AlexxIT/go2rtc). On the Linux server:

```bash
sudo mkdir -p /opt/go2rtc && cd /opt/go2rtc
sudo curl -L -o go2rtc https://github.com/AlexxIT/go2rtc/releases/latest/download/go2rtc_linux_amd64
sudo chmod +x go2rtc
```

(Use `go2rtc_linux_arm64` on an ARM server.)

Create `/opt/go2rtc/go2rtc.yaml` (replace `SERVER_PUBLIC_IP`):

```yaml
api:
  listen: "127.0.0.1:1984"   # only the CRM API on this server can control it
rtsp:
  listen: ""                 # nobody can pull camera streams from outside
webrtc:
  listen: ":8555"
  candidates:
    - SERVER_PUBLIC_IP:8555
    - stun:8555
log:
  level: warn
```

Run it as a service, `/etc/systemd/system/go2rtc.service`:

```ini
[Unit]
Description=go2rtc video relay for GBT Office cameras
After=network-online.target

[Service]
ExecStart=/opt/go2rtc/go2rtc -config /opt/go2rtc/go2rtc.yaml
Restart=always
User=nobody

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now go2rtc
```

Open port **8555 (TCP and UDP)** in the server firewall / cloud security group. Do **not** open 1984.

If go2rtc runs somewhere else, set `GO2RTC_URL=http://host:1984` in `Api/.env` and restart the API.

## 2. Let the server reach the office recorder

The recorder is inside the office network, so the server cannot reach it on its own. The safe way is
**Tailscale** (free): no router ports are opened to the internet.

1. On an office computer that stays on, install Tailscale and sign in.
   Make it a *subnet router* for the office network (use your office range):
   ```bash
   sudo tailscale up --advertise-routes=192.168.1.0/24
   ```
   (On Windows/Mac: Tailscale settings → "Run as subnet router".) Then approve the route in the Tailscale admin page.
2. On the CRM server, install Tailscale, sign in to the same account and accept routes:
   ```bash
   sudo tailscale up --accept-routes
   ```
3. Check from the server: `nc -zv 192.168.1.108 554` (your recorder's IP) should say *succeeded*.

Not recommended: forwarding port 554 on the office router. If you must, allow only the CRM server's IP and use a
strong recorder password.

## 3. Add the cameras in the app

1. Sign in as Admin → **Cameras** → **Manage cameras** → **Add a CP Plus recorder**.
2. Type the recorder's IP (e.g. `192.168.1.108`), port `554`, user name and password, and the number of cameras (6).
3. Press **Test** next to a camera: a picture means everything works. Rename cameras with **Edit**.

The app builds the CP Plus address for you:
`rtsp://USER:PASSWORD@IP:554/cam/realmonitor?channel=N&subtype=1` (subtype 1 = light stream for the grid,
subtype 0 = full quality when a camera is opened full size).

Other brands: choose **Other camera (RTSP address)** and paste the camera's RTSP address.

## Other workspaces

Every workspace's Admin adds their own cameras the same way. Their recorder must also be reachable from the CRM
server (their own Tailscale subnet router shared with the server, or a port forward allowed only from the server).

## CP Plus settings to check

- **Video codec H.264** (not H.265) for both streams: recorder → Setting → Camera → Encode. Browsers cannot play
  H.265 live.
- RTSP port 554 is on: recorder → Setting → Network → Port.
- First check the address in VLC (Media → Open Network Stream) from a computer in the office.

## Troubleshooting

| What you see | Meaning |
|---|---|
| "The video server (go2rtc) is not running" | Step 1: start go2rtc (`systemctl status go2rtc`). |
| "No picture from this camera" | The server cannot reach the recorder (step 2), or the IP, password or channel is wrong. |
| Tile shows **PICTURE** instead of **LIVE** | Live video is blocked: open port 8555 TCP+UDP on the server and set `SERVER_PUBLIC_IP`. Pictures still update every 2 s. |
| Black tile that stays on "Connecting…" | Usually H.265: switch the camera to H.264. |
