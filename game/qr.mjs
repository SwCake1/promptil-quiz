import QRCode from './vendor/QRCode/index.js';
import levels from './vendor/QRCode/QRErrorCorrectLevel.js';

export function qrSvg(text) {
  const code = new QRCode(-1, levels.M);
  code.addData(text);
  code.make();
  const margin = 4;
  const side = code.getModuleCount();
  const modules = [];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      if (code.isDark(y, x)) modules.push(`M${x + margin} ${y + margin}h1v1h-1z`);
    }
  }
  const size = side + margin * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path fill="#241b26" d="${modules.join('')}"/></svg>`;
}
