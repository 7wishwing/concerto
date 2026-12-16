const socket = io({
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 800,
  reconnectionDelayMax: 5000,
  timeout: 20000,
});
const audio = window.ConcertoAudio.create({ defer: true, level: 1.7 });
const soundMark = document.querySelector('.sound-mark');

audio.onNote((index, level) => {
  if (!soundMark || controls.hidden) return;
  soundMark.style.setProperty('--note', String(Math.min(0.72, 0.18 + level * 7)));
  soundMark.classList.remove('is-on');
  void soundMark.offsetWidth;
  soundMark.classList.add('is-on');
});

function wakeAudio() {
  audio.unlock();
}

const controls = document.getElementById('controls');
const linkStatus = document.getElementById('link-status');

let joined = false;
let instrument = '';
let joinTimer = 0;
let screenLock = null;

function rememberInstrument(code) {
  try {
    localStorage.setItem('concerto-instrument', code);
  } catch (error) {
    // 저장을 못해도 이번 연결은 그대로 둔다.
  }
}

async function resolveInstrument() {
  const preset = new URLSearchParams(location.search).get('code') || '';
  if (/^\d{4}$/.test(preset)) {
    instrument = preset;
    rememberInstrument(preset);
    return instrument;
  }
  try {
    const response = await fetch('/api/instrument', { cache: 'no-store' });
    const info = await response.json();
    if (info && /^\d{4}$/.test(info.code)) {
      instrument = info.code;
      rememberInstrument(info.code);
      return instrument;
    }
  } catch (error) {
    // 서버가 잠깐 숨으면 저장해 둔 코드를 쓴다.
  }
  try {
    const saved = localStorage.getItem('concerto-instrument') || '';
    if (/^\d{4}$/.test(saved)) instrument = saved;
  } catch (error) {
    // 저장소가 없어도 다시 물어본다.
  }
  return instrument;
}

function setLink(text, state) {
  if (!linkStatus) return;
  linkStatus.textContent = text;
  linkStatus.dataset.state = state;
}

function refreshLink() {
  if (!joined) {
    setLink(socket.connected ? '연결하는 중' : '다시 연결하는 중', 'waiting');
    return;
  }
  if (!window.isSecureContext) {
    setLink('기울이기는 https 로, 포트 3443 에서 열어야 켜집니다', 'waiting');
    return;
  }
  if (needsGyroPermission() && !sensorListening) {
    setLink('화면을 한 번 누르면 기울기가 켜집니다', 'waiting');
    return;
  }
  setLink('연결됨', 'connected');
}

function scheduleJoin(delay) {
  clearTimeout(joinTimer);
  joinTimer = window.setTimeout(sendJoin, delay);
}

async function sendJoin() {
  if (!/^\d{4}$/.test(instrument)) await resolveInstrument();
  if (!socket.connected) {
    refreshLink();
    return;
  }
  if (!/^\d{4}$/.test(instrument)) {
    setLink('작품 화면을 기다리는 중', 'waiting');
    scheduleJoin(1500);
    return;
  }
  if (!joined) setLink('연결하는 중', 'waiting');
  socket.emit('join-room', { code: instrument });
}

async function holdScreen() {
  if (!navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    screenLock = await navigator.wakeLock.request('screen');
  } catch (error) {
    screenLock = null;
  }
}

socket.on('connect', () => {
  refreshLink();
  sendJoin();
});

socket.on('disconnect', () => {
  setLink('다시 연결하는 중', 'waiting');
});

socket.on('join-result', (result) => {
  if (!result.ok) {
    joined = false;
    setLink(result.message || '다시 연결하는 중', 'waiting');
    scheduleJoin(1500);
    return;
  }
  clearTimeout(joinTimer);
  joined = true;
  controls.hidden = false;
  prepareGyro();
  refreshLink();
});

socket.on('room-closed', () => {
  joined = false;
  clearFingers();
  setLink('다시 연결하는 중', 'waiting');
  scheduleJoin(1500);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  holdScreen();
  if (socket.connected) sendJoin();
});

resolveInstrument().then(sendJoin);

let sensorListening = false;
let sensorBase = null;
let lastOrientation = null;
let pendingOrientation = null;
let orientationTimer = 0;

let sensorRequest = null;

function needsGyroPermission() {
  return typeof DeviceOrientationEvent !== 'undefined'
    && typeof DeviceOrientationEvent.requestPermission === 'function';
}

function prepareGyro() {
  if (sensorListening) return;
  if (!window.isSecureContext || typeof DeviceOrientationEvent === 'undefined') return;
  if (needsGyroPermission()) return;
  startOrientation();
}

function grantFromGesture() {
  if (sensorListening || sensorRequest || !needsGyroPermission()) return;
  let request;
  try {
    request = DeviceOrientationEvent.requestPermission();
  } catch (error) {
    return;
  }
  sensorRequest = Promise.resolve(request)
    .then((permission) => {
      sensorRequest = null;
      if (permission === 'granted') startOrientation();
    })
    .catch(() => {
      sensorRequest = null;
    });
}

prepareGyro();

function startOrientation() {
  if (sensorListening) return;
  sensorListening = true;
  window.addEventListener('deviceorientation', onOrientation);
}

function onOrientation(event) {
  if (event.beta == null || event.gamma == null) return;

  if (!sensorBase) sensorBase = { beta: event.beta, gamma: event.gamma };

  const limit = 40;
  const x = clamp(round3((event.gamma - sensorBase.gamma) / limit));
  const y = clamp(round3((event.beta - sensorBase.beta) / limit));
  pendingOrientation = { x, y };
  if (orientationTimer) return;

  orientationTimer = window.setTimeout(() => {
    orientationTimer = 0;
    const next = pendingOrientation;
    if (!next) return;
    audio.setGyro(next);
    if (!joined || !socket.connected) return;
    hapticFromGyro(next);
    if (lastOrientation && lastOrientation.x === next.x && lastOrientation.y === next.y) return;
    lastOrientation = next;
    socket.emit('orientation', next);
  }, 50);
}

function clamp(value) {
  return Math.max(-1, Math.min(1, value));
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

const pad = document.querySelector('.pad');
const fingers = new Map();
const slots = [null, null, null, null];
let touchTimer = 0;
let lastHapticAt = 0;
let lastTouch = {
  x: 0.5,
  y: 0.5,
  x2: 0.5,
  y2: 0.5,
  x3: 0.5,
  y3: 0.5,
  x4: 0.5,
  y4: 0.5,
};

pad.addEventListener('touchend', () => {
  wakeAudio();
  grantFromGesture();
  holdScreen();
  refreshLink();
});
pad.addEventListener('click', () => {
  wakeAudio();
  grantFromGesture();
  holdScreen();
  refreshLink();
});

pad.addEventListener('pointerdown', (event) => {
  wakeAudio();
  if (event.target.closest('button, input, label')) return;
  if (fingers.has(event.pointerId) || fingers.size >= 4) return;
  const point = pointFrom(event);
  if (claimSlot(event.pointerId, point) < 0) return;
  fingers.set(event.pointerId, point);
  try {
    pad.setPointerCapture(event.pointerId);
  } catch (error) {
    // 합성 이벤트에는 포인터를 붙잡을 수 없다.
  }
  if (fingers.size === 1) hapticTap();
  queueTouch(true);
});

pad.addEventListener('pointermove', (event) => {
  if (!fingers.has(event.pointerId)) return;
  const point = smoothSlot(event.pointerId, pointFrom(event));
  fingers.set(event.pointerId, point);
  queueTouch(false);
});

pad.addEventListener('pointerup', (event) => releaseFinger(event.pointerId));
pad.addEventListener('pointercancel', (event) => releaseFinger(event.pointerId));
pad.addEventListener('lostpointercapture', (event) => {
  if (fingers.has(event.pointerId)) releaseFinger(event.pointerId);
});
window.addEventListener('pagehide', clearFingers);
window.addEventListener('blur', () => {
  if (fingers.size) clearFingers();
});

function pointFrom(event) {
  const rect = pad.getBoundingClientRect();
  return {
    x: round3(clamp01((event.clientX - rect.left) / Math.max(1, rect.width))),
    y: round3(clamp01((event.clientY - rect.top) / Math.max(1, rect.height))),
    clientX: event.clientX,
    clientY: event.clientY,
  };
}

function slotIndex(id) {
  return slots.findIndex((slot) => slot && slot.id === id);
}

function claimSlot(id, point) {
  let index = slotIndex(id);
  if (index < 0) index = slots.findIndex((slot) => !slot);
  if (index < 0) return -1;
  slots[index] = {
    id,
    x: point.x,
    y: point.y,
    clientX: point.clientX,
    clientY: point.clientY,
  };
  return index;
}

function smoothSlot(id, point) {
  const slot = slots[slotIndex(id)];
  if (!slot) return point;
  const jump = Math.hypot(point.x - slot.x, point.y - slot.y);
  const blend = jump > 0.22 ? 0.28 : 0.7;
  slot.x = round3(slot.x + (point.x - slot.x) * blend);
  slot.y = round3(slot.y + (point.y - slot.y) * blend);
  slot.clientX = point.clientX;
  slot.clientY = point.clientY;
  return {
    x: slot.x,
    y: slot.y,
    clientX: point.clientX,
    clientY: point.clientY,
  };
}

function releaseFinger(id) {
  if (!fingers.has(id)) return;
  const index = slotIndex(id);
  if (index >= 0) slots[index] = null;
  fingers.delete(id);
  queueTouch(true);
}

function clearFingers() {
  slots.fill(null);
  fingers.clear();
  queueTouch(true);
}

function queueTouch(immediate) {
  if (immediate) {
    flushTouch();
    return;
  }
  if (touchTimer) return;
  touchTimer = window.setTimeout(() => {
    touchTimer = 0;
    flushTouch();
  }, 40);
}

function flushTouch() {
  if (!joined) return;
  const sample = {
    x: slots[0] ? slots[0].x : lastTouch.x,
    y: slots[0] ? slots[0].y : lastTouch.y,
    active: slots[0] ? 1 : 0,
    x2: slots[1] ? slots[1].x : lastTouch.x2,
    y2: slots[1] ? slots[1].y : lastTouch.y2,
    active2: slots[1] ? 1 : 0,
    x3: slots[2] ? slots[2].x : lastTouch.x3,
    y3: slots[2] ? slots[2].y : lastTouch.y3,
    active3: slots[2] ? 1 : 0,
    x4: slots[3] ? slots[3].x : lastTouch.x4,
    y4: slots[3] ? slots[3].y : lastTouch.y4,
    active4: slots[3] ? 1 : 0,
  };
  lastTouch.x = sample.x;
  lastTouch.y = sample.y;
  lastTouch.x2 = sample.x2;
  lastTouch.y2 = sample.y2;
  lastTouch.x3 = sample.x3;
  lastTouch.y3 = sample.y3;
  lastTouch.x4 = sample.x4;
  lastTouch.y4 = sample.y4;
  audio.setTouch(sample);
  if (socket.connected) socket.emit('touch', sample);
}

function frame() {
  audio.step();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function hapticTap() {
  pulseVibration(10, 160);
}

function hapticFromGyro(sample) {
  const tilt = Math.min(1, Math.hypot(sample.x, sample.y));
  if (tilt < 0.15) return;
  const gap = Math.round(180 - tilt * 80);
  pulseVibration(Math.round(12 + tilt * 28), gap);
}

function pulseVibration(ms, gap) {
  if (typeof navigator.vibrate !== 'function') return;
  const now = performance.now();
  if (now - lastHapticAt < gap) return;
  lastHapticAt = now;
  try {
    navigator.vibrate(ms);
  } catch (error) {
    lastHapticAt = 0;
  }
}
