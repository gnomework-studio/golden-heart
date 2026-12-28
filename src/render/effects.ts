import * as THREE from 'three';
import { heightAt } from '../world/geography';
import { ENV_FOG, ENV_GLSL, env } from './env';

const POINT_VERTEX = `
  attribute vec4 tint; attribute float size; varying vec4 vTint; varying float vSeed; uniform float uScale;
  void main(){ vTint = tint; vSeed = fract(float(gl_VertexID)*.6180339); vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = size * uScale / max(.5,-mv.z); gl_Position = projectionMatrix * mv;
    // Soft clouds are tested as if a little nearer, so sloping ground can't slice them in half
    if (tint.a < .72) { vec4 near = projectionMatrix*(mv+vec4(0.,0.,min(size*2.2,-mv.z*.6),0.)); gl_Position.z = near.z/near.w*gl_Position.w; } }`;
const POINT_FRAGMENT = `
  varying vec4 vTint; varying float vSeed;
  uniform sampler2D uNoise; uniform vec3 uSunCol, uSkyTop, uSkyLow; uniform float uTime;
  void main(){
    vec2 p = gl_PointCoord-.5; float d = length(p)*2.; if (d>1.) discard;
    float soft = smoothstep(1.,.2,d);
    vec3 c = vTint.rgb;
    // Anything see-through is smoke, steam or loose snow: billowy, and lit by the sky it hangs in.
    if (vTint.a < .72) {
      float a = vSeed*6.28; vec2 q = mat2(cos(a),-sin(a),sin(a),cos(a))*p;
      float n = texture2D(uNoise, q*.16+vSeed*3.7+uTime*.004).b;
      soft *= smoothstep(.18,.62, n + (1.-d)*.42);
      c *= clamp(uSkyLow*.75 + uSkyTop*.35 + uSunCol*(.28-.25*p.y), 0., 1.15);
    }
    gl_FragColor = vec4(c, vTint.a*soft);
  }`;

/** Every puff and sparkle in the game lives in this one buffer: one draw call, no allocation. */
export class Particles {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly max = 900;
  private next = 0;
  private readonly pos = new Float32Array(this.max * 3);
  private readonly tint = new Float32Array(this.max * 4);
  private readonly size = new Float32Array(this.max);
  private readonly vel = new Float32Array(this.max * 3);
  /** remaining life, total life, gravity, growth, opacity */
  private readonly info = new Float32Array(this.max * 5);
  private readonly c = new THREE.Color();

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('tint', new THREE.BufferAttribute(this.tint, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { ...env, uScale: { value: 700 } }, vertexShader: POINT_VERTEX, fragmentShader: POINT_FRAGMENT, transparent: true, depthWrite: false,
    }));
    this.points.frustumCulled = false;
  }

  private emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, size: number, life: number, gravity: number, growth: number, opacity: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.c.setHex(color);
    this.tint.set([this.c.r, this.c.g, this.c.b, opacity], i * 4);
    this.size[i] = size;
    this.info.set([life, life, gravity, growth, opacity], i * 5);
  }

  sparkle(x: number, y: number, z: number, color = 0xffd98a, count = 16, power = 1): void {
    this.c.setHex(color);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (1 + Math.random() * 3) * power;
      this.emit(x, y, z, Math.cos(a) * s, (1.5 + Math.random() * 4) * power, Math.sin(a) * s, color, 0.2 + Math.random() * 0.16, 0.7 + Math.random() * 0.6, 6, 0, 1);
    }
  }

  burst(x: number, y: number, z: number, color: number): void {
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - u * u) * 11;
      this.emit(x, y, z, Math.cos(a) * r, u * 11, Math.sin(a) * r, color, 0.9, 1.5 + Math.random() * 0.8, 4, -0.2, 1);
    }
  }

  /** Powder thrown up by runners: a low cloud, and bright crumbs that fall straight back. */
  snowSpray(x: number, y: number, z: number, yaw: number, power: number): void {
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1;
      const out = side * power * (0.3 + Math.random() * 0.9);
      const back = -1 - Math.random() * 1.5;
      const px = x + c * 0.38 * side + s * (Math.random() - 0.5) * 1.6;
      const pz = z - s * 0.38 * side + c * (Math.random() - 0.5) * 1.6;
      if (i < 2) this.emit(px, y + 0.08, pz, s * back + c * out * 0.6, 0.35 + Math.random() * power * 0.35, c * back - s * out * 0.6, 0xf4f6ff, 0.22 + Math.random() * 0.3, 0.5 + Math.random() * 0.4, 0.8, 0.9, 0.12);
      else this.emit(px, y + 0.06, pz, s * back + c * out * 1.5, 0.9 + Math.random() * power * 1.1, c * back - s * out * 1.5, 0xf8faff, 0.035 + Math.random() * 0.05, 0.55, 8, 0, 0.95);
    }
  }

  puff(x: number, y: number, z: number, color = 0xf4f6ff, count = 8): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      this.emit(x, y, z, Math.cos(a) * 1.8, 0.6 + Math.random() * 1.6, Math.sin(a) * 1.8, color, 0.36, 0.6, 3, 1, 0.7);
    }
  }

  breath(x: number, y: number, z: number, yaw: number): void {
    this.emit(x, y, z, Math.sin(yaw) * 0.5, 0.3, Math.cos(yaw) * 0.5, 0xffffff, 0.28, 1.3, -0.1, 0.8, 0.34);
  }

  /** At forty below, smoke and steam climb straight up and then hang there. */
  plume(x: number, y: number, z: number, wide = 0.3, color = 0xf0eaf0): void {
    this.emit(x + (Math.random() - 0.5) * wide, y, z + (Math.random() - 0.5) * wide, 0.12, 1.5, 0.05, color, 0.55 + wide * 0.5, 6.5, 0, 0.62, 0.34);
  }

  /** Snow torn along by the wind, close enough to feel. */
  drift(x: number, y: number, z: number, wind: number): void {
    const low = Math.random() < 0.6;
    const px = x - 9 * Math.sign(wind) + (Math.random() - 0.5) * 16;
    const pz = z + (Math.random() - 0.5) * 26;
    if (low) this.emit(px, heightAt(px, pz) + 0.25 + Math.random() * 0.5, pz, wind * (0.8 + Math.random() * 0.5), 0.1, 1.5, 0xf4f6ff, 1.1 + Math.random() * 1.4, 1.5, 0, 0.9, 0.2);
    else this.emit(px, y + Math.random() * 6, pz, wind * (1 + Math.random() * 0.6), -0.8, 1.5, 0xffffff, 0.05 + Math.random() * 0.05, 1.5, 0, 0, 0.95);
  }

  update(dt: number): void {
    for (let i = 0; i < this.max; i++) {
      const n = i * 5;
      if (this.info[n] <= 0) continue;
      this.info[n] -= dt;
      const left = Math.max(0, this.info[n] / this.info[n + 1]);
      const p = i * 3;
      this.vel[p + 1] -= this.info[n + 2] * dt;
      this.pos[p] += this.vel[p] * dt;
      this.pos[p + 1] += this.vel[p + 1] * dt;
      this.pos[p + 2] += this.vel[p + 2] * dt;
      this.size[i] = Math.max(0, this.size[i] + this.info[n + 3] * dt);
      this.tint[i * 4 + 3] = left <= 0 ? 0 : this.info[n + 4] * Math.min(1, left * 1.6);
    }
    for (const k of ['position', 'tint', 'size']) this.points.geometry.attributes[k].needsUpdate = true;
  }
}

/** Diamond dust: ice crystals that fall out of clear air at forty below. Runs entirely on the GPU. */
export function makeDiamondDust(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const n = 1100;
  const pos = new Float32Array(n * 3).map(() => Math.random() * 44);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uScale: { value: 700 } },
    vertexShader: `
      uniform float uTime, uScale; uniform vec3 uEye; varying float vA;
      void main(){
        vec3 p = position; float s = fract(position.x*7.13);
        p.y -= uTime*(.35+s*.55); p.x += sin(uTime*.4+s*40.)*.9; p.z += cos(uTime*.33+s*30.)*.9;
        p = mod(p-uEye, 44.) - 22. + uEye;
        vec4 mv = viewMatrix*vec4(p,1.);
        vA = (.25+.75*pow(abs(sin(uTime*(1.4+s*3.)+s*80.)),6.)) * smoothstep(22.,13.,length(p-uEye));
        gl_PointSize = (.045+s*.05)*uScale/max(.8,-mv.z); gl_Position = projectionMatrix*mv;
      }`,
    fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; gl_FragColor=vec4(1.,.99,.96, vA*(1.-d*d)*.85); }`,
  }));
  points.frustumCulled = false;
  return points;
}

/** Soft light around every lamp and window in town, drawn together. */
export class Halos {
  private readonly list: number[] = [];
  mesh: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;

  add(x: number, y: number, z: number, size: number, color = 0xffb765): number {
    const c = new THREE.Color(color);
    this.list.push(x, y, z, size, c.r, c.g, c.b);
    return this.list.length / 7 - 1;
  }

  get lamps(): Array<{ x: number; y: number; z: number; size: number; r: number; g: number; b: number }> {
    return Array.from({ length: this.list.length / 7 }, (_, i) => {
      const [x, y, z, size, r, g, b] = this.list.slice(i * 7, i * 7 + 7);
      return { x, y, z, size, r, g, b };
    });
  }

  build(): THREE.Points {
    const n = this.list.length / 7;
    const pick = (from: number, count: number) => Float32Array.from({ length: n * count }, (_, i) => this.list[Math.floor(i / count) * 7 + from + (i % count)]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pick(0, 3), 3));
    geo.setAttribute('size', new THREE.BufferAttribute(pick(3, 1), 1));
    geo.setAttribute('tint', new THREE.BufferAttribute(pick(4, 3), 3));
    this.mesh = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 700 }, uLevel: { value: 1 }, uFog: { value: 0.01 } },
      vertexShader: `attribute float size; attribute vec3 tint; varying vec3 vT; uniform float uScale, uFog;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); float d=-mv.z; vT = tint*exp(-pow(d*uFog*.8,2.)); gl_PointSize=min(420., size*uScale/max(1.5,d)); mv.xyz *= 1.-.6/max(2.,d); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vT; uniform float uLevel; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-d),2.4); gl_FragColor=vec4(vT*a*uLevel*.75,1.); }`,
    }));
    this.mesh.frustumCulled = false;
    return this.mesh;
  }

  /** Switch one halo on or off (or resize it) after the cloud is built. */
  set(index: number, size: number): void {
    const attr = this.mesh?.geometry.attributes.size as THREE.BufferAttribute | undefined;
    if (!attr) return;
    attr.setX(index, size);
    attr.needsUpdate = true;
  }
}

/** Prints pressed into the snow: shaded on the side nearest the sun, lit on the far lip. */
function printMaterial(): THREE.Material {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, env);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vP, vSize; varying vec3 vWP; varying vec2 vRight;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vP = position.xz*2.; vSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)); vRight = normalize(instanceMatrix[0].xz+1e-5); vWP = (instanceMatrix*vec4(position,1.)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vP, vSize; varying vec3 vWP; varying vec2 vRight;\n${ENV_GLSL}`)
      .replace('#include <opaque_fragment>', `
        vec2 half_ = vSize*.5; vec2 p = vP*half_;
        float wob = (texture2D(uNoise, vWP.xz*1.7).b-.5)*min(half_.x,half_.y)*.5;
        float rad = min(half_.x, half_.y)*.8;
        // Runner marks butt up against the next one, so only boot prints get round ends
        float longer = step(.9, vSize.y);
        float d = mix(length(max(abs(p)-half_+rad, 0.))-rad*.72, abs(p.x)-half_.x*.62, longer) + wob;
        float w = min(half_.x,half_.y);
        float inside = smoothstep(w*.12, -w*.30, d);
        float lip = smoothstep(w*.0, w*.16, d)*smoothstep(w*.42, w*.18, d);
        vec2 fwd = vec2(-vRight.y, vRight.x);
        vec2 sun = normalize(uSunDir.xz+1e-4); sun = vec2(dot(sun,vRight), dot(sun,fwd));
        vec2 lean = p/max(half_,vec2(.01)); lean.y *= 1.-longer;
        float side = dot(lean/max(.35,length(lean)), sun);
        float ends = mix(1., clamp((1.-abs(vP.y))*2., 0., 1.), longer);
        float fade = smoothstep(46., 26., distance(cameraPosition, vWP));
        vec3 dark = uSkyTop*.16 + vec3(.03,.045,.09); vec3 light = uSunCol*.55 + uSkyLow*.6;
        float a = inside*(.42+.20*side) + lip*.16;
        gl_FragColor = vec4(mix(dark, light, clamp(lip*(1.-inside) + inside*max(0.,-side)*.45, 0., 1.)), clamp(a,0.,1.)*fade*ends);`)
      .replace('#include <fog_fragment>', ENV_FOG('vWP'));
  };
  return mat;
}

/** Boot prints and runner tracks: a ring buffer of decals laid on the terrain. */
export class Tracks {
  readonly mesh: THREE.InstancedMesh;
  private next = 0;
  private readonly max = 700;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly tilt = new THREE.Quaternion();
  private readonly n = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor() {
    this.mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      printMaterial(),
      this.max,
    );
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, this.m);
    this.mesh.frustumCulled = false;
  }

  stamp(x: number, z: number, yaw: number, w: number, l: number): void {
    const e = 0.5;
    this.n.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
    this.tilt.setFromUnitVectors(this.up, this.n);
    this.q.setFromAxisAngle(this.up, yaw).premultiply(this.tilt);
    this.m.compose(new THREE.Vector3(x, heightAt(x, z) + 0.05, z), this.q, new THREE.Vector3(w, 1, l));
    this.mesh.setMatrixAt(this.next, this.m);
    this.next = (this.next + 1) % this.max;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Fire: a few crossing sheets of flame that always face you, licking upward and tearing off at the tips. */
export function makeFlames(spots: ReadonlyArray<{ x: number; y: number; z: number; size: number }>): THREE.Mesh {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aSpot', new THREE.InstancedBufferAttribute(Float32Array.from(spots.flatMap((s) => [s.x, s.y, s.z, s.size])), 4));
  geo.instanceCount = spots.length;
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...env },
    vertexShader: `attribute vec4 aSpot; varying vec2 vU; varying float vS;
      void main(){ vec3 e = cameraPosition-aSpot.xyz; e.y=0.; e=normalize(e); vec3 r = vec3(e.z,0.,-e.x);
        vU = position.xy+vec2(.5,0.); vS = fract(aSpot.x*.37+aSpot.z*.11);
        gl_Position = projectionMatrix*viewMatrix*vec4(aSpot.xyz + r*position.x*aSpot.w*.95 + vec3(0.,position.y*aSpot.w*1.25,0.) + e*.12, 1.); }`,
    fragmentShader: `varying vec2 vU; varying float vS; uniform sampler2D uNoise; uniform float uTime;
      float tongue(vec2 p, float s, float w, float h){
        float t = uTime*1.0+s*17.;
        float sway = (texture2D(uNoise, vec2(s*3.1, p.y*.16-t*.33)).b-.5)*.55*p.y + (texture2D(uNoise, vec2(p.x*.25+s, p.y*.5-t*.62)).b-.5)*.34*smoothstep(0.,.5,p.y);
        float x = abs(p.x+sway);
        float hh = h*(.78+.34*texture2D(uNoise, vec2(s*1.7, t*.21)).b);
        float y = clamp(p.y/hh,0.,1.);
        float wide = w*sqrt(max(0.,1.-y))*(.75+.8*y*(1.-y)*2.);
        return smoothstep(wide, wide*.15, x)*step(p.y,hh);
      }
      void main(){
        vec2 p = vec2(vU.x-.5, vU.y);
        float a = tongue(p, vS, .27, .92), b = tongue(p-vec2(.10,0.), vS+.31, .17, .66), c = tongue(p+vec2(.12,0.), vS+.67, .16, .60);
        float body = max(a, max(b,c)*.9);
        float tear = texture2D(uNoise, vec2(p.x*.9+vS, p.y*.75-uTime*.8)).b;
        body *= smoothstep(.05,.45, tear + 1.05-p.y*1.35);
        float hot = body*(1.15-p.y*1.05);
        vec3 col = mix(vec3(.75,.10,.015), vec3(1.6,.50,.07), smoothstep(.08,.45,hot));
        col = mix(col, vec3(2.3,1.45,.55), smoothstep(.45,.95,hot));
        gl_FragColor = vec4(col*body*smoothstep(0.,.06,p.y), 1.);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}
