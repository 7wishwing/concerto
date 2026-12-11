const socket = io();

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
document.addEventListener('pointerdown', wakeAudio);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') wakeAudio();
});

function savedRoom() {
  try {
    return sessionStorage.getItem('concerto-room') || '';
  } catch (error) {
    return '';
  }
}

function rememberRoom(code) {
  try {
    sessionStorage.setItem('concerto-room', code);
  } catch (error) {
    // 저장을 못해도 이번 연결은 그대로 둔다.
  }
}

socket.on('connect', () => {
  const code = savedRoom();
  setStatus(/^\d{4}$/.test(code) ? '다시 연결하는 중' : '방 코드를 만드는 중', 'waiting');
  socket.emit('create-room', /^\d{4}$/.test(code) ? { code } : {});
});

socket.on('room-created', ({ code }) => {
  rememberRoom(code);
  codeEl.textContent = code;
  setStatus('컨트롤러를 기다리는 중', 'waiting');
  showPhoneLink();
});

socket.on('controller-joined', () => {
  setStatus('컨트롤러 연결됨', 'connected');
});

socket.on('controller-left', () => {
  setStatus('컨트롤러 연결이 끊어졌습니다', 'waiting');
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
  if (!publicBase) return;
  const code = (codeEl.textContent || '').trim();
  const hasCode = /^\d{4}$/.test(code);
  const url = hasCode ? `${publicBase}/controller?code=${code}` : `${publicBase}/controller`;
  phoneUrlEl.textContent = url;
  // The base is in the query so a new tunnel address is never served from cache.
  phoneQrEl.src = `/api/qr?code=${hasCode ? code : ''}&base=${encodeURIComponent(publicBase)}`;
  phoneQrEl.alt = '아이폰 카메라로 스캔하면 컨트롤러가 연결됩니다';
  phoneQrEl.hidden = false;
}

function hidePhoneLink(text) {
  phoneQrEl.hidden = true;
  phoneQrEl.removeAttribute('src');
  phoneUrlEl.textContent = text;
}

let phoneLinkTries = 0;

// Keep asking: the tunnel can drop mid-show and come back with a new address.
function loadPhoneLink() {
  fetch('/api/info', { cache: 'no-store' })
    .then((response) => response.json())
    .then((info) => {
      if (info.publicBase) {
        phoneLinkTries = 0;
        if (info.publicBase !== publicBase) {
          publicBase = info.publicBase;
          showPhoneLink();
        }
      } else {
        publicBase = '';
        phoneLinkTries += 1;
        if (phoneLinkTries < 30) hidePhoneLink('아이폰 주소를 만드는 중');
        else showLanLink(info);
      }
      setTimeout(loadPhoneLink, publicBase ? 5000 : 1000);
    })
    .catch(() => {
      setTimeout(loadPhoneLink, 3000);
    });
}

function showLanLink(info) {
    if (!info.addresses || info.addresses.length === 0) {
      phoneUrlEl.textContent = '스마트폰 주소는 노트북이 Wi-Fi에 연결되면 터미널에 표시됩니다.';
      return;
    }
    const secure = Boolean(info.httpsPort);
    const links = info.addresses
      .map((address) => {
        const protocol = secure ? 'https' : 'http';
        const port = secure ? info.httpsPort : info.port;
        return `${protocol}://${address}:${port}/controller`;
      })
      .join('   ·   ');
    phoneUrlEl.textContent = secure
      ? `${links}\n처음에는 인증서 경고가 나옵니다. 고급에서 계속 이동하면 기울기 센서를 쓸 수 있습니다.`
      : links;
}

loadPhoneLink();

function frame(now) {
  layers.step(now);
  audio.step();
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

function setStatus(text, state) {
  statusEl.textContent = text;
  statusEl.dataset.state = state;
  document.getElementById('connection').hidden = state === 'connected';
}
