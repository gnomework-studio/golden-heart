import * as THREE from 'three';

/**
 * Light and weather that every surface shares. Materials point at these same uniform objects,
 * so the sky sets them once a frame and the snow, trees, ice and buildings all agree.
 */
export const env = {
  uNoise: { value: null as THREE.Texture | null },
  uSunDir: { value: new THREE.Vector3(0, 0.3, 1) },
  uSunCol: { value: new THREE.Color() },
  uSkyTop: { value: new THREE.Color() },
  uSkyLow: { value: new THREE.Color() },
  uGlowMap: { value: null as THREE.Texture | null },
  /** Middle of the country the glow map covers. */
  uGlowAt: { value: new THREE.Vector2(0, 0) },
  uLamps: { value: 0 },
  uGlowCol: { value: new THREE.Color() },
  uTime: { value: 0 },
  uAuroraLight: { value: 0 },
  /** 1 when there's no multisampling to soften cut-out edges, so they're dithered instead. */
  uHash: { value: 0 },
};

export const ENV_GLSL = `
  uniform sampler2D uNoise, uGlowMap;
  uniform vec3 uSunDir, uSunCol, uSkyTop, uSkyLow, uGlowCol;
  uniform vec2 uGlowAt;
  uniform float uLamps, uTime, uAuroraLight, uHash;
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float ign(){ return fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))); }`;

/** Ice fog: settles in the low ground, and brightens toward the sun. */
export const ENV_FOG = (at: string): string => `
  #ifdef USE_FOG
    float midY = .5*(${at}.y + cameraPosition.y);
    float thick = fogDensity*mix(1., .42, smoothstep(5., 32., midY));
    float fogF = 1. - exp(-thick*thick*vFogDepth*vFogDepth);
    vec3 fogDir = normalize(${at} - cameraPosition);
    float toSun = max(0., dot(fogDir, normalize(uSunDir)));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor + uGlowCol*(pow(toSun,6.)*.22 + pow(toSun,60.)*.12), fogF);
  #endif`;

/** Tiling noise, made once. RG = slope, B = soft height, A = fine grain. Mipmaps keep it from shimmering. */
export function makeNoise(): THREE.DataTexture {
  const n = 256;
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layer = (cells: number): ((x: number, y: number) => number) => {
    const g = Float32Array.from({ length: cells * cells }, rand);
    return (x, y) => {
      const fx = (x / n) * cells;
      const fy = (y / n) * cells;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const s = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
      const u = s(fx - ix);
      const v = s(fy - iy);
      const at = (i: number, j: number) => g[(((iy + j) % cells) * cells) + ((ix + i) % cells)];
      return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
    };
  };
  const octaves = [4, 8, 16, 32, 64].map(layer);
  const weight = [0.42, 0.27, 0.16, 0.1, 0.05];
  const h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = octaves.reduce((a, f, i) => a + f(x, y) * weight[i], 0);
  const fine = layer(128);
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4;
      const dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
      const dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      data[o] = Math.max(0, Math.min(255, 127.5 + dx * 1500));
      data[o + 1] = Math.max(0, Math.min(255, 127.5 + dy * 1500));
      data[o + 2] = Math.max(0, Math.min(255, (h[y * n + x] - 0.5) * 420 + 127.5));
      data[o + 3] = (fine(x, y) * 0.6 + rand() * 0.4) * 255;
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
