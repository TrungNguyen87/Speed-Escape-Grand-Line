/**
 * Drawn faces. Each expression is painted once on a canvas and wrapped onto the front of a head,
 * which gives clean eyes, highlights and mouths that geometry cannot.
 */
import * as THREE from 'three';
import { original, type Look } from '../looks';
import { GRADIENT } from './toon';

export type Expression = 'open' | 'blink' | 'happy' | 'focus' | 'ko';

/** The patch of head the face is painted on, as sphere angles. The front of a head faces -z. */
export const FACE_PATCH = { phiStart: Math.PI * 1.5 - 1, phiLength: 2, thetaStart: 0.95, thetaLength: 1.4 };

const WIDTH = 512;
const HEIGHT = 360;
const EYE_Y = 178;
const EYE_X = 90;
const INK = '#2a140d';

const cache = new Map<string, THREE.CanvasTexture>();

function stroke(ctx: CanvasRenderingContext2D, width: number, color: string, path: () => void): void {
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  path();
  ctx.stroke();
}

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** `side` is -1 for the eye on the left of the picture, +1 for the right. */
function eye(ctx: CanvasRenderingContext2D, look: Look, expr: Expression, side: -1 | 1): void {
  const x = WIDTH / 2 + side * EYE_X;
  const y = EYE_Y;
  if (expr === 'blink') {
    stroke(ctx, 13, INK, () => {
      ctx.moveTo(x - 36, y + 8);
      ctx.quadraticCurveTo(x, y + 34, x + 36, y + 8);
    });
    return;
  }
  if (expr === 'happy') {
    stroke(ctx, 15, INK, () => {
      ctx.moveTo(x - 36, y + 18);
      ctx.quadraticCurveTo(x, y - 40, x + 36, y + 18);
    });
    return;
  }
  if (expr === 'ko') {
    for (const d of [-1, 1]) {
      stroke(ctx, 15, INK, () => {
        ctx.moveTo(x - 30, y - 30 * d);
        ctx.lineTo(x + 30, y + 30 * d);
      });
    }
    return;
  }

  // a determined lid cuts the top of the eye, lower towards the nose
  const lidOuter = y - 26;
  const lidInner = y - 2;
  ctx.save();
  if (expr === 'focus') {
    ctx.beginPath();
    ctx.moveTo(x + side * 60, lidOuter);
    ctx.lineTo(x - side * 60, lidInner);
    ctx.lineTo(x - side * 60, y + 80);
    ctx.lineTo(x + side * 60, y + 80);
    ctx.clip();
  }
  const white = ctx.createLinearGradient(0, y - 56, 0, y + 32);
  white.addColorStop(0, '#d8cee1');
  white.addColorStop(0.4, '#fffefa');
  oval(ctx, x, y, 44, 57, white);
  const iris = ctx.createLinearGradient(0, y - 40, 0, y + 46);
  iris.addColorStop(0, '#1c0b05');
  iris.addColorStop(0.56, ['#502310', '#15428a', '#075944', '#53238a'][look.eyes]);
  iris.addColorStop(1, ['#d88437', '#40cdff', '#44ed9a', '#e693ff'][look.eyes]);
  oval(ctx, x - side * 5, y + 7, 33, 44, iris);
  oval(ctx, x - side * 5, y + 9, 18, 26, '#0d0503');
  oval(ctx, x - side * 5 - 11, y - 12, 13, 15, '#ffffff');
  oval(ctx, x - side * 5 + 13, y + 26, 7, 7, '#ffffff');
  ctx.restore();

  if (expr === 'focus') {
    stroke(ctx, 14, INK, () => {
      ctx.moveTo(x + side * 46, lidOuter + 5);
      ctx.lineTo(x - side * 44, lidInner - 4);
    });
  } else {
    stroke(ctx, 13, INK, () => ctx.ellipse(x, y, 43, 57, 0, Math.PI * 1.1, Math.PI * 1.9));
  }
}

function brow(ctx: CanvasRenderingContext2D, expr: Expression, side: -1 | 1, color: string): void {
  const x = WIDTH / 2 + side * EYE_X;
  // how far the inner end drops below the outer end
  const tilt = expr === 'focus' ? 22 : expr === 'ko' ? -18 : -3;
  const y = EYE_Y - (expr === 'happy' ? 84 : 78);
  stroke(ctx, 15, color, () => {
    ctx.moveTo(x + side * 36, y - tilt / 2);
    ctx.quadraticCurveTo(x, y - 14, x - side * 32, y + tilt / 2);
  });
}

function mouth(ctx: CanvasRenderingContext2D, look: Look, expr: Expression): void {
  const x = WIDTH / 2;
  if (expr === 'ko') {
    oval(ctx, x, 290, 18, 22, '#5a1512');
    return;
  }
  if (look.mouth === 1) {
    stroke(ctx, 10, INK, () => {
      ctx.moveTo(x - 48, 270);
      ctx.quadraticCurveTo(x, 318, x + 48, 270);
    });
    return;
  }
  if (look.mouth === 2) {
    oval(ctx, x, 286, 24, 28, INK);
    oval(ctx, x, 299, 14, 8, '#f4727f');
    return;
  }
  if (expr === 'focus') {
    ctx.beginPath();
    ctx.moveTo(x - 40, 270);
    ctx.quadraticCurveTo(x, 280, x + 42, 262);
    ctx.quadraticCurveTo(x + 14, 306, x - 40, 270);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = INK;
    ctx.stroke();
    return;
  }
  const w = expr === 'happy' ? 65 : 46;
  const top = 262;
  const bottom = expr === 'happy' ? 334 : 310;
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(x - w, top);
    ctx.quadraticCurveTo(x, top + 12, x + w, top);
    ctx.bezierCurveTo(x + w * 0.85, bottom + 2, x - w * 0.85, bottom + 2, x - w, top);
  };
  shape();
  ctx.fillStyle = '#7c1f18';
  ctx.fill();
  ctx.save();
  ctx.clip();
  oval(ctx, x + 4, bottom - 13, w * 0.66, 20, '#f4727f');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - w, top - 4, w * 2, 23);
  ctx.restore();
  shape();
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function paint(look: Look, expr: Expression, browColor: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  // rosy cheeks first, under everything
  for (const side of [-1, 1]) {
    const cx = WIDTH / 2 + side * 148;
    const blush = ctx.createRadialGradient(cx, 242, 4, cx, 242, 44);
    blush.addColorStop(0, 'rgba(255,92,110,0.6)');
    blush.addColorStop(1, 'rgba(255,92,110,0)');
    ctx.fillStyle = blush;
    ctx.fillRect(cx - 46, 196, 92, 92);
  }
  for (const side of [-1, 1] as const) {
    ctx.save();
    const cx = WIDTH / 2 + side * EYE_X;
    ctx.translate(cx, EYE_Y);
    if (look.eyes === 1) ctx.scale(1.13, 1.04);
    if (look.eyes === 2) {
      ctx.rotate(-side * 0.18);
      ctx.scale(1.12, 0.83);
    }
    if (look.eyes === 3) ctx.scale(0.88, 1.09);
    ctx.translate(-cx, -EYE_Y);
    eye(ctx, look, expr, side);
    ctx.restore();
    brow(ctx, expr, side, browColor);
  }
  if (look.nose === 1) {
    oval(ctx, 256, 229, 19, 15, '#cf744b');
    oval(ctx, 250, 224, 7, 4, '#ffd6aa');
  } else if (look.nose === 2) {
    stroke(ctx, 7, '#aa5537', () => {
      ctx.moveTo(259, 203);
      ctx.lineTo(241, 231);
      ctx.lineTo(264, 237);
    });
  } else stroke(ctx, 7, 'rgba(160,84,56,0.75)', () => {
    ctx.moveTo(WIDTH / 2 - 8, 232);
    ctx.quadraticCurveTo(WIDTH / 2 + 2, 242, WIDTH / 2 + 10, 230);
  });
  mouth(ctx, look, expr);
  return canvas;
}

export function faceTexture(expr: Expression, browColor: string, look = original): THREE.CanvasTexture {
  const key = `${expr}|${browColor}|${look.eyes}|${look.nose}|${look.mouth}`;
  let tex = cache.get(key);
  if (!tex) {
    tex = new THREE.CanvasTexture(paint(look, expr, browColor));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    if (cache.size >= 32) {
      const [oldKey, oldTexture] = cache.entries().next().value!;
      oldTexture.dispose();
      cache.delete(oldKey);
    }
    cache.set(key, tex);
  }
  return tex;
}

/** A lit, see-through material carrying a face. A little self-light keeps the eyes alive. */
export function faceMaterial(expr: Expression, browColor: string, look = original): THREE.MeshToonMaterial {
  const map = faceTexture(expr, browColor, look);
  return new THREE.MeshToonMaterial({
    map,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: 0.22,
    gradientMap: GRADIENT,
    transparent: true,
    depthWrite: false,
  });
}
