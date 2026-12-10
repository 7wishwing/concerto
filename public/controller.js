const socket = io();
const audio = window.ConcertoAudio.create({ defer: true, level: 1.7 });

function wakeAudio() {
  audio.unlock();
}

const joinScreen = document.getElementById('join-screen');
const form = document.getElementById('join-form');
const codeInput = document.getElementById('code');
const messageEl = document.getElementById('join-message');
const controls = document.getElementById('controls');

let joined = false;
let drawing = false;

const presetCode = new URLSearchParams(location.search).get('code') || '';
let autoJoinPending = /^\d{4}$/.test(presetCode);
if (autoJoinPending) codeInput.value = presetCode;

function sendJoin() {
  const code = codeInput.value.trim();
  messageEl.textContent = '연결하는 중';
  socket.emit('join-room', { code });
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  wakeAudio();
  grantFromGesture();
  autoJoinPending = false;
  sendJoin();
});

function maybeAutoJoin() {
  if (!autoJoinPending || joined) return;
  autoJoinPending = false;
  sendJoin();
}

socket.on('connect', maybeAutoJoin);
if (socket.connected) maybeAutoJoin();

socket.on('join-result', (result) => {
  if (!result.ok) {
    joined = false;
    messageEl.textContent = result.message;
    return;
  }

  joined = true;
  joinScreen.hidden = true;
  form.hidden = true;
  controls.hidden = false;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', '#ffffff');
  prepareGyro();
});

socket.on('room-closed', () => {
  showJoin('작품 화면이 닫혔습니다. 새 방 코드를 입력하세요.');
});

socket.on('disconnect', () => {
  if (!joined) return;
  showJoin('연결이 끊어졌습니다. 같은 방 코드로 다시 연결하세요.');
});

function showJoin(message) {
  joined = false;
  drawing = false;
  clearFingers();
  controls.hidden = true;
  joinScreen.hidden = false;
  form.hidden = false;
  messageEl.textContent = message;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', '#ffffff');
}

const blooms = [...document.querySelectorAll('#controls .ink-bloom')];
const freeBlooms = [...blooms];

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
    if (!joined) return;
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
const fingerBlooms = new Map();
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
});
pad.addEventListener('click', () => {
  wakeAudio();
  grantFromGesture();
});

pad.addEventListener('pointerdown', (event) => {
  wakeAudio();
  if (event.target.closest('button, input, label')) return;
  if (fingers.has(event.pointerId) || fingers.size >= 4 || freeBlooms.length === 0) return;
  const point = pointFrom(event);
  if (claimSlot(event.pointerId, point) < 0) return;
  fingers.set(event.pointerId, point);
  const mark = freeBlooms.shift();
  fingerBlooms.set(event.pointerId, mark);
  try {
    pad.setPointerCapture(event.pointerId);
  } catch (error) {
    // 합성 이벤트에는 포인터를 붙잡을 수 없다.
  }
  drawing = true;
  syncBreath();
  if (fingers.size === 1) hapticTap();
  showMark(mark, point, true);
  queueTouch(true);
});

pad.addEventListener('pointermove', (event) => {
  if (!fingers.has(event.pointerId)) return;
  const point = smoothSlot(event.pointerId, pointFrom(event));
  fingers.set(event.pointerId, point);
  showMark(fingerBlooms.get(event.pointerId), point, false);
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
  const mark = fingerBlooms.get(id);
  releaseBloom(mark);
  if (mark) freeBlooms.push(mark);
  fingerBlooms.delete(id);
  drawing = fingers.size > 0;
  syncBreath();
  queueTouch(true);
}

function syncBreath() {
  controls.classList.toggle('is-touching', fingers.size > 0);
}

function clearFingers() {
  slots.fill(null);
  fingers.clear();
  fingerBlooms.clear();
  freeBlooms.length = 0;
  blooms.forEach((mark) => {
    releaseBloom(mark);
    freeBlooms.push(mark);
  });
  syncBreath();
  queueTouch(true);
}

function releaseBloom(mark) {
  if (!mark) return;
  mark.classList.remove('live');
}

function showMark(mark, point, grow) {
  if (!mark || !point) return;
  mark.style.left = `${point.clientX}px`;
  mark.style.top = `${point.clientY}px`;
  if (!grow || mark.classList.contains('live')) return;
  void mark.offsetWidth;
  mark.classList.add('live');
}

function queueTouch(immediate) {
  const points = [...fingers.values()];
  points.forEach((point, index) => {
    const suffix = index === 0 ? '' : String(index + 1);
    lastTouch[`x${suffix}`] = point.x;
    lastTouch[`y${suffix}`] = point.y;
  });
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
  socket.emit('touch', sample);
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
