const root = document.getElementById('app');
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const path = location.pathname.replace(/\/$/, '');
const host = path === '/host' || (!path && local);
if (host || path === '/screen') {
  const { initStage } = await import('/stage.js');
  initStage(root, host);
} else {
  const { initPlayer } = await import('/player.js');
  initPlayer(root);
}
