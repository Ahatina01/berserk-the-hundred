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

/**
 * Face/head atlas. The central band is a front-projected anime face; the left
 * edge is plain skin used by the back of the skull under the hair. This keeps
 * the head a single textured mesh instead of a flat mask plastered on a box.
 */
export function createFaceTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256);
  const gradient = ctx.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#c69773');
  gradient.addColorStop(0.35, '#b98563');
  gradient.addColorStop(0.72, '#ab7454');
  gradient.addColorStop(1, '#8b5b43');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);

  // Plain skin column for the rear of the skull.
  ctx.fillStyle = '#ad7858';
  ctx.fillRect(0, 0, 34, 256);
  ctx.fillStyle = 'rgba(70,40,27,0.28)';
  ctx.fillRect(0, 0, 5, 256);
  ctx.fillRect(27, 0, 7, 256);

  // Temple / cheek shading keeps the face from reading as a decal.
  const sideShade = ctx.createLinearGradient(34, 0, 256, 0);
  sideShade.addColorStop(0, 'rgba(74,42,30,0.35)');
  sideShade.addColorStop(0.2, 'rgba(74,42,30,0.04)');
  sideShade.addColorStop(0.8, 'rgba(74,42,30,0.04)');
  sideShade.addColorStop(1, 'rgba(74,42,30,0.4)');
  ctx.fillStyle = sideShade;
  ctx.fillRect(34, 0, 222, 256);

  // Forehead highlight and hairline.
  ctx.fillStyle = 'rgba(226,178,139,0.18)';
  ctx.fillRect(74, 30, 110, 20);
  ctx.fillStyle = '#171310';
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.lineTo(256, 0);
  ctx.lineTo(256, 32);
  ctx.lineTo(236, 26);
  ctx.lineTo(220, 46);
  ctx.lineTo(202, 30);
  ctx.lineTo(184, 48);
  ctx.lineTo(164, 32);
  ctx.lineTo(146, 44);
  ctx.lineTo(126, 28);
  ctx.lineTo(108, 45);
  ctx.lineTo(88, 30);
  ctx.lineTo(70, 49);
  ctx.lineTo(52, 30);
  ctx.lineTo(34, 44);
  ctx.closePath();
  ctx.fill();

  // Heavy scowling brows: outer ends high, inner ends driven down over the
  // nose. This is the single most important expression cue on the face.
  ctx.fillStyle = '#1b1512';
  ctx.beginPath();
  ctx.moveTo(56, 86);
  ctx.lineTo(110, 100);
  ctx.lineTo(112, 110);
  ctx.lineTo(58, 96);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(200, 86);
  ctx.lineTo(146, 100);
  ctx.lineTo(144, 110);
  ctx.lineTo(198, 96);
  ctx.closePath();
  ctx.fill();

  // Eyes: narrow, angular, with a hard upper lid and dark iris.
  for (const side of [-1, 1] as const) {
    const cx = 128 + side * 42;
    const left = cx - 24;
    ctx.fillStyle = 'rgba(72,42,30,0.55)';
    ctx.beginPath();
    ctx.moveTo(left - 3, 112);
    ctx.lineTo(left + 48, 106);
    ctx.lineTo(left + 47, 124);
    ctx.lineTo(left + 2, 126);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e2ccad';
    ctx.beginPath();
    ctx.moveTo(left + 1, 111);
    ctx.lineTo(left + 46, 107);
    ctx.lineTo(left + 44, 121);
    ctx.lineTo(left + 4, 123);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#171310';
    ctx.beginPath();
    ctx.moveTo(left + 15, 110);
    ctx.lineTo(left + 36, 108);
    ctx.lineTo(left + 35, 122);
    ctx.lineTo(left + 16, 123);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#6b4029';
    ctx.fillRect(left + 22, 110, 11, 12);
    ctx.fillStyle = '#090807';
    ctx.fillRect(left + 25, 111, 6, 10);
    ctx.fillStyle = 'rgba(255,244,220,0.9)';
    ctx.fillRect(left + 26, 112, 2, 2);
    // lower lid catches a thin warm line
    ctx.fillStyle = 'rgba(92,56,41,0.55)';
    ctx.fillRect(left + 6, 122, 36, 1);
    // upper lid line
    ctx.fillStyle = 'rgba(30,20,16,0.9)';
    ctx.beginPath();
    ctx.moveTo(left + 1, 112);
    ctx.lineTo(left + 46, 107);
    ctx.lineTo(left + 44, 111);
    ctx.lineTo(left + 3, 116);
    ctx.closePath();
    ctx.fill();
  }

  // Nose bridge, sides and nostrils.
  ctx.fillStyle = 'rgba(222,165,125,0.32)';
  ctx.fillRect(120, 108, 8, 50);
  ctx.fillStyle = 'rgba(92,52,37,0.35)';
  ctx.fillRect(113, 118, 5, 48);
  ctx.fillRect(138, 118, 5, 48);
  ctx.fillStyle = 'rgba(61,34,25,0.55)';
  ctx.fillRect(112, 160, 14, 4);
  ctx.fillRect(131, 160, 14, 4);
  ctx.fillStyle = 'rgba(230,176,136,0.28)';
  ctx.fillRect(124, 156, 10, 4);

  // Stern mouth and lower lip.
  ctx.fillStyle = 'rgba(47,26,21,0.9)';
  ctx.beginPath();
  ctx.moveTo(99, 181);
  ctx.lineTo(122, 177);
  ctx.lineTo(152, 179);
  ctx.lineTo(158, 187);
  ctx.lineTo(126, 190);
  ctx.lineTo(98, 188);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(162,101,78,0.52)';
  ctx.fillRect(108, 189, 41, 4);
  ctx.fillStyle = 'rgba(73,41,31,0.55)';
  ctx.fillRect(112, 194, 32, 2);

  // Nose scar, pale with a dark edge.
  ctx.save();
  ctx.translate(139, 133);
  ctx.rotate(0.42);
  ctx.fillStyle = '#e0b091';
  ctx.fillRect(-4, -64, 6, 110);
  ctx.fillStyle = 'rgba(101,53,38,0.7)';
  ctx.fillRect(2, -64, 2, 110);
  ctx.fillStyle = 'rgba(255,218,190,0.55)';
  ctx.fillRect(-3, -34, 2, 12);
  ctx.restore();

  // Jaw stubble and grime.
  ctx.fillStyle = 'rgba(56,35,25,0.34)';
  for (let i = 0; i < 150; i++) {
    const x = 72 + ((i * 47) % 115);
    const y = 194 + ((i * 29) % 52);
    ctx.fillRect(x, y, 1, 2);
  }
  noise(ctx, 256, 900, '#3e2418', 0.11, 2);
  noise(ctx, 256, 300, '#e4b28b', 0.1, 2);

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
  ctx.fillStyle = '#5b6068';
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
  ctx.fillStyle = '#aab6c1';
  ctx.fillRect(0, 0, 256, 256);
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0.18)');
  grad.addColorStop(0.42, 'rgba(40,52,64,0.16)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(20,28,36,0.24)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  noise(ctx, 256, 1000, '#4b5964', 0.16, 3);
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
