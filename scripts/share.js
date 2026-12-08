const { ensureCloudflared, startTunnel } = require('./tunnel');

ensureCloudflared()
  .then(() => {
    startTunnel();
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
