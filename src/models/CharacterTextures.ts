import * as THREE from 'three';

function makeCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function toTexture(canvas: HTMLCanvasElement, nearest = true): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
  texture.minFilter = nearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = !nearest;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

function noise(ctx: CanvasRenderingContext2D, size: number, count: number, color: string, alpha: number, maxSize = 2): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  for (let i = 0; i < count; i++) {
    const x = Math.floor((Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * size);
    const y = Math.floor((Math.sin(i * 78.233 + 4.1) * 12345.6789 % 1 + 1) % 1 * size);
    const w = 1 + ((i * 7) % maxSize);
    const h = 1 + ((i * 5) % maxSize);
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/** Painted face planes projected onto the front of the head mesh. */
export function createFaceTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256);
  const skin = ctx.createLinearGradient(0, 36, 0, 250);
  skin.addColorStop(0, '#bd8d6d');
  skin.addColorStop(0.54, '#b78666');
  skin.addColorStop(1, '#835744');
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 256, 256);

  const plane = (color: string, points: number[][]): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [i, [x, y]] of points.entries()) {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  };

  for (const side of [-1, 1]) {
    const half = (color: string, points: number[][]): void => plane(
      color, points.map(([x, y]) => [128 + side * x, y]),
    );
    half('#8d5d4b', [[43, 61], [89, 80], [95, 155], [67, 184], [58, 158]]);
    half('#cfa17e', [[23, 126], [57, 132], [66, 149], [41, 166], [25, 150]]);
    half('#9d6c56', [[39, 166], [64, 154], [62, 198], [37, 220], [22, 207]]);
    half('#764b3c', [[17, 103], [49, 90], [68, 96], [56, 122], [25, 128], [14, 117]]);
    half('#211916', [[12, 100], [28, 93], [53, 83], [67, 85], [59, 97], [29, 103], [14, 109]]);
    half('#27201d', [[17, 112], [45, 99], [60, 104], [54, 118], [32, 125]]);
    half('#d0bfa3', [[21, 113], [44, 104], [54, 106], [50, 115], [33, 121]]);
    half('#3e352e', [[29, 109], [41, 105], [45, 113], [39, 119], [31, 119]]);
    half('#161310', [[32, 109], [38, 107], [41, 113], [36, 117], [32, 116]]);
    half('#664335', [[17, 126], [33, 127], [51, 120], [42, 127], [29, 132]]);
    half('#805340', [[7, 114], [19, 151], [14, 163], [5, 151]]);
  }
  plane('#c19373', [[117, 126], [130, 120], [137, 151], [129, 158], [119, 152]]);
  plane('#704838', [[99, 185], [117, 177], [132, 180], [150, 177], [158, 183], [136, 186], [112, 184]]);
  plane('#d39c78', [[110, 188], [135, 188], [151, 185], [139, 193], [118, 194]]);
  plane('#774f41', [[86, 207], [104, 221], [147, 222], [171, 209], [159, 234], [112, 239]]);
  // The scar breaks at the ridge rather than reading as a full-height stripe.
  plane('#6f493e', [[114, 109], [122, 106], [129, 115], [139, 118], [146, 127], [135, 124], [128, 119]]);
  plane('#d9a88c', [[115, 108], [123, 108], [133, 116], [143, 121], [139, 124], [128, 118]]);
  noise(ctx, 256, 1300, '#4b2d26', 0.14, 2);
  noise(ctx, 256, 330, '#e1b395', 0.12, 2);
  return toTexture(canvas);
}

export function createSkinTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128);
  const grad = ctx.createLinearGradient(0, 0, 128, 128);
  grad.addColorStop(0, '#b98967');
  grad.addColorStop(1, '#9b6b4f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  noise(ctx, 128, 500, '#6d4632', 0.13, 2);
  noise(ctx, 128, 220, '#e0b089', 0.1, 2);
  // long shallow scratches and dirt
  ctx.strokeStyle = 'rgba(84,51,36,0.25)';
  ctx.lineWidth = 1;
  for (const [x1, y1, x2, y2] of [[12, 32, 40, 46], [70, 84, 98, 90], [34, 104, 56, 118], [88, 24, 110, 38]]) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  return toTexture(canvas);
}

export function createSteelTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256);
  ctx.fillStyle = '#b8c1c7';
  ctx.fillRect(0, 0, 256, 256);
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.15)');
  grad.addColorStop(0.45, 'rgba(40,52,60,0.12)');
  grad.addColorStop(1, 'rgba(10,14,18,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 1600, '#515c64', 0.16, 3);
  noise(ctx, 256, 500, '#eef4f8', 0.14, 2);
  // forged scratches
  ctx.strokeStyle = 'rgba(52,62,70,0.32)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 30; i++) {
    const x = (i * 67) % 256;
    const y = (i * 131) % 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 8 + (i % 5) * 6, y + 2 + (i % 3));
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(240,246,250,0.2)';
  for (let i = 0; i < 12; i++) {
    const x = (i * 97 + 13) % 256;
    const y = (i * 53 + 30) % 256;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 18, y - 2);
    ctx.stroke();
  }
  // dark bottom edge and rivet grime
  ctx.fillStyle = 'rgba(20,25,29,0.22)';
  ctx.fillRect(0, 240, 256, 16);
  return toTexture(canvas, false);
}

export function createLeatherTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128);
  ctx.fillStyle = '#6b4a31';
  ctx.fillRect(0, 0, 128, 128);
  noise(ctx, 128, 700, '#3b271b', 0.2, 2);
  noise(ctx, 128, 350, '#9a6b48', 0.16, 2);
  ctx.strokeStyle = 'rgba(45,28,18,0.4)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 18; i++) {
    const x = (i * 37) % 128;
    const y = (i * 61) % 128;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 5 + (i % 4) * 5, y + 3);
    ctx.stroke();
  }
  // stitched border
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = 'rgba(210,173,126,0.45)';
  ctx.strokeRect(5.5, 5.5, 117, 117);
  return toTexture(canvas);
}

export function createClothTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128);
  ctx.fillStyle = '#85858c';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(0, y, 128, 2);
  }
  for (let x = 0; x < 128; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, 0, 2, 128);
  }
  noise(ctx, 128, 300, '#2d3035', 0.16, 2);
  noise(ctx, 128, 120, '#aeb5bc', 0.1, 2);
  return toTexture(canvas);
}

export function createHairTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(64);
  ctx.fillStyle = '#1a1714';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 70; i++) {
    const x = (i * 23) % 64;
    const y = (i * 37) % 64;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(92,79,67,0.5)' : 'rgba(8,7,6,0.55)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 2, y + 9 + (i % 4));
    ctx.stroke();
  }
  return toTexture(canvas);
}

export function createBladeTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256);
  ctx.fillStyle = '#c9c4c6';
  ctx.fillRect(0, 0, 256, 256);
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0.18)');
  grad.addColorStop(0.42, 'rgba(40,52,64,0.16)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(20,28,36,0.24)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 17; i++) {
    const x = (i * 49) % 256;
    const y = (i * 71) % 256;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,235,222,0.12)' : 'rgba(41,36,43,0.095)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 32, y + 9);
    ctx.lineTo(x + 53, y + 62);
    ctx.lineTo(x + 8, y + 51);
    ctx.closePath();
    ctx.fill();
  }
  noise(ctx, 256, 1400, '#4b4b55', 0.16, 3);
  noise(ctx, 256, 500, '#eef7ff', 0.12, 2);
  // nicks along both edges
  ctx.fillStyle = 'rgba(40,48,55,0.65)';
  for (let i = 0; i < 14; i++) {
    const y = 18 + i * 17;
    const side = i % 2 === 0 ? 3 : 249;
    ctx.fillRect(side, y, 4 + (i % 3) * 2, 4 + (i % 2) * 3);
  }
  // dried blood in the fuller
  ctx.fillStyle = 'rgba(76,30,24,0.3)';
  ctx.fillRect(119, 20, 12, 190);
  ctx.fillStyle = 'rgba(112,48,39,0.25)';
  ctx.fillRect(116, 70, 4, 80);
  return toTexture(canvas, false);
}
