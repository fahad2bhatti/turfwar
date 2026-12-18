import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { ROOM_CODE_ALPHABET as AB, ROOM_CODE_LENGTH, type ClientToServerEvents, type Mode, type ServerToClientEvents } from '@turfwar/shared';
import { openDb } from './db.ts';
import { Room } from './room.ts';

const db = openDb(process.env.DB_PATH ?? 'turfwar.db');
const origins = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:5173').split(',');

const http = createServer((req, res) => {
  const o = req.headers.origin ?? '';
  if (origins.includes(o)) res.setHeader('Access-Control-Allow-Origin', o);
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  res.setHeader('Vary', 'Origin');
  const json = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.method === 'OPTIONS') return json(204, null);
  if (req.url === '/healthz') return json(200, { ok: true });
  if (req.url?.startsWith('/leaderboard') && req.method === 'GET') return json(200, db.top(10));
  if (req.url === '/scores' && req.method === 'POST') {
    let buf = '';
    req.on('data', (c) => { buf += c; if (buf.length > 2048) req.destroy(); });
    req.on('end', () => {
      try { const ok = db.add(JSON.parse(buf)); json(ok ? 201 : 400, { ok }); } catch { json(400, { ok: false }); }
    });
    return;
  }
  json(404, { ok: false });
});

const io = new Server<ClientToServerEvents, ServerToClientEvents>(http, { cors: { origin: origins } });
const rooms = new Map<string, Room>();
const where = new Map<string, Room>(); // socket id -> room
const mode = (m: unknown): Mode => (m === 'classic' ? 'classic' : 'express');
const pick = () => Array.from({ length: ROOM_CODE_LENGTH }, () => AB[Math.floor(Math.random() * AB.length)]).join('');
const newCode = () => { let c; do c = pick(); while (rooms.has(c)); return c; };

const validCode = (c: unknown): c is string => typeof c === 'string' && c.length === ROOM_CODE_LENGTH && [...c].every((ch) => AB.includes(ch));

function make(m: Mode, priv: boolean, code = newCode()): Room {
  const room: Room = new Room(code, m, priv,
    (to, name, data) => (to ? io.to(to) : io.to(code)).emit(name as 'tick:update', data as never),
    () => { rooms.delete(code); for (const [id, r] of where) if (r === room) where.delete(id); });
  rooms.set(code, room);
  return room;
}
function enter(id: string, room: Room, name: unknown, skin: unknown): boolean {
  if (!room.join(id, name, skin)) return false;
  where.set(id, room);
  io.sockets.sockets.get(id)?.join(room.code);
  return true;
}

io.on('connection', (s) => {
  s.on('room:quickjoin', (p) => {
    const m = mode(p?.mode);
    const room = [...rooms.values()].find((r) => r.open && !r.isPrivate && r.mode === m) ?? make(m, false);
    enter(s.id, room, p?.name, p?.skinId);
  });
  s.on('room:create', (p, ack) => {
    // rematch: friends ask for their old code again; the first one recreates it, the rest join it
    // shortcut: a stranger's new room could grab the freed code in between (1 in ~10^6), reserve codes if it matters
    const want = validCode(p?.roomCode) ? p.roomCode : undefined;
    const room = (want && rooms.get(want)) || make(mode(p?.mode), true, want && !rooms.has(want) ? want : undefined);
    if (!enter(s.id, room, p?.name, p?.skinId)) return ack?.({ ok: false, error: 'Room already started' });
    ack?.({ ok: true, roomCode: room.code });
  });
  s.on('room:join', (p, ack) => {
    const room = rooms.get(String(p?.roomCode ?? '').toUpperCase());
    if (!room) return ack?.({ ok: false, error: 'Room not found' });
    ack?.(enter(s.id, room, p.name, p.skinId) ? { ok: true } : { ok: false, error: 'Room full or already started' });
  });
  s.on('player:input', (p) => where.get(s.id)?.input(s.id, p?.angle));
  s.on('disconnect', () => { where.get(s.id)?.leave(s.id); where.delete(s.id); });
});

http.listen(Number(process.env.PORT ?? 3001), () => console.log('turfwar server up'));
