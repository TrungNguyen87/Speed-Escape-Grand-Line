import * as THREE from 'three';
import type { SagaPalette } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createDeckTextures(
  palette: SagaPalette,
  maxAniso: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  ctx.fillStyle = palette.deckPrimary;
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  const style = palette.deckStyle;

  if (style === 'wood') {
    const plankH = 64;
    for (let y = 0; y < 512; y += plankH) {
      const shade = (y / plankH) % 2 === 0 ? palette.deckPrimary : palette.deckSecondary;
      ctx.fillStyle = shade;
      ctx.fillRect(0, y, 512, plankH - 3);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(0, y + plankH - 4, 512, 4);
      bctx.fillStyle = '#2a2a2a';
      bctx.fillRect(0, y + plankH - 4, 512, 4);
      // Wood grain streaks
      for (let i = 0; i < 18; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,235,200,0.08)' : 'rgba(50,25,10,0.12)';
        const gy = y + 4 + ((i * 3.1) % (plankH - 10));
        ctx.fillRect(0, gy, 512, 2);
      }
      // Nails
      const seamX = ((y * 3) % 384) + 64;
      ctx.fillStyle = 'rgba(30,20,10,0.5)';
      ctx.fillRect(seamX, y, 3, plankH);
      ctx.beginPath();
      ctx.arc(seamX - 10, y + 14, 3, 0, Math.PI * 2);
      ctx.arc(seamX + 12, y + plankH - 14, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'sandstone' || style === 'colosseum' || style === 'canal') {
    const bw = 128;
    const bh = 64;
    for (let row = 0; row < 8; row++) {
      const off = (row % 2) * 64;
      for (let col = -1; col < 5; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? palette.deckPrimary : palette.deckSecondary;
        ctx.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, bh - 6);
        bctx.fillStyle = '#b0b0b0';
        bctx.fillRect(col * bw + off + 4, row * bh + 4, bw - 8, bh - 8);
        bctx.fillStyle = '#303030';
        bctx.fillRect(col * bw + off, row * bh, bw, 4);
      }
    }
    // Subtle speckle
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.09)';
      ctx.fillRect((i * 73) % 512, (i * 137) % 512, 3, 3);
    }
  } else if (style === 'ice') {
    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, palette.deckPrimary);
    grad.addColorStop(1, palette.deckSecondary);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    bctx.strokeStyle = '#383838';
    bctx.lineWidth = 4;
    for (let i = 0; i < 14; i++) {
      const x1 = (i * 89) % 512;
      const y1 = (i * 131) % 512;
      const x2 = x1 + ((i % 2 === 0 ? 1 : -1) * 120);
      const y2 = y1 + 85;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      bctx.beginPath();
      bctx.moveTo(x1, y1);
      bctx.lineTo(x2, y2);
      bctx.stroke();
    }
  } else if (style === 'holo' || style === 'lacquer' || style === 'gothic') {
    ctx.fillStyle = palette.deckSecondary;
    ctx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 64) {
      for (let x = 0; x < 512; x += 64) {
        ctx.fillStyle = ((x + y) / 64) % 2 === 0 ? palette.deckPrimary : palette.deckSecondary;
        ctx.fillRect(x + 2, y + 2, 60, 60);
      }
    }
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 3;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else {
    // cloud / coral soft tiles
    for (let y = 0; y < 512; y += 64) {
      for (let x = 0; x < 512; x += 64) {
        ctx.fillStyle = ((x / 64 + y / 64) % 2 === 0) ? palette.deckPrimary : palette.deckSecondary;
        ctx.fillRect(x, y, 64, 64);
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 2, y + 2, 60, 60);
      }
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

export function createBoostChevronTexture(accent = '#38bdf8'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#0c4a6e';
  ctx.fillRect(0, 0, 256, 256);
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const y = 60 + i * 74;
    ctx.strokeStyle = i === 0 ? '#fef08a' : accent;
    ctx.beginPath();
    ctx.moveTo(42, y + 40);
    ctx.lineTo(128, y - 22);
    ctx.lineTo(214, y + 40);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createHazardFloorTexture(kind: 'LAVA' | 'QUICKSAND' | 'SEA_PRISM' | 'CRUMBLE'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  if (kind === 'LAVA') {
    ctx.fillStyle = '#450a0a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 24; i++) {
      const grad = ctx.createRadialGradient(
        (i * 67) % 256,
        (i * 113) % 256,
        4,
        (i * 67) % 256,
        (i * 113) % 256,
        44
      );
      grad.addColorStop(0, '#fde047');
      grad.addColorStop(0.45, '#f97316');
      grad.addColorStop(1, 'rgba(127,29,29,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
  } else if (kind === 'QUICKSAND') {
    ctx.fillStyle = '#92400e';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 10;
    for (let r = 20; r < 140; r += 26) {
      ctx.beginPath();
      ctx.arc(128, 128, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (kind === 'SEA_PRISM') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#334155';
    for (let i = 0; i < 12; i++) {
      ctx.fillRect((i * 45) % 256, 0, 20, 256);
    }
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(256, 256);
    ctx.moveTo(256, 0);
    ctx.lineTo(0, 256);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, 90);
    ctx.lineTo(110, 140);
    ctx.lineTo(256, 70);
    ctx.moveTo(110, 140);
    ctx.lineTo(140, 256);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.58)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.24)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

export function createSkyGradientTexture(topHex: string, bottomHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(16, 256);
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, topHex);
  grad.addColorStop(0.62, bottomHex);
  grad.addColorStop(1, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
