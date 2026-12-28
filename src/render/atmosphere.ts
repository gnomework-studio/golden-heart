import * as THREE from 'three';
import { smooth } from '../world/geography';
import rangeUrl from '../assets/range.webp';
import { env, makeNoise } from './env';

interface Act {
  name: string;
  top: number; horizon: number; glow: number;
  /** Exponential fog density at valley level. */
  fog: number;
  sun: number; sunPower: number; sunDir: [number, number, number];
  sky: number; ground: number; fill: number;
  sunDogs: number; stars: number; aurora: number; lamps: number; cirrus: number;
}

/** One act per relit lantern. The ice fog thins each time, until the sky finally opens. */
export const ACTS: readonly Act[] = [
  { name: 'Ice fog', top: 0x9aa9cc, horizon: 0xe2c6cb, glow: 0xffe9c9, fog: 0.0125, sun: 0xffd9b8, sunPower: 1.5, sunDir: [0.35, 0.26, 1], sky: 0xcfd6ee, ground: 0x8d86a6, fill: 1.35, sunDogs: 1, stars: 0, aurora: 0, lamps: 0.75, cirrus: 0.12 },
  { name: 'Low gold sun', top: 0x5f8ccb, horizon: 0xffd2a1, glow: 0xffc46f, fog: 0.0082, sun: 0xffc07a, sunPower: 2.5, sunDir: [0.1, 0.24, 1], sky: 0xb9cdf2, ground: 0x7d749c, fill: 1.15, sunDogs: 0.8, stars: 0, aurora: 0, lamps: 0.55, cirrus: 0.62 },
  { name: 'Alpenglow', top: 0x5560ae, horizon: 0xffa295, glow: 0xff7f6b, fog: 0.0062, sun: 0xff9a78, sunPower: 2.1, sunDir: [-0.45, 0.2, 1], sky: 0x9fb0e8, ground: 0x6b5d8c, fill: 1.1, sunDogs: 0.25, stars: 0.12, aurora: 0, lamps: 0.8, cirrus: 0.8 },
  { name: 'Blue hour', top: 0x20285f, horizon: 0x9a7fc0, glow: 0xc78bc0, fog: 0.0048, sun: 0xa9b4ff, sunPower: 1.1, sunDir: [-0.7, 0.5, 0.6], sky: 0x7c86cf, ground: 0x474373, fill: 1.15, sunDogs: 0, stars: 0.6, aurora: 0.16, lamps: 1, cirrus: 0.4 },
  { name: 'The longest night', top: 0x080c26, horizon: 0x2f3f74, glow: 0x4c6aa0, fog: 0.0034, sun: 0xa8c6ff, sunPower: 1.15, sunDir: [-0.6, 0.75, 0.35], sky: 0x5f7cc4, ground: 0x2f3560, fill: 1.0, sunDogs: 0, stars: 1, aurora: 0.55, lamps: 1.1, cirrus: 0.1 },
  { name: 'Aurora', top: 0x060a22, horizon: 0x1c3a58, glow: 0x3f7f8c, fog: 0.0022, sun: 0xb4d3ea, sunPower: 0.85, sunDir: [-0.4, 0.9, 0.3], sky: 0x6288c4, ground: 0x2f3860, fill: 0.9, sunDogs: 0, stars: 1, aurora: 1.35, lamps: 1.1, cirrus: 0 },
];

const NUMBERS = ['fog', 'sunPower', 'fill', 'sunDogs', 'stars', 'aurora', 'lamps', 'cirrus'] as const;
const COLORS = ['top', 'horizon', 'glow', 'sun', 'sky', 'ground'] as const;

const SKY_BASE = `
  vec3 skyBase(vec3 d, vec3 top, vec3 low){ return mix(low, top, pow(smoothstep(0., .62, clamp(d.y,0.,1.)), .75)); }`;

/**
 * The Alaska Range from Fairbanks. The outline and slopes come from real elevation data (see
 * README), magnified the way a long lens would: Hayes, Hess and Deborah to the southeast, and
 * Denali by itself, far off to the southwest.
 */
const RANGE = { from: -10, to: 190, low: 0.2, high: 7.8, foot: -14 };
function makeRange(): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const cols = 96;
  const rows = [RANGE.foot, RANGE.low, (RANGE.low + RANGE.high) / 2, RANGE.high];
  for (let i = 0; i <= cols; i++) {
    const a = THREE.MathUtils.degToRad(RANGE.from + ((RANGE.to - RANGE.from) * i) / cols);
    rows.forEach((e) => {
      pos.push(Math.cos(a) * 790, Math.tan(THREE.MathUtils.degToRad(e)) * 790, Math.sin(a) * 790);
      uv.push(i / cols, (e - RANGE.low) / (RANGE.high - RANGE.low));
    });
  }
  for (let i = 0; i < cols; i++) for (let j = 0; j < 3; j++) {
    const o = i * 4 + j;
    idx.push(o, o + 1, o + 4, o + 1, o + 5, o + 4);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 0, 255]), 1, 1);
  blank.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, fog: false,
    uniforms: { uNoise: env.uNoise, uMap: { value: blank }, uTop: { value: null }, uHorizon: { value: null }, uGlow: { value: null }, uSun: { value: null }, uSunCol: { value: null }, uSkyCol: { value: null }, uClear: { value: 0 }, uAurora: { value: 0 } },
    vertexShader: 'varying vec2 vU; varying vec3 vDir; void main(){ vU=uv; vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `
      varying vec2 vU; varying vec3 vDir; uniform sampler2D uMap; uniform vec3 uTop,uHorizon,uGlow,uSun,uSunCol,uSkyCol; uniform float uClear,uAurora; uniform sampler2D uNoise; ${SKY_BASE}
      void main(){
        float v = clamp(vU.y, .012, .988);
        vec3 a = texture2D(uMap, vec2(vU.x, .5+v*.5)).rgb, b = texture2D(uMap, vec2(vU.x, v*.5)).rgb;
        float cover = smoothstep(.32,.68,a.b);
        vec2 s = a.rg*2.-1.; vec3 n = vec3(s.x, sqrt(max(0.,1.-dot(s,s))), s.y);
        // Real noon light comes from behind the range. Swing it round a little so the ridges read.
        vec3 l = normalize(vec3(uSun.x+.75, uSun.y*.6+.12, uSun.z*.25));
        float lit = max(0., dot(n,l));
        vec3 d = normalize(vDir);
        float toSun = max(0., dot(d,uSun));
        vec3 air = skyBase(d,uTop,uHorizon) + uGlow*pow(toSun,6.)*.22;
        vec3 col = b.r*(uSunCol*pow(lit,1.25)*.98 + uSkyCol*(.20+.16*n.y) + vec3(.1,.6,.35)*uAurora*.05);
        float haze = 1.-exp(-(b.g*b.g*1.1+.12)*mix(5.,.85,uClear));
        // Between the valley and the peaks lie sixty miles of spruce flats, under a belt of ground mist.
        float below = max(0., -d.y+.004);
        vec2 q = d.xz/(below+.012);
        float woods = texture2D(uNoise, q*vec2(.021,.013)).b*.6 + texture2D(uNoise, q*.07).b*.4;
        vec3 flats = mix(uSkyCol*.16+uSunCol*.05, uSkyCol*.42+uSunCol*.22, smoothstep(.42,.66,woods));
        flats = mix(air, flats, smoothstep(.0,.06,below)*.62*uClear);
        // Low wooded hills, one behind another, each paler than the one in front
        float az = atan(d.z, d.x);
        for (int k = 0; k < 4; k++) {
          float f = float(k);
          float crest = -.002 - f*.0125 + (texture2D(uNoise, vec2(az*(.55+f*.2), .13+f*.21)).b-.5)*.022 + (texture2D(uNoise, vec2(az*(7.+f*2.5), .4+f*.17)).a-.5)*(.0022+f*.0012);
          float px = max(fwidth(d.y), .0006);
          vec3 hill = mix(uSkyCol*.13+uSunCol*.03, uSkyCol*.36+uSunCol*.14, smoothstep(.45,.7,woods)*.6);
          // Mist gathers in the dip in front of each
          float veil = clamp((crest-d.y)/.02, 0., 1.);
          hill = mix(hill, air, clamp(mix(.93,.70-f*.13,uClear) + veil*.22, 0., .97));
          flats = mix(flats, hill, smoothstep(px,-px,d.y-crest));
        }
        haze = max(haze, 1.-smoothstep(.02,.42,vU.y)*mix(.4,.82,uClear));
        col = mix(col, mix(air, uHorizon*1.05, .5), haze);
        if (vU.y<.16) { col = mix(flats, col, smoothstep(-.03,.06,vU.y)); cover = max(cover, 1.-smoothstep(.10,.16,vU.y)); }
        float ends = smoothstep(0.,.07,vU.x)*smoothstep(1.,.93,vU.x);
        gl_FragColor = vec4(col, cover*ends);
      }`,
  }));
  mesh.renderOrder = -9;
  mesh.frustumCulled = false;
  if (typeof Image !== 'undefined') new THREE.TextureLoader().load(rangeUrl, (t) => {
    t.colorSpace = THREE.NoColorSpace;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    mesh.material.uniforms.uMap.value = t;
  });
  return mesh;
}

/** The Big Dipper and the North Star, as on the state flag. [degrees east of north, altitude, size] */
const FLAG = [[-27, 25, 1], [-21, 24.5, 0.95], [-15.5, 22.5, 0.95], [-10, 20.5, 0.8], [-8.6, 15.6, 0.95], [0.2, 14.4, 1], [1, 20.2, 1.05], [3.4, 33, 1.15]].map(([a, e, s]) => {
  const r = THREE.MathUtils.degToRad;
  return new THREE.Vector4(Math.sin(r(a)) * Math.cos(r(e)), Math.sin(r(e)), -Math.cos(r(a)) * Math.cos(r(e)), s);
});

export class Atmosphere {
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  private readonly fog = new THREE.FogExp2(0xffffff, 0.01);
  private readonly mountains = makeRange();
  private readonly dome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The aurora costs many samples a pixel, so it gets a small picture of its own. */
  private readonly curtains = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly view = new THREE.Vector2(4, 4);
  private readonly auroraDome: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly auroraScene = new THREE.Scene();
  private target = 0;
  private blend = 0;
  private readonly num = {} as Record<(typeof NUMBERS)[number], number>;
  private readonly col = Object.fromEntries(COLORS.map((c) => [c, new THREE.Color()])) as Record<(typeof COLORS)[number], THREE.Color>;
  private readonly dir = new THREE.Vector3();
  private readonly tmp = new THREE.Color();
  /** Extra brightness for the finale. */
  boost = 0;
  /** 0 to 1: snow blowing over a ridge, hiding everything past the lead dog. */
  storm = 0;

  constructor(scene: THREE.Scene) {
    env.uNoise.value = makeNoise();
    scene.fog = this.fog;
    this.sun.castShadow = true;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -40;
    cam.right = cam.top = 40;
    cam.near = 1;
    cam.far = 240;
    this.sun.shadow.bias = -0.0009;
    this.sun.shadow.normalBias = 0.11;
    this.sun.shadow.mapSize.set(2048, 2048);

    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(800, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
                uniforms: {
          uTop: { value: this.col.top }, uHorizon: { value: this.col.horizon }, uGlow: { value: this.col.glow },
          uSun: { value: this.dir }, uDogs: { value: 0 }, uStars: { value: 0 }, uAurora: { value: 0 }, uTime: { value: 0 }, uHaze: { value: 0 }, uCirrus: { value: 0 }, uNoise: env.uNoise, uFlag: { value: FLAG }, uCurtains: { value: this.curtains.texture }, uView: { value: this.view },
        },
        vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: `
          varying vec3 vDir;
          uniform vec3 uTop, uHorizon, uGlow, uSun; uniform vec4 uFlag[8];
          uniform float uDogs, uStars, uAurora, uTime, uHaze, uCirrus; uniform sampler2D uNoise, uCurtains; uniform vec2 uView;
          ${SKY_BASE}
          float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
          float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
            return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
          void main(){
            vec3 d = normalize(vDir);
            float up = clamp(d.y, 0., 1.);
            vec3 col = skyBase(d, uTop, uHorizon);
            float s = max(dot(d, uSun), 0.);
            col += uGlow * (pow(s, 6.)*.22 + pow(s, 60.)*.35);
            float day = 1.-smoothstep(.1,.75,uStars);
            // Opposite a low sun: the pink Belt of Venus, resting on the Earth's own blue shadow.
            float anti = smoothstep(.15,.95,dot(normalize(d.xz+1e-4), -normalize(uSun.xz)));
            col = mix(col, vec3(.93,.60,.66), anti*day*.5*exp(-pow((d.y-.2)/.1,2.)));
            col = mix(col, vec3(.45,.52,.72), anti*day*.42*exp(-pow((d.y-.035)/.075,2.)));
            if (uCirrus > .01 && d.y > .005) {
              vec2 q = d.xz/(d.y+.16);
              q += (texture2D(uNoise,q*.05+uTime*.0004).xy-.5)*.5;
              float a = texture2D(uNoise, vec2(q.x*.055+q.y*.03, q.y*.30-q.x*.12)+uTime*.0006).b;
              float b = texture2D(uNoise, vec2(q.x*.19+q.y*.08, q.y*.85-q.x*.3)).b;
              float wisp = smoothstep(.46,.86, a*.72+b*.32)*(.55+.45*b)*smoothstep(.0,.16,d.y)*smoothstep(.95,.45,d.y);
              vec3 lit = mix(uHorizon*1.06, vec3(1.,.93,.88), .32*day) + uGlow*pow(s,5.)*.75;
              col = mix(col, lit, wisp*uCirrus*.62);
            }
            col = mix(col, vec3(1.7,1.5,1.2), smoothstep(.99885,.9993,s) * step(.01, uDogs));
            col += uGlow*uDogs*exp(-pow((d.x/max(.05,length(d.xz))-uSun.x/length(uSun.xz))/.012,2.))*step(0.,d.z)*smoothstep(-.02,.1,d.y)*smoothstep(uSun.y+.32,uSun.y-.05,d.y)*.34;
            // Sun dogs: ice crystals bend light 22 degrees, so a ring appears with a bright spot each side.
            float ang = degrees(acos(clamp(dot(d,uSun),-1.,1.)));
            float ring = exp(-pow((ang-22.)/1.3,2.));
            float level = exp(-pow((d.y-uSun.y)/.045,2.));
            vec3 rainbow = mix(vec3(1.,.55,.35), vec3(.75,.9,1.), smoothstep(20.8,24.5,ang));
            col += rainbow * uDogs * (ring*.13 + exp(-pow((ang-22.8)/1.9,2.))*level*.75 + level*s*.05);
            if (uStars > .01 && d.y > 0.) {
              float px = fwidth(d.x)+fwidth(d.y)+fwidth(d.z);
              for (int k=0;k<2;k++){
                float den = k==0 ? 46. : 110.;
                vec2 g = d.xz/(1.+d.y)*den; vec2 id = floor(g); float r = h21(id+float(k)*7.);
                vec2 off = fract(g)-.5-(vec2(h21(id+3.),h21(id+9.))-.5)*.7;
                float mag = pow(fract(r*71.7),4.);
                float size = den*px*(.33+mag*.42);
                float tw = .75+.25*sin(uTime*(1.5+r*4.)+r*90.);
                col += mix(vec3(.72,.82,1.),vec3(1.,.9,.78),fract(r*13.3))*step(k==0?.86:.78,r)*smoothstep(size,size*.25,length(off))*tw*(k==0?.35+mag*1.8:.22+mag*.3)*uStars*smoothstep(.02,.22,d.y);
              }
              for (int i=0;i<8;i++){
                float a = distance(d, uFlag[i].xyz);
                col += vec3(1.,.95,.82)*uFlag[i].w*uStars*(smoothstep(px*1.5+.0011,0.,a)*1.7 + exp(-a*a*24000.)*.22);
              }
            }
            if (uAurora > .01 && d.y > .01) {
              // The curtains are drawn small in their own pass, then softened here.
              vec2 q = gl_FragCoord.xy/uView, o = 1.1/vec2(textureSize(uCurtains,0));
              vec3 au = texture2D(uCurtains,q).rgb*.28 + (texture2D(uCurtains,q+vec2(o.x,0.)).rgb + texture2D(uCurtains,q-vec2(o.x,0.)).rgb)*.13 + (texture2D(uCurtains,q+vec2(0.,o.y)).rgb + texture2D(uCurtains,q-vec2(0.,o.y)).rgb)*.13
                + (texture2D(uCurtains,q+vec2(0.,o.y*2.2)).rgb + texture2D(uCurtains,q-vec2(0.,o.y*2.2)).rgb)*.10;
              au *= uAurora; col = col*(1.-min(.6,dot(au,vec3(.25)))) + au; }
            col = mix(col, uHorizon + uGlow*pow(s,6.)*.22, uHaze * (1. - smoothstep(.1,.75,up)));
            gl_FragColor = vec4(col, 1.);
          }`,
      }),
    );
    this.auroraDome = new THREE.Mesh(this.dome.geometry, new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
      defines: { STEPS: 40 }, uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
          varying vec3 vDir; uniform float uTime;
          float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
          float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
            return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
          // Bright only along winding contour lines, which read as hanging curtains.
          float curtain(vec2 p, out float fine){
            p += vec2(noise(p*.5 + uTime*.021), noise(p*.5 + 7.3 - uTime*.017)) * 2.9;
            float n = noise(p*vec2(.5,1.15) + uTime*.022);
            float away = abs(n*2.-1.);
            float band = exp(-away*away*90.) + .16*exp(-away*away*9.);
            fine = noise(p*vec2(7.5,5.5) + uTime*.16)*.6 + noise(p*vec2(19.,13.) - uTime*.22)*.4;
            return band * smoothstep(.2,.6, noise(p*.31 - uTime*.01));
          }
          vec3 aurora(vec3 d){
            vec3 sum = vec3(0.);
            float jitter = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))));
            for (int i=0;i<STEPS;i++){
              float t = (float(i)+jitter)/float(STEPS);
              float alt = 1. + t*t*1.25;
              vec2 p = d.xz/(d.y+.13)*alt*1.45;
              float ray; float c = curtain(p, ray);
              // Rays: some climb high, some stop short. The lower hem is sharp and brightest.
              float top = .25 + ray*.95;
              c *= exp(-t*2.6/top) * smoothstep(0.,.035,t) * (.35+.9*ray);
              vec3 tone = mix(vec3(.20,1.,.46), vec3(.12,.78,.72), smoothstep(.12,.5,t));
              tone = mix(tone, vec3(.62,.24,.86), smoothstep(.38,.95,t));
              tone = mix(vec3(.95,.32,.62), tone, smoothstep(0.,.07,t));
              sum += tone*c;
            }
            sum *= 9./float(STEPS);
            sum /= 1. + max(sum.g, sum.r)*.62;
            return sum * 1.25 * smoothstep(.015,.2,d.y);
          }
          void main(){ vec3 d = normalize(vDir); gl_FragColor = vec4(d.y > .005 ? min(aurora(d), vec3(6.)) : vec3(0.), 1.); }`,
    }));
    this.auroraDome.frustumCulled = false;
    this.auroraScene.add(this.auroraDome);
    this.dome.renderOrder = 3; // Last, so only the sky you can see is worked out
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
    env.uHash.value = q === 'low' ? 1 : 0;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.auroraDome.material.defines.STEPS = q === 'high' ? 40 : q === 'medium' ? 28 : 16;
    this.auroraDome.material.needsUpdate = true;
  }

  resize(w: number, h: number): void {
    this.view.set(w, h);
    const k = Math.min(1, 460 / Math.max(w, h));
    this.curtains.setSize(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)));
  }

  /** Draw the northern lights, before the frame that uses them. */
  prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (this.num.aurora + this.boost <= 0.01) return;
    this.auroraDome.material.uniforms.uTime.value = env.uTime.value;
    this.auroraDome.position.copy(this.dome.position);
    const keep = renderer.getRenderTarget();
    renderer.setRenderTarget(this.curtains);
    renderer.render(this.auroraScene, camera);
    renderer.setRenderTarget(keep);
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
    this.fog.density += (0.062 - this.fog.density) * this.storm;
    this.fog.color.copy(this.col.horizon).lerp(this.tmp.copy(this.col.sky).multiplyScalar(0.92), this.storm * 0.6);
    this.col.horizon.copy(this.fog.color);

    this.sun.color.copy(this.col.sun);
    this.sun.intensity = this.num.sunPower * (1 - 0.55 * this.storm);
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
    u.uHaze.value = Math.min(1, this.num.fog * 62) * (1 - 0.7 * climb) * (1 - this.storm) + this.storm;
    u.uCirrus.value = this.num.cirrus * (1 - this.storm);
    this.dome.position.copy(eye);

    env.uSunDir.value.copy(this.dir);
    env.uSunCol.value.copy(this.col.sun).multiplyScalar(this.num.sunPower / 2.5);
    env.uSkyTop.value.copy(this.col.sky);
    env.uSkyLow.value.copy(this.col.horizon);
    env.uGlowCol.value.copy(this.col.glow);
    env.uLamps.value = this.num.lamps;
    env.uTime.value = time;
    env.uAuroraLight.value = Math.max(0, this.num.aurora + this.boost - 0.1);

    const m = this.mountains.material.uniforms;
    m.uTop.value = this.col.top;
    m.uHorizon.value = this.col.horizon;
    m.uGlow.value = this.col.glow;
    m.uSun.value = this.dir;
    m.uSunCol.value = env.uSunCol.value;
    m.uSkyCol.value = this.col.sky;
    m.uAurora.value = env.uAuroraLight.value;
    m.uClear.value = Math.min(1, smooth(0.0135, 0.0045, this.num.fog) * 0.85 + climb * 0.4) * (1 - this.storm);
    this.mountains.position.copy(eye);
  }
}
