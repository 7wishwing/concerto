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

function startTunnel() {
  const binary = target().binary;
  const child = spawn(binary, ['tunnel', '--url', 'http://127.0.0.1:3000', '--no-autoupdate'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let buffer = '';
  let announced = false;

  function takeUrl(chunk) {
    const text = chunk.toString();
    if (announced) return;
    buffer += text;
    const match = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (!match) return;
    announced = true;
    fs.writeFileSync(urlFile, match[0]);
    console.log('');
    console.log(`노트북   http://localhost:3000`);
    console.log(`아이폰   ${match[0]}/controller`);
    console.log('');
  }

  child.stdout.on('data', takeUrl);
  child.stderr.on('data', takeUrl);
  child.on('exit', (code) => {
    if (!announced) console.error(`공개 주소 연결이 끝났습니다. (${code})`);
  });
  return child;
}

module.exports = { ensureCloudflared, startTunnel };
