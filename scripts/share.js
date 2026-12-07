const { ensureCloudflared, startTunnel } = require('./tunnel');

ensureCloudflared()
  .then(() => {
    const tunnel = startTunnel();
    tunnel.on('exit', (code) => process.exit(code || 0));
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
