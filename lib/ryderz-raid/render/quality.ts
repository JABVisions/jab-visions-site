import * as THREE from 'three';

/**
 * How hard the raid may push the GPU. Phones lose the WebGL context (the
 * canvas goes black and the tab is killed) when the first frames allocate a
 * desktop framebuffer: a 1.5× pixel ratio, a 2048 shadow map, and an HDR
 * bloom target with 4× MSAA. Desktop keeps that look. A coarse pointer, a
 * narrow window, or a machine with 4 GB of memory or less takes the lighter
 * budget. Core count stays out of it: a four-core desktop can still draw the full scene.
 */

export interface QualityProbe {
  coarse: boolean;
  hoverNone: boolean;
  width: number;
  memory?: number;
}

export interface RenderBudget {
  tight: boolean;
  pixelRatioCap: number;
  shadowMapSize: number;
  shadowType: THREE.ShadowMapType;
  /** Desktop asks WebGL2 for a 4× MSAA scene target. Phones render the scene once. */
  msaa: boolean;
  /** Half-float keeps highlight range for bloom. Phones stay in 8-bit. */
  halfFloat: boolean;
  bloom: boolean;
  pointLights: number;
  maxAlive: number;
  thinkRadius: number;
  animRadius: number;
  /** Rain streaks over the city. The desktop count is the world's own default. */
  rain: number;
  /** Extra far-plane clamp, in metres. Null keeps each arena's own distance. */
  cameraFarCap: number | null;
  powerPreference: 'high-performance' | 'default';
  /**
   * Start a step below the cap and allow the scaler to drop within the first
   * second. The old two-second hold rendered the heaviest frames first.
   */
  eagerScale: boolean;
}

const DESKTOP: RenderBudget = {
  tight: false,
  pixelRatioCap: 1.5,
  shadowMapSize: 2048,
  shadowType: THREE.PCFSoftShadowMap,
  msaa: true,
  halfFloat: true,
  bloom: true,
  pointLights: 6,
  maxAlive: 32,
  thinkRadius: 44,
  animRadius: 30,
  rain: 5200,
  cameraFarCap: null,
  powerPreference: 'high-performance',
  eagerScale: false,
};

const PHONE: RenderBudget = {
  tight: true,
  pixelRatioCap: 1,
  shadowMapSize: 512,
  shadowType: THREE.PCFShadowMap,
  msaa: false,
  halfFloat: false,
  bloom: false,
  pointLights: 2,
  maxAlive: 14,
  thinkRadius: 26,
  animRadius: 16,
  rain: 800,
  cameraFarCap: 720,
  powerPreference: 'default',
  eagerScale: true,
};

export function renderBudget(probe: QualityProbe): RenderBudget {
  const lowMemory = probe.memory !== undefined && probe.memory <= 4;
  // `hover: none` only counts on a narrow screen. A headless desktop reports
  // no hover even when the window is wide, and that must keep the full scene.
  const touchScreen = probe.coarse || (probe.hoverNone && probe.width < 1100);
  const tight = touchScreen || probe.width < 900 || lowMemory;
  return tight ? PHONE : DESKTOP;
}

/** Read the live device. A headless check, with no window, gets the desktop budget. */
export function readRenderBudget(): RenderBudget {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return renderBudget({ coarse: false, hoverNone: false, width: 1440, memory: 8 });
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const media = (query: string) => window.matchMedia?.(query).matches ?? false;
  return renderBudget({
    coarse: media('(pointer: coarse)'),
    hoverNone: media('(hover: none)'),
    width: window.innerWidth,
    memory: nav.deviceMemory,
  });
}

/**
 * Whether street props may cast. Phones turn this off before the city builds.
 * Imported buildings, cars, and trees arrive in a later GLTF callback, so the
 * flag has to still be off when those meshes are mounted.
 */
let propShadows = true;

export function allowPropShadows(on: boolean) {
  propShadows = on;
}

export function propsCastShadows() {
  return propShadows;
}

/** City props already in the scene stop casting so the shadow pass only draws the fighters. */
export function releasePropShadows(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) mesh.castShadow = false;
  });
}
