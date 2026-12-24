import * as THREE from 'three';
import { smooth } from '../world/geography';
import { makeMountains } from './landscape';

interface Act {
  name: string;
  top: number; horizon: number; glow: number;
  /** Exponential fog density at valley level. */
  fog: number;
  sun: number; sunPower: number; sunDir: [number, number, number];
  sky: number; ground: number; fill: number;
  sunDogs: number; stars: number; aurora: number; lamps: number;
}

/** One act per relit lantern. The ice fog thins each time, until the sky finally opens. */
export const ACTS: readonly Act[] = [
  { name: 'Ice fog', top: 0x9aa9cc, horizon: 0xe2c6cb, glow: 0xffe9c9, fog: 0.0125, sun: 0xffd9b8, sunPower: 1.5, sunDir: [0.35, 0.26, 1], sky: 0xcfd6ee, ground: 0x8d86a6, fill: 1.35, sunDogs: 1, stars: 0, aurora: 0, lamps: 0.75 },
  { name: 'Low gold sun', top: 0x5f8ccb, horizon: 0xffd2a1, glow: 0xffc46f, fog: 0.0082, sun: 0xffc07a, sunPower: 2.5, sunDir: [0.1, 0.24, 1], sky: 0xb9cdf2, ground: 0x7d749c, fill: 1.15, sunDogs: 0.8, stars: 0, aurora: 0, lamps: 0.55 },
  { name: 'Alpenglow', top: 0x5560ae, horizon: 0xffa295, glow: 0xff7f6b, fog: 0.0062, sun: 0xff9a78, sunPower: 2.1, sunDir: [-0.45, 0.2, 1], sky: 0xb3a5dd, ground: 0x6b5d8c, fill: 1.1, sunDogs: 0.25, stars: 0.12, aurora: 0, lamps: 0.8 },
  { name: 'Blue hour', top: 0x20285f, horizon: 0x9a7fc0, glow: 0xc78bc0, fog: 0.0048, sun: 0xa9b4ff, sunPower: 1.1, sunDir: [-0.7, 0.5, 0.6], sky: 0x7c86cf, ground: 0x474373, fill: 1.15, sunDogs: 0, stars: 0.6, aurora: 0.16, lamps: 1 },
  { name: 'The longest night', top: 0x080c26, horizon: 0x2f3f74, glow: 0x4c6aa0, fog: 0.0034, sun: 0xa8c6ff, sunPower: 1.15, sunDir: [-0.6, 0.75, 0.35], sky: 0x5f7cc4, ground: 0x2f3560, fill: 1.0, sunDogs: 0, stars: 1, aurora: 0.55, lamps: 1.1 },
  { name: 'Aurora', top: 0x060a22, horizon: 0x1c3a58, glow: 0x3c8a80, fog: 0.0022, sun: 0xa9e6dc, sunPower: 0.85, sunDir: [-0.4, 0.9, 0.3], sky: 0x5c8fbe, ground: 0x2f3c62, fill: 0.9, sunDogs: 0, stars: 1, aurora: 1.35, lamps: 1.1 },
];

const NUMBERS = ['fog', 'sunPower', 'fill', 'sunDogs', 'stars', 'aurora', 'lamps'] as const;
const COLORS = ['top', 'horizon', 'glow', 'sun', 'sky', 'ground'] as const;

export class Atmosphere {
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  private readonly fog = new THREE.FogExp2(0xffffff, 0.01);
  private readonly mountains = makeMountains();
  private readonly dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private target = 0;
  private blend = 0;
  private readonly num = {} as Record<(typeof NUMBERS)[number], number>;
  private readonly col = Object.fromEntries(COLORS.map((c) => [c, new THREE.Color()])) as Record<(typeof COLORS)[number], THREE.Color>;
  private readonly dir = new THREE.Vector3();
  private readonly tmp = new THREE.Color();
  /** Extra brightness for the finale. */
  boost = 0;

  constructor(scene: THREE.Scene) {
    scene.fog = this.fog;
    this.sun.castShadow = true;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -34;
    cam.right = cam.top = 34;
    cam.near = 1;
    cam.far = 220;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.06;
    this.sun.shadow.mapSize.set(2048, 2048);

    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(800, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        defines: { STEPS: 22 },
        uniforms: {
          uTop: { value: this.col.top }, uHorizon: { value: this.col.horizon }, uGlow: { value: this.col.glow },
          uSun: { value: this.dir }, uDogs: { value: 0 }, uStars: { value: 0 }, uAurora: { value: 0 }, uTime: { value: 0 }, uHaze: { value: 0 },
        },
        vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `
          varying vec3 vDir;
          uniform vec3 uTop, uHorizon, uGlow, uSun;
          uniform float uDogs, uStars, uAurora, uTime, uHaze;
          float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
          float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
            return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
          // Bright only along winding contour lines, which read as hanging curtains.
          float curtain(vec2 p){
            p += vec2(noise(p*.55 + uTime*.025), noise(p*.55 + 7.3 - uTime*.02)) * 2.6;
            float n = noise(p*vec2(.55,1.25) + uTime*.03);
            float band = pow(1. - abs(n*2.-1.), 7.);
            return band * (.45 + .55*noise(p*4.5 + uTime*.12)) * smoothstep(.18,.62, noise(p*.33 - uTime*.012));
          }
          vec3 aurora(vec3 d){
            vec3 sum = vec3(0.);
            float jitter = h21(gl_FragCoord.xy) ;
            for (int i=0;i<STEPS;i++){
              float t = (float(i)+jitter)/float(STEPS);
              float alt = 1. + t*t*1.15;
              vec2 p = d.xz/(d.y+.14)*alt*1.5;
              float c = curtain(p) * exp(-t*3.1) * smoothstep(0.,.05,t);
              vec3 tone = mix(vec3(.16,1.,.52), vec3(.18,.62,.95), smoothstep(.15,.55,t));
              tone = mix(tone, vec3(.86,.26,.78), smoothstep(.45,1.,t));
              sum += tone*c;
            }
            return sum * 13./float(STEPS) * smoothstep(.02,.24,d.y);
          }
          void main(){
            vec3 d = normalize(vDir);
            float up = clamp(d.y, 0., 1.);
            vec3 col = mix(uHorizon, uTop, pow(smoothstep(0., .62, up), .75));
            float s = max(dot(d, uSun), 0.);
            col += uGlow * (pow(s, 6.)*.22 + pow(s, 60.)*.35);
            col = mix(col, vec3(1.35,1.25,1.08), smoothstep(.9988,.9993,s) * step(.01, uDogs));
            // Sun dogs: ice crystals bend light 22 degrees, so a ring appears with a bright spot each side.
            float ang = degrees(acos(clamp(dot(d,uSun),-1.,1.)));
            float ring = exp(-pow((ang-22.)/1.5,2.));
            float level = exp(-pow((d.y-uSun.y)/.05,2.));
            vec3 rainbow = mix(vec3(1.,.55,.35), vec3(.75,.9,1.), smoothstep(20.8,24.5,ang));
            col += rainbow * uDogs * (ring*.13 + exp(-pow((ang-22.6)/1.9,2.))*level*.75 + level*s*.05);
            if (uStars > .01 && d.y > 0.) {
              vec2 g = d.xz/(d.y+.35)*62.; vec2 id = floor(g); float r = h21(id);
              vec2 off = fract(g)-.5-(vec2(h21(id+3.),h21(id+9.))-.5)*.6;
              col += vec3(.9,.95,1.)*step(.9,r)*smoothstep(.13,.0,length(off))*(.6+.4*sin(uTime*(1.+r*3.)+r*90.))*uStars*smoothstep(.02,.25,d.y)*(.4+fract(r*71.));
            }
            if (uAurora > .01 && d.y > .02) col += aurora(d)*uAurora;
            col = mix(col, uHorizon, uHaze * (1. - smoothstep(.1,.75,up)));
            gl_FragColor = vec4(col, 1.);
          }`,
      }),
    );
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    scene.add(this.hemi, this.sun, this.sun.target, this.dome, this.mountains);
    this.setAct(0, true);
  }

  setAct(act: number, now = false): void {
    this.target = Math.max(0, Math.min(ACTS.length - 1, act));
    if (now) this.blend = this.target;
  }
  get actName(): string { return ACTS[this.target].name; }
  get lampLevel(): number { return this.num.lamps; }

  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.sun.castShadow = q !== 'low';
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.dome.material.defines.STEPS = q === 'high' ? 22 : q === 'medium' ? 14 : 8;
    this.dome.material.needsUpdate = true;
  }

  update(dt: number, time: number, focus: THREE.Vector3, eye: THREE.Vector3): void {
    this.blend += (this.target - this.blend) * Math.min(1, dt * 0.55);
    if (Math.abs(this.target - this.blend) < 0.002) this.blend = this.target;
    const i = Math.floor(this.blend);
    const a = ACTS[i];
    const b = ACTS[Math.min(ACTS.length - 1, i + 1)];
    const t = this.blend - i;
    for (const k of NUMBERS) this.num[k] = a[k] + (b[k] - a[k]) * t;
    for (const k of COLORS) this.col[k].setHex(a[k]).lerp(this.tmp.setHex(b[k]), t);
    this.dir.set(...a.sunDir).lerp(new THREE.Vector3(...b.sunDir), t).normalize();

    // Cold air pools in the valley, so climbing lifts you out of the fog.
    const climb = smooth(8, 27, focus.y);
    this.fog.density = this.num.fog * (1 - 0.72 * climb);
    this.fog.color.copy(this.col.horizon);

    this.sun.color.copy(this.col.sun);
    this.sun.intensity = this.num.sunPower;
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.dir, 110);
    this.hemi.color.copy(this.col.sky);
    this.hemi.groundColor.copy(this.col.ground);
    this.hemi.intensity = this.num.fill;

    const u = this.dome.material.uniforms;
    u.uDogs.value = this.num.sunDogs;
    u.uStars.value = this.num.stars;
    u.uAurora.value = this.num.aurora + this.boost;
    u.uTime.value = time;
    u.uHaze.value = Math.min(1, this.num.fog * 62) * (1 - 0.7 * climb);
    this.dome.position.copy(eye);

    const clear = smooth(0.0155, 0.004, this.num.fog) * 0.55 + 0.12 + climb * 0.35;
    this.mountains.material.color.copy(this.col.horizon).lerp(this.tmp.copy(this.col.sun).lerp(this.col.top, 0.42).multiplyScalar(Math.min(1, this.num.sunPower / 2)), Math.min(0.85, clear));
  }
}
