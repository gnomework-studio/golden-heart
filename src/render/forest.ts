import * as THREE from 'three';
import { makeSpecies, makeTuft, paintFoliage, type Species } from '../art/foliage';
import { HALF, PLACE_LIST, heightAt, landHeight, riverDistance, rng, surfaceAt, trailDistance, type Tree } from '../world/geography';
import { TREK, iceDist, lateral, lineX, trekHeight, trekLand, trekSurface } from '../world/trek';
import { ENV_FOG, ENV_GLSL, env } from './env';

/** Real branches up close, flat portraits of the same trees beyond. They swap through a slow dissolve. */
const NEAR = 46;
const FAR = 51;
const VIEWS = 3;
const COLS = 8;
const ROWS = 2;

const VIS = `
  float h1(vec3 p){ return fract(sin(dot(p.xz, vec2(12.9898,78.233)))*43758.5453); }`;

/** Shared look: snow-lit needles and rime, with low sun glowing through frosted twigs. */
function foliageMaterial(map: THREE.Texture, far: boolean): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, vertexColors: !far, alphaToCoverage: true });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, env);
    let v = shader.vertexShader.replace('#include <common>', `#include <common>
      varying float vVis, vTone, vSnow; varying vec3 vWP; varying vec2 vSize; ${VIS}
      ${far ? 'attribute vec4 aSpot; attribute vec4 aLook;' : ''}`);
    if (far) {
      v = v
        .replace('#include <beginnormal_vertex>', `
          vec3 toEye = cameraPosition - aSpot.xyz; toEye.y = 0.; toEye = normalize(toEye);
          vec3 rightW = vec3(toEye.z, 0., -toEye.x);
          vec3 objectNormal = normalize(toEye*.55 + rightW*position.x*1.5*abs(aLook.w) + vec3(0.,.55,0.));`)
        .replace('#include <begin_vertex>', `
          float tall = aLook.y, wide = aLook.z;
          vec3 transformed = aSpot.xyz + rightW*position.x*wide*sign(aLook.w) + vec3(0., (position.y*tall-.25)*1., 0.)*1.;
          float d = distance(cameraPosition.xz, aSpot.xz);
          vVis = smoothstep(${NEAR.toFixed(1)}, ${((NEAR + FAR) / 2).toFixed(1)}, d);
          if (vVis <= 0.) transformed = vec3(0., -999., 0.);
          vTone = h1(aSpot.xyz); vWP = transformed; vSnow = aSpot.w;`)
        .replace('#include <uv_vertex>', `
          vec2 tile = vec2(mod(aLook.x, ${COLS}.), floor(aLook.x/${COLS}.));
          vMapUv = (tile + vec2(position.x+.5, position.y)*.98+.01) / vec2(${COLS}., ${ROWS}.);`);
    } else {
      v = v.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz;
        vVis = 1.-smoothstep(${((NEAR + FAR) / 2).toFixed(1)}, ${FAR.toFixed(1)}, distance(cameraPosition.xz, root.xz));
        vTone = h1(root); vSnow = 1.; vWP = (instanceMatrix*vec4(position,1.)).xyz;`);
    }
    shader.vertexShader = v;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vVis, vTone, vSnow; varying vec3 vWP;\n${ENV_GLSL}`)
      .replace('#include <clipping_planes_fragment>', `
        float n0 = ign();
        if (vVis < .02 || (uHash > .5 && n0 > vVis)) discard;`)
      .replace('#include <map_fragment>', `
        vec4 tex = texture2D(map, vMapUv);
        float cover = tex.a;
        vec3 leaf = pow(tex.rgb/max(tex.a,.02), vec3(2.2));
        vec2 dx = dFdx(vMapUv*${far ? '1024.' : '1024.'}), dy = dFdy(vMapUv*1024.);
        float lod = max(0., .5*log2(max(dot(dx,dx), dot(dy,dy))));
        cover *= 1.+lod*${far ? '.05' : '.3'};
        ${far ? 'cover = smoothstep(.10,.70,cover);' : 'cover = clamp((cover-.42)/max(fwidth(cover),.06)+.5, 0., 1.);'}
        ${far ? '' : `// Anything between the camera and you thins out instead of filling the screen.
        cover *= max(smoothstep(8., 9.5, vViewPosition.z), smoothstep(1.5, 2.3, length(vViewPosition.xy)) * smoothstep(2.5, 4.2, vViewPosition.z));
        // A spray seen edge-on is a line, not a leaf
        vec3 face = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        cover *= smoothstep(.04, .22, abs(dot(face, normalize(vViewPosition))));`}
        if (uHash < .5) cover *= vVis;
        if (cover < .04 || (uHash > .5 && cover < ${far ? '.42' : '.3+.4*fract(n0*7.13+.37)'})) discard;
        diffuseColor.rgb *= leaf*(.80+.36*vTone);
        diffuseColor.a = cover;`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;')
      .replace('#include <fog_fragment>', ENV_FOG('vWP'))
      .replace('#include <emissivemap_fragment>', `
        // Rime scatters light forward: looking toward the sun, every twig lights up at the rim.
        vec3 vd = normalize(vWP - cameraPosition);
        float thru = pow(max(0., dot(vd, normalize(uSunDir))), 5.);
        float pale = smoothstep(.22,.7, dot(leaf, vec3(.333)));
        totalEmissiveRadiance += uSunCol*thru*pale*.34 + diffuseColor.rgb*uSkyTop*.06;
        ${far ? '' : `vec3 lamp = texture2D(uGlowMap, (vWP.xz-uGlowAt)/560.+.5).rgb; totalEmissiveRadiance += diffuseColor.rgb*lamp*lamp*4.*uLamps*.5;`}`);
  };
  return mat;
}

/** What grows where: the far hills, and the willow and grass near the trails. */
interface Land {
  hills: number;
  hill: (r: () => number) => { x: number; y: number; z: number } | null;
  /** A likely spot for a bush, with the odds of one growing there. */
  bush: (r: () => number, kind: 'shrub' | 'grass') => { x: number; y: number; z: number; likely: number } | null;
}

export const VALLEY: Land = {
  hills: 15000,
  hill: (r) => {
    const out = HALF - 10 + 330 * r() ** 1.55;
    const along = (r() * 2 - 1) * out;
    const [x, z] = r() < 0.5 ? [along, r() < 0.5 ? out : -out] : [r() < 0.5 ? out : -out, along];
    return riverDistance(x, z) < 17 ? null : { x, y: landHeight(x, z), z };
  },
  bush: (r, kind) => {
    const x = (r() - 0.5) * (HALF * 2 - 24);
    const z = (r() - 0.5) * (HALF * 2 - 24);
    const bank = riverDistance(x, z);
    const trail = trailDistance(x, z);
    if (bank < 13.5 || trail < 4.2 || surfaceAt(x, z) !== 'snow') return null;
    if (PLACE_LIST.some((p) => Math.hypot(x - p.x, z - p.z) < p.r * (kind === 'grass' ? 0.8 : 1))) return null;
    const y = heightAt(x, z);
    return y > 30 ? null : { x, y, z, likely: Math.max(bank < 24 ? 1 : 0, trail < 9 ? 0.6 : 0, 0.16) };
  },
};

export const TRAIL: Land = {
  hills: 17000,
  hill: (r) => {
    const ends = r() < 0.12;
    const t = ends ? (r() < 0.5 ? -40 - r() * 330 : TREK.len + 40 + r() * 330) : -40 + r() * (TREK.len + 80);
    const x = lineX(t) + (r() < 0.5 ? -1 : 1) * (ends ? r() * 300 : TREK.strip - 4 + 400 * r() ** 1.5);
    const y = trekLand(x, -t);
    return iceDist(x, -t) < 5 || (y > 24 && r() < 0.8) ? null : { x, y, z: -t };
  },
  bush: (r) => {
    const t = r() * TREK.len;
    const x = lineX(t) + (r() - 0.5) * 130;
    const trail = Math.abs(lateral(x, -t));
    if (trail < 4 || iceDist(x, -t) < 0 || trekSurface(x, -t) !== 'snow') return null;
    return { x, y: trekHeight(x, -t), z: -t, likely: Math.max(iceDist(x, -t) < 22 ? 1 : 0, trail < 11 ? 0.7 : 0, 0.14) };
  },
};

/** Trees are drawn and photographed once, however many forests use them. */
const shared: { species?: Species[]; sheet?: THREE.CanvasTexture; portraits?: THREE.WebGLRenderTarget } = {};

export class Forest {
  readonly group = new THREE.Group();
  private readonly species: Species[] = (shared.species ??= makeSpecies());
  private readonly near: THREE.InstancedMesh[];
  private readonly cells = new Map<string, number[]>();
  private readonly matrices: Float32Array;
  private readonly kinds: Uint8Array;
  private readonly spots: Float32Array;
  private readonly sheet: THREE.CanvasTexture;
  private readonly farMesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshLambertMaterial>;
  private readonly last = new THREE.Vector2(1e9, 1e9);

  constructor(trees: readonly Tree[], private readonly land: Land = VALLEY) {
    this.sheet = shared.sheet ??= new THREE.CanvasTexture(paintFoliage());
    this.sheet.premultiplyAlpha = true;
    this.sheet.colorSpace = THREE.NoColorSpace;
    this.sheet.anisotropy = 4;
    const look = foliageMaterial(this.sheet, false);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.sheet, alphaTest: 0.4, side: THREE.DoubleSide });

    // --- where everything stands
    this.kinds = new Uint8Array(trees.length);
    this.matrices = new Float32Array(trees.length * 16);
    this.spots = new Float32Array(trees.length * 2);
    const spot: number[] = [];
    const shape: number[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    trees.forEach((t, i) => {
      const pick = Math.floor((t.rot * 7.77) % 1 * 10);
      const kind = t.kind === 'spruce' ? (pick < 4 ? 0 : pick < 8 ? 1 : 2) : pick < 5 ? 3 : 4;
      this.kinds[i] = kind;
      q.setFromEuler(new THREE.Euler(t.lean, t.rot, t.lean * 0.6));
      const tall = t.scale * (0.92 + ((t.rot * 3.1) % 1) * 0.3);
      m.compose(new THREE.Vector3(t.x, t.y - 0.1, t.z), q, new THREE.Vector3(t.scale, tall, t.scale));
      m.toArray(this.matrices, i * 16);
      this.spots.set([t.x, t.z], i * 2);
      const key = `${Math.floor(t.x / 16)},${Math.floor(t.z / 16)}`;
      (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(i);
      this.addPortrait(spot, shape, t.x, t.y - 0.1, t.z, kind, t.scale, tall, t.rot);
    });
    // The hills beyond the map are wooded too, right up to where the haze takes them.
    const r = rng(77);
    for (let i = 0; i < land.hills; i++) {
      const at = land.hill(r);
      if (!at) continue;
      const { x, y, z } = at;
      const grove = Math.sin(x * 0.021 + 2) + Math.cos(z * 0.024) + r() * 1.5;
      const kind = grove > 1.25 ? (r() < 0.5 ? 3 : 4) : r() < 0.45 ? 0 : r() < 0.8 ? 1 : 2;
      const s = 0.8 + r() * 0.8;
      this.addPortrait(spot, shape, x, y - 0.2, z, kind, s, s * (0.95 + r() * 0.35), r() * 9);
    }

    const room = 130;
    this.near = this.species.map((s) => {
      const mesh = new THREE.InstancedMesh(s.geometry, look, room);
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.customDepthMaterial = depth;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      return mesh;
    });

    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    quad.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    quad.setAttribute('aSpot', new THREE.InstancedBufferAttribute(new Float32Array(spot), 4));
    quad.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(shape), 4));
    quad.instanceCount = spot.length / 4;
    this.farMesh = new THREE.Mesh(quad, foliageMaterial(this.sheet, true));
    this.farMesh.frustumCulled = false;
    this.group.add(this.farMesh);
    this.undergrowth(look, r);
  }

  /** Lets go of everything but the trees themselves, which every forest shares. */
  dispose(): void {
    for (const o of this.group.children) {
      const m = o as THREE.Mesh;
      if (!this.species.some((s) => s.geometry === m.geometry)) m.geometry.dispose();
      if (m instanceof THREE.InstancedMesh) m.dispose();
      (m.material as THREE.Material).dispose();
      m.customDepthMaterial?.dispose();
    }
  }

  private addPortrait(spot: number[], shape: number[], x: number, y: number, z: number, kind: number, wide: number, tall: number, rot: number): void {
    const s = this.species[kind];
    spot.push(x, y, z, 1);
    shape.push(kind * VIEWS + (Math.floor(rot * 10) % VIEWS), s.tall * tall, s.wide * wide, Math.floor(rot * 23) % 2 ? 1 : -1);
  }

  /** Willow and dead grass poking through, thickest along the banks and the edges of trails. */
  private undergrowth(look: THREE.Material, r: () => number): void {
    for (const [kind, want] of [['shrub', 900], ['grass', 1500]] as const) {
      const list: THREE.Matrix4[] = [];
      for (let i = 0; i < want * 14 && list.length < want; i++) {
        const at = this.land.bush(r, kind);
        if (!at || r() > at.likely) continue;
        const { x, y, z } = at;
        const s = 0.6 + r() * 0.75;
        list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.03, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6, 0)), new THREE.Vector3(s, s, s)));
      }
      // In blocks, so what's behind you costs nothing
      const blocks = new Map<string, THREE.Matrix4[]>();
      for (const mt of list) {
        const key = `${Math.floor(mt.elements[12] / 112)},${Math.floor(mt.elements[14] / 112)}`;
        (blocks.get(key) ?? blocks.set(key, []).get(key)!).push(mt);
      }
      const geo = makeTuft(kind);
      for (const b of blocks.values()) {
        const mesh = new THREE.InstancedMesh(geo, look, b.length);
        b.forEach((mt, i) => mesh.setMatrixAt(i, mt));
        mesh.computeBoundingSphere();
        this.group.add(mesh);
      }
    }
  }

  /** Take the portraits: every species from three sides, on one sheet. */
  private pose(renderer: THREE.WebGLRenderer): void {
    const w = 2048;
    const h = 1024;
    const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2 });
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, alphaToCoverage: true,
      uniforms: { map: { value: this.sheet } },
      vertexShader: 'varying vec2 vU; varying vec3 vC; attribute vec3 color; void main(){ vU=uv; vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D map; varying vec2 vU; varying vec3 vC;
        void main(){ vec4 t=texture2D(map,vU); float a=clamp((t.a-.35)/max(fwidth(t.a),.05)+.5,0.,1.); if(a<.05) discard;
          gl_FragColor=vec4(pow(vC,vec3(.4545))*t.rgb/max(t.a,.02)*a, a); }`,
    });
    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera();
    const keep = { target: renderer.getRenderTarget(), auto: renderer.autoClear, color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.autoClear = false;
    this.species.forEach((s, i) => {
      const mesh = new THREE.Mesh(s.geometry, mat);
      scene.add(mesh);
      for (let v = 0; v < VIEWS; v++) {
        const tile = i * VIEWS + v;
        const a = (v / VIEWS) * Math.PI * 2;
        cam.left = -s.wide / 2;
        cam.right = s.wide / 2;
        cam.bottom = 0;
        cam.top = s.tall;
        cam.near = 0.1;
        cam.far = 60;
        cam.position.set(Math.sin(a) * 30, 0, Math.cos(a) * 30);
        cam.lookAt(0, 0, 0);
        cam.updateProjectionMatrix();
        rt.viewport.set((tile % COLS) * (w / COLS), Math.floor(tile / COLS) * (h / ROWS), w / COLS, h / ROWS);
        renderer.setRenderTarget(rt);
        renderer.render(scene, cam);
      }
      scene.remove(mesh);
    });
    rt.viewport.set(0, 0, w, h);
    renderer.setRenderTarget(keep.target);
    renderer.setClearColor(keep.color, keep.alpha);
    renderer.autoClear = keep.auto;
    mat.dispose();
    shared.portraits = rt;
  }

  update(renderer: THREE.WebGLRenderer, eye: THREE.Vector3): void {
    if (!shared.portraits) this.pose(renderer);
    this.farMesh.material.map = shared.portraits!.texture;
    if (Math.hypot(eye.x - this.last.x, eye.z - this.last.y) < 1.5) return;
    this.last.set(eye.x, eye.z);
    const R = FAR + 1.6;
    const n = this.near.map(() => 0);
    for (let cx = Math.floor((eye.x - R) / 16); cx <= Math.floor((eye.x + R) / 16); cx++) {
      for (let cz = Math.floor((eye.z - R) / 16); cz <= Math.floor((eye.z + R) / 16); cz++) {
        for (const i of this.cells.get(`${cx},${cz}`) ?? []) {
          if ((this.spots[i * 2] - eye.x) ** 2 + (this.spots[i * 2 + 1] - eye.z) ** 2 > R * R) continue;
          const k = this.kinds[i];
          if (n[k] >= this.near[k].instanceMatrix.count) continue;
          (this.near[k].instanceMatrix.array as Float32Array).set(this.matrices.subarray(i * 16, i * 16 + 16), n[k]++ * 16);
        }
      }
    }
    this.near.forEach((mesh, k) => { mesh.count = n[k]; mesh.instanceMatrix.needsUpdate = true; });
  }
}
