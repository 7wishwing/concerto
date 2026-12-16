const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const express = require('express');
const QRCode = require('qrcode');
const { Server } = require('socket.io');

const HOST = '0.0.0.0';
const PORT = 3000;
const HTTPS_PORT = 3443;
const publicDir = path.join(__dirname, 'public');

const app = express();
const server = http.createServer(app);
const io = new Server();
let httpsReady = false;

// code -> { hostId, controllerId }
const rooms = new Map();

app.use(express.static(publicDir));

app.get('/controller', (_req, res) => {
  res.sendFile(path.join(publicDir, 'controller.html'));
});

app.get('/api/info', (_req, res) => {
  res.json({
    port: PORT,
    httpsPort: httpsReady ? HTTPS_PORT : null,
    addresses: listLanIPv4(),
    publicBase: readPublicBase(),
    instrument: instrumentCode(),
  });
});

app.get('/api/instrument', (_req, res) => {
  res.json({ code: instrumentCode() });
});

app.get('/api/qr', async (req, res) => {
  const base = readPublicBase();
  if (!base) {
    res.status(404).end();
    return;
  }
  const code = String(req.query.code || '');
  const target = /^\d{4}$/.test(code)
    ? `${base}/controller?code=${code}`
    : `${base}/controller`;
  const png = await QRCode.toBuffer(target, {
    width: 280,
    margin: 1,
  });
  res.type('png').send(png);
});

io.on('connection', (socket) => {
  socket.on('create-room', (payload) => {
    const requested = String(payload && payload.code ? payload.code : '').trim();
    const code = /^\d{4}$/.test(requested) ? requested : instrumentCode();
    const existing = rooms.get(code);
    if (existing) {
      const previous = existing.hostId && io.sockets.sockets.get(existing.hostId);
      if (previous && previous.connected && previous.id !== socket.id) {
        socket.emit('room-busy');
        return;
      }
      if (existing.closing) {
        clearTimeout(existing.closing);
        existing.closing = null;
      }
      existing.hostId = socket.id;
      existing.hold = existing.hold || code === instrumentCode();
      socket.join(code);
      socket.data.role = 'host';
      socket.data.code = code;
      socket.emit('room-created', { code });
      const controller = existing.controllerId && io.sockets.sockets.get(existing.controllerId);
      if (controller && controller.connected) socket.emit('controller-joined');
      else existing.controllerId = null;
      console.log(`[room] ${code} host returned`);
      return;
    }

    rooms.set(code, {
      hostId: socket.id,
      controllerId: null,
      closing: null,
      controllerLeft: null,
      hold: code === instrumentCode(),
    });
    socket.join(code);
    socket.data.role = 'host';
    socket.data.code = code;
    socket.emit('room-created', { code });
    console.log(`[room] ${code} opened`);
  });

  socket.on('join-room', (payload) => {
    const code = String(payload && payload.code ? payload.code : '').trim();
    let room = rooms.get(code);
    if (!room && code === instrumentCode()) {
      room = {
        hostId: null,
        controllerId: null,
        closing: null,
        controllerLeft: null,
        hold: true,
      };
      rooms.set(code, room);
    }

    if (!/^\d{4}$/.test(code) || !room) {
      socket.emit('join-result', {
        ok: false,
        waiting: true,
        message: '작품 화면을 기다리는 중',
      });
      return;
    }

    if (room.controllerId && room.controllerId !== socket.id) {
      const current = io.sockets.sockets.get(room.controllerId);
      if (current && current.connected) {
        socket.emit('join-result', {
          ok: false,
          message: '이 방에는 이미 컨트롤러가 연결되어 있습니다.',
        });
        return;
      }
    }

    if (socket.data.code && socket.data.code !== code) {
      socket.leave(socket.data.code);
    }

    if (room.controllerLeft) {
      clearTimeout(room.controllerLeft);
      room.controllerLeft = null;
    }
    room.controllerId = socket.id;
    socket.join(code);
    socket.data.role = 'controller';
    socket.data.code = code;
    socket.emit('join-result', { ok: true, code });
    sendHost(room, 'controller-joined');
    console.log(`[room] ${code} controller joined`);
  });

  socket.on('input', (payload) => {
    if (socket.data.role !== 'controller') return;

    const room = rooms.get(socket.data.code);
    if (!room || room.controllerId !== socket.id) return;
    if (!payload || payload.name !== 'A') return;

    sendHost(room, 'input', { name: 'A' });
    console.log(`[room] ${socket.data.code} input A`);
  });

  socket.on('orientation', (payload) => {
    if (socket.data.role !== 'controller') return;

    const room = rooms.get(socket.data.code);
    if (!room || room.controllerId !== socket.id) return;

    const x = clampUnit(payload && payload.x);
    const y = clampUnit(payload && payload.y);
    if (x === null || y === null) return;

    sendHost(room, 'orientation', { x, y });
  });

  socket.on('touch', (payload) => {
    if (socket.data.role !== 'controller') return;

    const room = rooms.get(socket.data.code);
    if (!room || room.controllerId !== socket.id) return;

    const x = clamp01(payload && payload.x);
    const y = clamp01(payload && payload.y);
    if (x === null || y === null) return;

    const touch = {
      x,
      y,
      active: payload.active ? 1 : 0,
    };
    ['2', '3', '4'].forEach((suffix) => {
      const px = clamp01(payload && payload[`x${suffix}`]);
      const py = clamp01(payload && payload[`y${suffix}`]);
      if (px === null || py === null) return;
      touch[`x${suffix}`] = px;
      touch[`y${suffix}`] = py;
      touch[`active${suffix}`] = payload[`active${suffix}`] ? 1 : 0;
    });
    sendHost(room, 'touch', touch);
  });

  socket.on('disconnect', () => {
    const { role, code } = socket.data;
    const room = rooms.get(code);
    if (!room) return;

    if (role === 'host' && room.hostId === socket.id) {
      room.hostId = null;
      if (room.hold) {
        console.log(`[room] ${code} host paused`);
        return;
      }
      room.closing = setTimeout(() => {
        const current = rooms.get(code);
        if (!current || current.hostId) return;
        io.to(code).emit('room-closed');
        rooms.delete(code);
        console.log(`[room] ${code} closed`);
      }, 20000);
      console.log(`[room] ${code} host paused`);
      return;
    }

    if (role === 'controller' && room.controllerId === socket.id) {
      room.controllerId = null;
      room.controllerLeft = setTimeout(() => {
        const current = rooms.get(code);
        if (!current || current.controllerId) return;
        sendHost(current, 'controller-left');
        console.log(`[room] ${code} controller left`);
      }, 60000);
    }
  });
});

function sendHost(room, event, data) {
  if (!room || !room.hostId) return;
  if (data === undefined) io.to(room.hostId).emit(event);
  else io.to(room.hostId).emit(event, data);
}

start();

async function start() {
  const addresses = listLanIPv4();
  io.attach(server);

  try {
    const certificate = await loadCertificate(addresses);
    const httpsServer = https.createServer(certificate, app);
    io.attach(httpsServer);
    await listen(httpsServer, HTTPS_PORT);
    httpsReady = true;
  } catch (error) {
    console.log(`HTTPS를 열지 못했습니다. 기울기 센서는 https 주소가 필요합니다. ${error.message}`);
  }

  await listen(server, PORT);
  console.log(`CONCERTO listening on http://${HOST}:${PORT}`);
  console.log(`Game screen  →  http://localhost:${PORT}`);
  if (addresses.length === 0) {
    console.log('LAN address not found yet. Connect this PC to Wi-Fi, then restart.');
    return;
  }
  for (const address of addresses) {
    console.log(`Controller   →  http://${address}:${PORT}/controller`);
    if (httpsReady) {
      console.log(`Tilt sensor  →  https://${address}:${HTTPS_PORT}/controller`);
    }
  }
}

function clampUnit(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(-1, Math.min(1, number));
}

function clamp01(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, Math.min(1, number));
}

function listen(webServer, port) {
  return new Promise((resolve, reject) => {
    webServer.once('error', reject);
    webServer.listen(port, HOST, () => {
      webServer.off('error', reject);
      resolve();
    });
  });
}

async function loadCertificate(addresses) {
  const dir = path.join(__dirname, 'certs');
  const keyPath = path.join(dir, 'key.pem');
  const certPath = path.join(dir, 'cert.pem');
  const hostsPath = path.join(dir, 'hosts.txt');
  const hosts = ['localhost', '127.0.0.1', ...addresses].join(',');

  if (fs.existsSync(keyPath) && fs.existsSync(certPath) && fs.existsSync(hostsPath)) {
    if (fs.readFileSync(hostsPath, 'utf8') === hosts) {
      return {
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath),
      };
    }
  }

  const selfsigned = require('selfsigned');
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'CONCERTO' }], {
    algorithm: 'sha256',
    keySize: 2048,
    days: 825,
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' },
          { type: 7, ip: '127.0.0.1' },
          ...addresses.map((ip) => ({ type: 7, ip })),
        ],
      },
    ],
  });

  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(keyPath, pems.private);
  fs.writeFileSync(certPath, pems.cert);
  fs.writeFileSync(hostsPath, hosts);
  return { key: pems.private, cert: pems.cert };
}

function instrumentCode() {
  const file = path.join(__dirname, '.instrument');
  try {
    const saved = fs.readFileSync(file, 'utf8').trim();
    if (/^\d{4}$/.test(saved)) return saved;
  } catch (error) {
    // 처음 켜면 아래에서 하나 만든다.
  }
  const code = createRoomCode();
  fs.writeFileSync(file, code);
  return code;
}

function createRoomCode() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function readPublicBase() {
  const fromEnv = process.env.PUBLIC_BASE_URL;
  if (fromEnv) return fromEnv.trim().replace(/\/$/, '');
  try {
    return fs.readFileSync(path.join(__dirname, '.tunnel-url'), 'utf8').trim().replace(/\/$/, '');
  } catch (error) {
    return '';
  }
}

function listLanIPv4() {
  const addresses = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      const isIPv4 = entry.family === 'IPv4' || entry.family === 4;
      if (isIPv4 && !entry.internal) addresses.push(entry.address);
    }
  }
  return addresses;
}
