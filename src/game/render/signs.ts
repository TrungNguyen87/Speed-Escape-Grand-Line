/** Painted wooden signs, drawn on a canvas and repainted once the display font has loaded. */
import * as THREE from 'three';

export const DISPLAY_FONT = '"Lilita One", "Trebuchet MS", system-ui, sans-serif';

const cache = new Map<string, THREE.CanvasTexture>();

function paint(canvas: HTMLCanvasElement, text: string, field: string, trim: string): void {
  const ctx = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  const board = (inset: number, radius: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, radius);
    ctx.fill();
  };
  board(0, 40, '#3b2314');
  board(12, 32, trim);
  board(30, 22, field);
  // plank seams
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 4;
  for (const y of [h * 0.37, h * 0.64]) {
    ctx.beginPath();
    ctx.moveTo(34, y);
    ctx.lineTo(w - 34, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffe9a8';
  for (const x of [60, w - 60]) {
    ctx.beginPath();
    ctx.arc(x, h / 2, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  let size = h * 0.56;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = `${size}px ${DISPLAY_FONT}`;
  const room = w - 200;
  const measured = ctx.measureText(text).width;
  if (measured > room) ctx.font = `${(size *= room / measured)}px ${DISPLAY_FONT}`;
  ctx.strokeStyle = '#2a170c';
  ctx.lineWidth = size * 0.2;
  ctx.strokeText(text, w / 2, h / 2 + size * 0.04);
  ctx.fillStyle = '#fff6da';
  ctx.fillText(text, w / 2, h / 2 + size * 0.02);
}

export function signTexture(text: string, field: string, trim: string): THREE.CanvasTexture {
  const key = `${text}|${field}|${trim}`;
  let tex = cache.get(key);
  if (tex) return tex;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  paint(canvas, text, field, trim);
  const made = new THREE.CanvasTexture(canvas);
  made.colorSpace = THREE.SRGBColorSpace;
  made.anisotropy = 4;
  cache.set(key, made);
  void document.fonts?.load('100px "Lilita One"').then(() => {
    paint(canvas, text, field, trim);
    made.needsUpdate = true;
  });
  return made;
}
