const { spawn } = require('child_process');
const fs = require('fs');
const https = require('https');
const path = require('path');

const root = path.join(__dirname, '..');
const binDir = path.join(root, 'bin');
const urlFile = path.join(root, '.tunnel-url');

function target() {
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
  if (process.platform === 'win32') {
    return {
      name: `cloudflared-windows-${arch}.exe`,
      binary: path.join(binDir, 'cloudflared.exe'),
    };
  }
  if (process.platform === 'darwin') {
    return {
      name: `cloudflared-darwin-${arch}.tgz`,
      binary: path.join(binDir, 'cloudflared'),
      archive: true,
    };
  }
  return {
    name: `cloudflared-linux-${arch}`,
    binary: path.join(binDir, 'cloudflared'),
  };
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'concerto' } }, (response) => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        response.resume();
        download(response.headers.location, dest).then(resolve, reject);
        return;
      }
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`cloudflared 다운로드에 실패했습니다. (${response.statusCode})`));
        return;
      }
      const file = fs.createWriteStream(dest);
      response.pipe(file);
      file.on('finish', () => file.close(resolve));
      file.on('error', reject);
    });
    request.on('error', reject);
  });
}

async function ensureCloudflared() {
  const spec = target();
  if (fs.existsSync(spec.binary)) return spec.binary;
  fs.mkdirSync(binDir, { recursive: true });
  const packed = spec.archive ? path.join(binDir, spec.name) : spec.binary;
  console.log('무료 공개 주소용 프로그램을 받는 중');
  await download(
    `https://github.com/cloudflare/cloudflared/releases/latest/download/${spec.name}`,
    packed,
  );
  if (spec.archive) {
    await new Promise((resolve, reject) => {
      const child = spawn('tar', ['-xzf', packed, '-C', binDir], { stdio: 'inherit' });
      child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('cloudflared 압축을 풀지 못했습니다.'))));
    });
    fs.unlinkSync(packed);
  }
  if (process.platform !== 'win32') fs.chmodSync(spec.binary, 0o755);
  return spec.binary;
}

// Error 1033 comes back as 530 while the edge is still learning the new address.
function waitUntilReachable(url, cancelled) {
  return new Promise((resolve) => {
    let tries = 0;
    function attempt() {
      if (cancelled()) {
        resolve(false);
        return;
      }
      tries += 1;
      const request = https.get(`${url}/api/info`, { timeout: 5000 }, (response) => {
        response.resume();
        if (response.statusCode === 200) resolve(true);
        else retry();
      });
      request.on('timeout', () => request.destroy());
      request.on('error', retry);
    }
    function retry() {
      if (tries >= 60) {
        console.error('공개 주소가 응답하지 않아 그대로 알립니다.');
        resolve(true);
        return;
      }
      setTimeout(attempt, 1000);
    }
    attempt();
  });
}

function startTunnel() {
  const binary = target().binary;
  let child = null;
  let stopped = false;
  let failures = 0;

  function launch() {
    if (stopped) return;
    let buffer = '';
    let url = '';
    let announced = false;
    let checking = false;
    child = spawn(binary, ['tunnel', '--url', 'http://127.0.0.1:3000', '--no-autoupdate'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    // cloudflared prints the address, and even registers, before the edge can route it.
    // Publish it only once a request through it succeeds, or the phone gets Error 1033.
    function read(chunk) {
      buffer += chunk.toString();
      if (buffer.length > 20000) buffer = buffer.slice(-10000);
      if (announced) return;
      if (!url) {
        const match = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
        if (match) url = match[0];
      }
      if (!url || checking || !/Registered tunnel connection/i.test(buffer)) return;
      checking = true;
      const self = child;
      waitUntilReachable(url, () => stopped || child !== self).then((ok) => {
        if (!ok || stopped || child !== self) return;
        announced = true;
        failures = 0;
        fs.writeFileSync(urlFile, url);
        console.log('');
        console.log('노트북   http://localhost:3000');
        console.log(`아이폰   ${url}/controller`);
        console.log('');
      });
    }

    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', (code) => {
      if (stopped) return;
      fs.rmSync(urlFile, { force: true });
      if (announced) {
        console.error('공개 주소 연결이 끊어졌습니다. 새 주소로 다시 연결합니다');
        setTimeout(launch, 1000);
        return;
      }
      if (buffer.trim()) console.error(buffer.trim());
      console.error(`공개 주소 연결이 끝났습니다. (${code})`);
      failures += 1;
      if (failures < 8) {
        console.error('다시 연결합니다');
        const delay = buffer.includes('429') ? 8000 : 2000;
        setTimeout(launch, delay);
      }
    });
  }

  launch();
  return {
    kill() {
      stopped = true;
      if (child) child.kill();
    },
  };
}

module.exports = { ensureCloudflared, startTunnel };
