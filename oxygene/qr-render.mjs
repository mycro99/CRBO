import QRCode from './qr-code.mjs';

export function qrSvg(url) {
  const qr = new QRCode(0, 0); // Auto size, medium correction.
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount();
  const quiet = 4;
  const width = size + 2 * quiet;
  const marks = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (qr.isDark(y, x)) marks.push(`M${x+quiet} ${y+quiet}h1v1h-1z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${width}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${width}v${width}H0z"/><path d="${marks.join('')}"/></svg>`;
}
