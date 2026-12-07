const socket = io();

const codeEl = document.getElementById('room-code');
const statusEl = document.getElementById('status');
const phoneUrlEl = document.getElementById('phone-url');
const field = document.getElementById('field');
const layers = window.ConcertoLayers.create(field);
const audio = window.ConcertoAudio.create();

function wakeAudio() {
  audio.unlock();
}

wakeAudio();
document.addEventListener('pointerdown', wakeAudio);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') wakeAudio();
});

socket.on('connect', () => {
  setStatus('방 코드를 만드는 중', 'waiting');
  socket.emit('create-room');
});

socket.on('room-created', ({ code }) => {
  codeEl.textContent = code;
  setStatus('컨트롤러를 기다리는 중', 'waiting');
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
  setStatus('서버와 연결이 끊어졌습니다', 'error');
});

const phoneQrEl = document.getElementById('phone-qr');

fetch('/api/info')
  .then((response) => response.json())
  .then((info) => {
    if (info.publicBase) {
      const url = `${info.publicBase}/controller`;
      phoneUrlEl.textContent = url;
      phoneQrEl.src = `/api/qr?for=${encodeURIComponent(info.publicBase)}`;
      phoneQrEl.hidden = false;
      return;
    }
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
  })
  .catch(() => {
    phoneUrlEl.textContent = '';
  });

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
