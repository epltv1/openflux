# OpenFlux

Self-hosted streaming server with a web dashboard. Node/TypeScript control plane on top of [MediaMTX](https://github.com/bluenviron/mediamtx).

## Install

```bash
curl -fsSL https://raw.githubusercontent.com/YOURNAME/openflux/main/install.sh | bash
```

Open `http://SERVER-IP:8080`. The admin password is in `~/openflux/.env`.

## Ports

| Port | Use |
|---|---|
| 8080 | Dashboard and API |
| 1935 | RTMP ingest |
| 8554 | RTSP |
| 8888 | HLS playback |
| 8889 / 8189 udp | WebRTC |
| 8890 udp | SRT |

Open 8080 and the ingest/playback ports you use in your firewall. Port 9997 (engine API) is never published.

## Develop

```bash
docker compose up -d mediamtx
cd backend && npm install
MEDIAMTX_API=http://localhost:9997 npx tsx watch src/index.ts
```
(for local dev, also add `ports: ["9997:9997"]` to the mediamtx service)

## Roadmap
Phase 2: DVR playback UI, VOD library. Phase 3: transcoding profiles, restream to YouTube/Twitch. Phase 4: roles, token-protected playback, webhooks, clustering.
