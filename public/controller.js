const socket = io();

const joinScreen = document.getElementById('join-screen');
const form = document.getElementById('join-form');
const codeInput = document.getElementById('code');
const messageEl = document.getElementById('join-message');
const controls = document.getElementById('controls');
const connectedCode = document.getElementById('connected-code');
const buttonA = document.getElementById('button-a');

let joined = false;
let drawing = false;

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const code = codeInput.value.trim();
  messageEl.textContent = '연결하는 중';
  socket.emit('join-room', { code });
});

buttonA.addEventListener('click', () => {
  if (!joined) return;
  socket.emit('input', { name: 'A' });
  buttonA.classList.remove('pressed');
  void buttonA.offsetWidth;
  buttonA.classList.add('pressed');
});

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
  connectedCode.textContent = `방 ${result.code}에 연결됨`;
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
  controls.hidden = true;
  joinScreen.hidden = false;
  form.hidden = false;
  messageEl.textContent = message;
}

const sensitivityInput = document.getElementById('sensitivity');
const sensitivityValue = document.getElementById('sensitivity-value');
const sensorButton = document.getElementById('sensor-button');
const recenterButton = document.getElementById('recenter-button');
const sensorMessage = document.getElementById('sensor-message');

let httpsPort = null;
let sensorListening = false;
let sensorReceived = false;
let sensorBase = null;
let lastOrientation = null;
let pendingOrientation = null;
let orientationTimer = 0;

fetch('/api/info')
  .then((response) => response.json())
  .then((info) => {
    httpsPort = info.httpsPort;
  })
  .catch(() => {
    httpsPort = null;
  });

sensitivityInput.addEventListener('input', () => {
  sensitivityValue.textContent = sensitivityInput.value;
});

sensorButton.addEventListener('click', async () => {
  if (!window.isSecureContext) {
    const port = httpsPort || 3443;
    sensorMessage.textContent = `기울기 센서는 보안 연결에서만 사용할 수 있습니다. https://${location.hostname}:${port}/controller 로 열어 주세요.`;
    return;
  }

  if (typeof DeviceOrientationEvent === 'undefined') {
    sensorMessage.textContent = '이 브라우저는 기울기 센서를 지원하지 않습니다. Safari 또는 Chrome으로 열어 주세요.';
    return;
  }

  try {
    const permission = await requestSensorPermission();
    if (permission !== 'granted') {
      sensorMessage.textContent = '센서 권한이 거부되었습니다. 브라우저 설정에서 동작 및 방향 접근을 허용한 뒤 다시 눌러 주세요.';
      return;
    }
  } catch (error) {
    sensorMessage.textContent = '센서 권한을 요청하지 못했습니다. iPhone은 Safari에서 https 주소로 열어 주세요.';
    return;
  }

  startOrientation();
});

recenterButton.addEventListener('click', () => {
  sensorBase = null;
  lastOrientation = { x: 0, y: 0 };
  pendingOrientation = { x: 0, y: 0 };
  if (joined) socket.emit('orientation', { x: 0, y: 0 });
  sensorMessage.textContent = '지금 기울기를 가운데로 맞췄습니다.';
});

function startOrientation() {
  if (sensorListening) return;
  sensorListening = true;
  window.addEventListener('deviceorientation', onOrientation);
  sensorButton.hidden = true;
  recenterButton.hidden = false;
  sensorMessage.textContent = '센서를 확인하는 중';
  window.setTimeout(() => {
    if (!sensorReceived) {
      sensorMessage.textContent = '센서 신호를 받지 못했습니다. 스마트폰의 Safari 또는 Chrome에서 https 주소로 열어 주세요.';
    }
  }, 2500);
}

function onOrientation(event) {
  if (event.beta == null || event.gamma == null) return;

  if (!sensorBase) sensorBase = { beta: event.beta, gamma: event.gamma };
  if (!sensorReceived) {
    sensorReceived = true;
    sensorMessage.textContent = '좌우는 원의 좌우, 앞뒤는 원의 위아래입니다.';
  }

  const limit = 40 / Number(sensitivityInput.value || 2);
  const x = clamp(round3((event.gamma - sensorBase.gamma) / limit));
  const y = clamp(round3((event.beta - sensorBase.beta) / limit));
  pendingOrientation = { x, y };
  if (orientationTimer) return;

  orientationTimer = window.setTimeout(() => {
    orientationTimer = 0;
    const next = pendingOrientation;
    if (!next || !joined) return;
    if (lastOrientation && lastOrientation.x === next.x && lastOrientation.y === next.y) return;
    lastOrientation = next;
    socket.emit('orientation', next);
  }, 50);
}

async function requestSensorPermission() {
  const requests = [];
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    requests.push(DeviceOrientationEvent.requestPermission());
  }
  if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
    requests.push(DeviceMotionEvent.requestPermission());
  }
  if (requests.length === 0) return 'granted';
  const results = await Promise.all(requests);
  return results.every((result) => result === 'granted') ? 'granted' : 'denied';
}

function clamp(value) {
  return Math.max(-1, Math.min(1, value));
}

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

const pad = document.querySelector('.pad');
let pendingTouch = null;
let touchTimer = 0;
let lastHapticAt = 0;

pad.addEventListener('pointerdown', (event) => {
  if (event.target.closest('button, input, label')) return;
  drawing = true;
  pad.setPointerCapture(event.pointerId);
  hapticTap();
  queueTouch(event, 1, true);
});

pad.addEventListener('pointermove', (event) => {
  if (!drawing) return;
  queueTouch(event, 1, false);
});

pad.addEventListener('pointerup', (event) => endDraw(event));
pad.addEventListener('pointercancel', (event) => endDraw(event));

function endDraw(event) {
  if (!drawing) return;
  drawing = false;
  queueTouch(event, 0, true);
}

function queueTouch(event, active, immediate) {
  const x = clamp01(event.clientX / window.innerWidth);
  const y = clamp01(event.clientY / window.innerHeight);
  pendingTouch = { x: round3(x), y: round3(y), active };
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
  if (!pendingTouch || !joined) return;
  socket.emit('touch', pendingTouch);
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function hapticTap() {
  if (typeof navigator.vibrate !== 'function') return;
  const now = performance.now();
  if (now - lastHapticAt < 160) return;
  lastHapticAt = now;
  try {
    navigator.vibrate(10);
  } catch (error) {
    lastHapticAt = 0;
  }
}
