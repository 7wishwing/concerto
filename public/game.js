const socket = io({
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 800,
  reconnectionDelayMax: 5000,
  timeout: 20000,
});

const codeEl = document.getElementById('room-code');
const statusEl = document.getElementById('status');
const phoneUrlEl = document.getElementById('phone-url');
const field = document.getElementById('field');
const layers = window.ConcertoLayers.create(field);
const audio = window.ConcertoAudio.create();
audio.onNote((index, level) => {
  layers.note(index, level);
});

function wakeAudio() {
  audio.unlock();
}

wakeAudio();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') wakeAudio();
});

const localPointers = new Map();

function localPoint(event) {
  const rect = field.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width))),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height))),
  };
}

function playLocalTouch() {
  const points = [...localPointers.values()].slice(0, 4);
  const sample = {
    x: points[0] ? points[0].x : 0.5,
    y: points[0] ? points[0].y : 0.5,
    active: points[0] ? 1 : 0,
  };
  [1, 2, 3].forEach((index) => {
    const point = points[index];
    const suffix = index + 1;
    sample[`x${suffix}`] = point ? point.x : 0.5;
    sample[`y${suffix}`] = point ? point.y : 0.5;
    sample[`active${suffix}`] = point ? 1 : 0;
  });
  wakeAudio();
  layers.setTouch(sample);
  audio.setTouch(sample);
}

document.addEventListener('pointerdown', (event) => {
  if (localPointers.size >= 4) return;
  localPointers.set(event.pointerId, localPoint(event));
  playLocalTouch();
});

document.addEventListener('pointermove', (event) => {
  if (!localPointers.has(event.pointerId)) return;
  localPointers.set(event.pointerId, localPoint(event));
  playLocalTouch();
});

function releaseLocalPointer(id) {
  if (!localPointers.delete(id)) return;
  playLocalTouch();
}

document.addEventListener('pointerup', (event) => releaseLocalPointer(event.pointerId));
document.addEventListener('pointercancel', (event) => releaseLocalPointer(event.pointerId));

let instrument = '';
let openTimer = 0;

function rememberRoom(code) {
  try {
    localStorage.setItem('concerto-instrument', code);
  } catch (error) {
    // 저장을 못해도 이번 연결은 그대로 둔다.
  }
}

async function resolveInstrument() {
  try {
    const response = await fetch('/api/instrument', { cache: 'no-store' });
    const info = await response.json();
    if (info && /^\d{4}$/.test(info.code)) {
      instrument = info.code;
      rememberRoom(info.code);
      return instrument;
    }
  } catch (error) {
    // 서버가 잠깐 숨으면 저장해 둔 코드를 쓴다.
  }
  try {
    const saved = localStorage.getItem('concerto-instrument') || '';
    if (/^\d{4}$/.test(saved)) instrument = saved;
  } catch (error) {
    // 저장소가 없어도 서버 응답을 기다린다.
  }
  return instrument;
}

function openRoom() {
  clearTimeout(openTimer);
  if (!socket.connected) return;
  if (!/^\d{4}$/.test(instrument)) {
    setStatus('악기를 준비하는 중', 'waiting');
    resolveInstrument().then(() => {
      if (/^\d{4}$/.test(instrument)) openRoom();
      else openTimer = window.setTimeout(openRoom, 1000);
    });
    return;
  }
  setStatus('휴대폰 악기를 기다리는 중', 'waiting');
  socket.emit('create-room', { code: instrument });
}

socket.on('connect', () => {
  setStatus('다시 연결하는 중', 'waiting');
  resolveInstrument().then(openRoom);
});

socket.on('room-busy', () => {
  setStatus('작품 화면이 이미 열려 있어 다시 시도하는 중', 'waiting');
  openTimer = window.setTimeout(openRoom, 700);
});

socket.on('room-created', ({ code }) => {
  rememberRoom(code);
  codeEl.textContent = code;
  setStatus('휴대폰 악기를 기다리는 중', 'waiting');
  showPhoneLink();
});

socket.on('controller-joined', () => {
  setStatus('휴대폰 악기 연결됨', 'connected');
});

socket.on('controller-left', () => {
  setStatus('휴대폰 악기를 기다리는 중', 'waiting');
});

socket.on('orientation', (sample) => {
  wakeAudio();
  layers.setGyro(sample);
  audio.setGyro(sample);
});

socket.on('touch', (sample) => {
  wakeAudio();
  layers.setTouch(sample);
  audio.setTouch(sample);
});

socket.on('input', () => {
  layers.pulse();
});

socket.on('disconnect', () => {
  setStatus('다시 연결하는 중', 'waiting');
});

const phoneQrEl = document.getElementById('phone-qr');
let publicBase = '';

function showPhoneLink() {
  phoneQrEl.hidden = true;
  phoneQrEl.removeAttribute('src');
  if (!phoneUrlEl.textContent) phoneUrlEl.textContent = '휴대폰에서 컨트롤러 페이지를 한 번 열고 그대로 두세요.';
}

let phoneLinkTries = 0;

// Keep asking: the tunnel can drop mid-show and come back with a new address.
function loadPhoneLink() {
  fetch('/api/info', { cache: 'no-store' })
    .then((response) => response.json())
    .then((info) => {
      phoneLinkTries = 0;
      publicBase = info.publicBase || '';
      showBookmark(info);
      setTimeout(loadPhoneLink, 8000);
    })
    .catch(() => {
      phoneLinkTries += 1;
      setTimeout(loadPhoneLink, 3000);
    });
}

function showBookmark(info) {
  phoneQrEl.hidden = true;
  phoneQrEl.removeAttribute('src');
  if (info.publicBase) {
    phoneUrlEl.textContent = `휴대폰에서 이 주소를 한 번 열고 그대로 두세요.\n${info.publicBase}/controller`;
    return;
  }
  const address = info.addresses && info.addresses[0];
  if (address && info.httpsPort) {
    phoneUrlEl.textContent = `휴대폰은 같은 와이파이에서 이 주소로 여세요.\nhttp://${address}:${info.port}/controller\n\n기울기는 이 주소에서 켜집니다. 경고가 나오면 세부사항에서 계속하세요.\nhttps://${address}:${info.httpsPort}/controller`;
    return;
  }
  if (address) {
    phoneUrlEl.textContent = `휴대폰에서 이 주소를 한 번 열고 그대로 두세요.\nhttp://${address}:${info.port}/controller`;
    return;
  }
  if (info.publicBase) {
    phoneUrlEl.textContent = `휴대폰에서 이 주소를 한 번 열고 그대로 두세요.\n${info.publicBase}/controller`;
    return;
  }
  phoneUrlEl.textContent = '노트북이 같은 와이파이에 연결되면 휴대폰 주소가 여기에 나타납니다.';
}

loadPhoneLink();

function frame(now) {
  audio.step();
  layers.feel(audio.sense());
  layers.step(now);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

function setStatus(text, state) {
  statusEl.textContent = text;
  statusEl.dataset.state = state;
  document.getElementById('connection').hidden = state === 'connected';
}
