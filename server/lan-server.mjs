import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

// Minimal RFC 6455 WebSocket framing (zero external dependencies)
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81; header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81; header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function attachWebSocket(socket, onMessage, onClose) {
  let buf = Buffer.alloc(0);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    try { socket.destroy(); } catch {}
    onClose();
  };
  socket.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const b0 = buf[0], b1 = buf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (len > 1024 * 256) { close(); return; }
      const maskLen = masked ? 4 : 0;
      if (buf.length < offset + maskLen + len) return;
      const mask = masked ? buf.subarray(offset, offset + 4) : null;
      const data = Buffer.from(buf.subarray(offset + maskLen, offset + maskLen + len));
      buf = buf.subarray(offset + maskLen + len);
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      if (opcode === 0x8) { close(); return; }
      if (opcode === 0x9) { // Pong
        try { socket.write(Buffer.from([0x8a, 0])); } catch {}
        continue;
      }
      if (opcode === 0x1) {
        try { onMessage(JSON.parse(data.toString('utf8'))); } catch {}
      }
    }
  });
  socket.on('error', close);
  socket.on('close', close);
  return {
    send(obj) {
      if (closed || socket.destroyed) return;
      try { socket.write(encodeFrame(JSON.stringify(obj))); } catch { close(); }
    },
    close
  };
}

function getLanUrls(port) {
  const urls = [`http://localhost:${port}`];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

export function createLanServer({port = PORT, host = HOST} = {}) {
  const clients = new Map(); // id -> {id, uuid, ws, profile, state}
  const profilesByUuid = new Map(); // uuid -> last known profile (persists across renames & reconnects)
  let nextId = 1;
  // Shared normalized ball state (nx, ny in [0, 1] so different screen sizes stay aligned!)
  const ball = {nx: 0.56, ny: 0.55, nvx: 0, nvy: 0, spin: 0, seq: 0, hitterId: null};

  function broadcast(msg, exceptId = null) {
    for (const [cid, c] of clients) {
      if (cid !== exceptId) c.ws.send(msg);
    }
  }

  const server = http.createServer(async (req, res) => {
    const rawPath = (req.url || '/').split('?')[0];
    if (rawPath === '/api/info') {
      res.writeHead(200, {'Content-Type': 'application/json; charset=utf-8'});
      res.end(JSON.stringify({urls: getLanUrls(server.address().port), players: clients.size}));
      return;
    }
    const rel = rawPath === '/' ? 'src/lan/index.html' : rawPath.replace(/^\/+/, '');
    const full = path.resolve(ROOT, rel);
    if (!full.startsWith(ROOT)) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    try {
      const data = await fs.readFile(full);
      res.writeHead(200, {'Content-Type': MIME[path.extname(full)] || 'application/octet-stream'});
      res.end(data);
    } catch {
      res.writeHead(404); res.end('Not found');
    }
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) { socket.destroy(); return; }
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const id = 'p' + nextId++;
    const client = {id, uuid: null, ws: null, profile: null, state: null};
    client.ws = attachWebSocket(socket, msg => {
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'join' || msg.type === 'profile') {
        const rawUuid = typeof msg.profile?.uuid === 'string' && msg.profile.uuid.trim()
          ? msg.profile.uuid.trim().slice(0, 64)
          : (client.uuid || crypto.randomUUID());
        client.uuid = rawUuid;
        const prev = profilesByUuid.get(rawUuid);
        client.profile = {
          uuid: rawUuid,
          username: String(msg.profile?.username || prev?.username || '玩家').slice(0, 16),
          petName: String(msg.profile?.petName || prev?.petName || '小可爱').slice(0, 16),
          animalId: String(msg.profile?.animalId || prev?.animalId || 'ginger'),
          personality: msg.profile?.personality ?? prev?.personality ?? null,
          outfit: msg.profile?.outfit ?? prev?.outfit ?? null
        };
        profilesByUuid.set(rawUuid, client.profile);
        if (msg.state) client.state = msg.state;
        broadcast({type: 'peer_profile', id, uuid: rawUuid, profile: client.profile, state: client.state}, id);
      } else if (msg.type === 'state') {
        client.state = msg.state;
        broadcast({type: 'peer_state', id, uuid: client.uuid, state: msg.state}, id);
      } else if (msg.type === 'ball') {
        Object.assign(ball, {
          nx: Number(msg.nx) || 0.5,
          ny: Number(msg.ny) || 0.5,
          nvx: Number(msg.nvx) || 0,
          nvy: Number(msg.nvy) || 0,
          spin: Number(msg.spin) || 0,
          seq: ball.seq + 1,
          hitterId: id,
          hitterUuid: client.uuid,
          fast: Boolean(msg.fast)
        });
        broadcast({type: 'ball', ball}, id);
      }
    }, () => {
      clients.delete(id);
      broadcast({type: 'peer_leave', id, uuid: client.uuid});
    });

    clients.set(id, client);
    const peers = [];
    for (const [pid, p] of clients) {
      if (pid !== id && p.profile) peers.push({id: pid, uuid: p.uuid, profile: p.profile, state: p.state});
    }
    client.ws.send({type: 'welcome', id, peers, ball, urls: getLanUrls(server.address().port)});
  });

  return {
    server,
    clients,
    start() {
      return new Promise(resolve => {
        server.listen(port, host, () => {
          const actualPort = server.address().port;
          resolve({port: actualPort, urls: getLanUrls(actualPort)});
        });
      });
    },
    stop() {
      for (const c of clients.values()) c.ws.close();
      clients.clear();
      return new Promise(resolve => server.close(() => resolve()));
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const lan = createLanServer();
  const {urls} = await lan.start();
  console.log('\n🐾 TerryPet 局域网游乐场已启动！同一局域网设备打开以下地址即可一起玩：');
  for (const u of urls) console.log('   → ' + u);
  console.log('');
}
