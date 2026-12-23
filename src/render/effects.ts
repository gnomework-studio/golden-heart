import * as THREE from 'three';
import { heightAt } from '../world/geography';

const POINT_VERTEX = `
  attribute vec4 tint; attribute float size; varying vec4 vTint; uniform float uScale;
  void main(){ vTint = tint; vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = size * uScale / max(.5,-mv.z); gl_Position = projectionMatrix * mv; }`;
const POINT_FRAGMENT = `
  varying vec4 vTint; void main(){ float d = length(gl_PointCoord-.5)*2.; if (d>1.) discard; gl_FragColor = vec4(vTint.rgb, vTint.a*smoothstep(1.,.35,d)); }`;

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
      uniforms: { uScale: { value: 700 } }, vertexShader: POINT_VERTEX, fragmentShader: POINT_FRAGMENT, transparent: true, depthWrite: false,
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

  snowSpray(x: number, y: number, z: number, yaw: number, power: number): void {
    for (let i = 0; i < 3; i++) {
      const side = i % 2 ? 1 : -1;
      this.emit(
        x + Math.cos(yaw) * 0.4 * side, y + 0.12, z - Math.sin(yaw) * 0.4 * side,
        -Math.sin(yaw) * 1.5 + Math.cos(yaw) * side * power * (0.6 + Math.random()), 0.8 + Math.random() * power, -Math.cos(yaw) * 1.5 - Math.sin(yaw) * side * power * (0.6 + Math.random()),
        0xf4f6ff, 0.22 + Math.random() * 0.22, 0.45, 5, 0.9, 0.16,
      );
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
    this.emit(x + (Math.random() - 0.5) * wide, y, z + (Math.random() - 0.5) * wide, 0.12, 1.5, 0.05, color, 0.8 + wide * 0.5, 5.5, 0, 0.75, 0.24);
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
      new THREE.MeshBasicMaterial({ color: 0x6f7fb0, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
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
