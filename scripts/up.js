const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { ensureCloudflared, startTunnel } = require('./tunnel');

const root = path.join(__dirname, '..');

async function main() {
  fs.rmSync(path.join(root, '.tunnel-url'), { force: true });
  await ensureCloudflared();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: root,
    stdio: 'inherit',
  });
  const tunnel = startTunnel();

  function stop() {
    server.kill();
    tunnel.kill();
  }

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  server.on('exit', (code) => {
    tunnel.kill();
    process.exit(code || 0);
  });
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
