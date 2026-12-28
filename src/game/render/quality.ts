import type { QualitySetting } from '../types';

export interface Quality {
  level: 'high' | 'low';
  pixelRatio: number;
  shadows: boolean;
  shadowSize: number;
  postfx: boolean;
  outlines: boolean;
  particles: number;
  oceanSegments: number;
}

export function isSoftwareGl(): boolean {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) return true;
  const ext = probe.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(probe.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER));
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

/** `?quality=high|low` wins over the saved setting; "auto" picks low for touch devices and software GL. */
export function resolveQuality(setting: QualitySetting): Quality {
  const url = new URLSearchParams(window.location.search).get('quality');
  const wanted = url === 'high' || url === 'low' ? url : setting;
  const mobile = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const level = wanted === 'auto' ? (mobile || isSoftwareGl() ? 'low' : 'high') : wanted;
  if (level === 'low') {
    return { level, pixelRatio: 1, shadows: false, shadowSize: 0, postfx: false, outlines: true, particles: mobile ? 144 : 220, oceanSegments: mobile ? 64 : 90 };
  }
  return {
    level,
    pixelRatio: Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2),
    shadows: true,
    shadowSize: mobile ? 1024 : 2048,
    postfx: true,
    outlines: true,
    particles: 700,
    oceanSegments: mobile ? 130 : 200,
  };
}
