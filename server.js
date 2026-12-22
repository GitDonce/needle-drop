// Serves the game and passes messages between two phones in a room.
// It never sees Spotify logins or tokens: each phone talks to Spotify directly.
import http from 'node:http';
import { networkInterfaces } from 'node:os';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const EMPTY_ROOM_MS = 30 * 60_000;

// This computer's address on the home Wi-Fi, so a phone can join a game running on it.
// Adapters made by virtual machines, containers and VPNs come last: phones cannot reach those.
const VIRTUAL = /virtual|vbox|vmware|vmnet|vethernet|wsl|docker|^br-|^veth|virbr|bridge|tailscale|wireguard|vpn|zerotier|^utun|^tun|^tap/i;
export function lanAddress(interfaces = networkInterfaces()) {
  const rank = ({ name, address }) => (VIRTUAL.test(name) ? 10 : 0)
    + (address.startsWith('192.168.') ? 0 : /^(10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(address) ? 1 : address.startsWith('169.254.') ? 20 : 2);
  return Object.entries(interfaces)
    .flatMap(([name, list]) => list.filter(n => n.family === 'IPv4' && !n.internal).map(n => ({ name, address: n.address })))
    .sort((a, b) => rank(a) - rank(b))[0]?.address ?? null;
}

export function createServer({ clientId = process.env.SPOTIFY_CLIENT_ID?.trim() ?? '', maxRooms = 500 } = {}) {
  const server = http.createServer(async (req, res) => {
    const send = (code, type, body) => res.writeHead(code, {
      'content-type': type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
    }).end(req.method === 'HEAD' ? undefined : body);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method not allowed');
    try {
      const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (name === '/config.json') {
        // Only a browser on this same computer is told the Wi-Fi address.
        const local = /^(127\.0\.0\.1|localhost)(:|$)/.test(req.headers.host ?? '') && lanAddress();
        return send(200, 'application/json', JSON.stringify({ clientId, joinOrigin: local ? `http://${local}:${server.address().port}` : null }));
      }
      const file = path.join(PUBLIC, name === '/' ? 'index.html' : name);
      if (!file.startsWith(PUBLIC + path.sep) || !TYPES[path.extname(file)]) return send(404, 'text/plain', 'Not found');
      send(200, TYPES[path.extname(file)], await readFile(file));
    } catch { send(404, 'text/plain', 'Not found'); }
  });

  const rooms = new Map();   // code -> { seats: [{key, ws}, {key, ws}], timer }
  // Other websites may not open connections from a visitor's browser.
  const ownPage = ({ origin, req }) => { try { return !origin || new URL(origin).host === req.headers.host; } catch { return false; } };
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024, verifyClient: ownPage });
  const tell = (ws, m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));

  wss.on('connection', ws => {
    let room = null, seat = -1, misses = 0;
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    const sit = (code, i) => {
      room = rooms.get(code); seat = i;
      clearTimeout(room.timer);
      const old = room.seats[i].ws;
      room.seats[i].ws = ws;
      if (old && old !== ws) old.close();
      const other = room.seats[1 - i]?.ws;
      tell(ws, { t: 'seated', room: code, seat: i, key: room.seats[i].key, peer: other?.readyState === 1 });
      tell(other, { t: 'peer', on: true });
    };
    const standUp = () => {
      if (!room || room.seats[seat]?.ws !== ws) return;
      room.seats[seat].ws = null;
      tell(room.seats[1 - seat]?.ws, { t: 'peer', on: false });
      if (!room.seats.some(s => s?.ws)) {
        const gone = room;
        room.timer = setTimeout(() => { for (const [c, r] of rooms) if (r === gone) rooms.delete(c); }, EMPTY_ROOM_MS);
        room.timer.unref();
      }
    };
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (m?.t === 'ping') return tell(ws, { t: 'pong' });
      if (room) {
        if (m?.t === 'msg') tell(room.seats[1 - seat]?.ws, { t: 'msg', d: m.d });
        if (m?.t === 'leave' && seat === 1 && room.seats[1]?.ws === ws) { standUp(); room.seats[1] = null; room = null; }
        if (m?.t === 'free' && seat === 0 && !room.seats[1]?.ws) room.seats[1] = null;
        return;
      }
      const key = () => randomBytes(12).toString('hex');
      if (m?.t === 'create') {
        if (rooms.size >= maxRooms) {
          const [idle, old] = [...rooms].find(([, r]) => !r.seats.some(s => s?.ws)) ?? [];   // the one abandoned longest ago
          if (!idle) return tell(ws, { t: 'error', why: 'full' });
          clearTimeout(old.timer); rooms.delete(idle);
        }
        let code; do code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
        rooms.set(code, { seats: [{ key: key(), ws: null }, null], timer: null });
        return sit(code, 0);
      }
      if (m?.t === 'join') {
        const code = String(m.room ?? '').toUpperCase(), found = rooms.get(code);
        if (found) {
          const back = found.seats.findIndex(s => s && m.key && s.key === m.key);
          if (back >= 0) return sit(code, back);
          if (!found.seats[1]) { found.seats[1] = { key: key(), ws: null }; return sit(code, 1); }
        }
        tell(ws, { t: 'error', why: found ? 'taken' : 'missing' });
        if (++misses >= 10) ws.close();   // slow down anyone guessing codes
      }
    });
    ws.on('close', standUp);
  });
  wss.on('error', () => {});   // the http server reports the same error
  const beat = setInterval(() => wss.clients.forEach(ws => {
    if (!ws.alive) return ws.terminate();
    ws.alive = false; ws.ping();
  }), 30_000);
  beat.unref();
  server.on('close', () => clearInterval(beat));
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.loadEnvFile(new URL('.env', import.meta.url)); } catch { /* no .env file: the variable may be set another way */ }
  const port = Number(process.env.PORT) || 3000;
  createServer().on('error', e => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is Needle Drop running in another window?` : e.message);
    process.exit(1);
  }).listen(port, () => {
    console.log(`Open on this computer:  http://127.0.0.1:${port}`);
    const lan = lanAddress();
    if (lan) console.log(`Friend's phone (same Wi-Fi):  http://${lan}:${port}`);
    if (!process.env.SPOTIFY_CLIENT_ID?.trim()) console.log('No SPOTIFY_CLIENT_ID in .env yet, so only the demo tunes work. See README.md.');
  });
}
