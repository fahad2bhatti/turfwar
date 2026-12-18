# TURF WAR: Coach 98

**Play:** https://turfwar-six.vercel.app · [Terms](https://fahad2bhatti.github.io/turfwar/terms.html) · [Privacy](https://fahad2bhatti.github.io/turfwar/privacy.html)

A 3D territory-capture game for phones and browsers. Drag to steer, leave your home turf, and loop back to capture everything you circled. Cut a rival's trail to knock them out. Most land after 3 minutes wins. *Qabza karo!*

## Features
- **Play online:** quick match against players worldwide; empty seats fill with bots.
- **Friends rooms:** create a room, share the code or WhatsApp invite link, no bots. REMATCH keeps everyone together.
- **Play vs bots:** works offline, five bot personalities.
- 4 maps, 12 hats to unlock with coins, power-ups, load-shedding blackouts, bonk physics debris.
- Guest login: just a nickname, no password. Progress stays on your phone.

## How it works
| Folder | What |
|---|---|
| `shared/` | The game simulation: pure TypeScript, deterministic 20 Hz ticks, used by both client and server |
| `server/` | Node + socket.io authoritative match server, SQLite leaderboard |
| `client/` | Vite + three.js renderer, HUD and menus; runs the simulation itself for solo play |
| `docs/` | Terms and privacy pages (GitHub Pages) |

Online characters are drawn between buffered server ticks, so movement stays smooth on jittery mobile networks.

## Run locally
Needs Node 22.12 or newer.

```bash
npm install
cp .env.example .env   # local URLs only
npm run dev            # server on :3001, client on :5173
```

Checks: `npm run typecheck && npm test && npm run build`

## Deploy
- Client: Vercel (`vercel.json`), with `VITE_SERVER_URL` set to the game server URL.
- Server: Render (`render.yaml`), with `ALLOWED_ORIGINS` set to the client URL.
