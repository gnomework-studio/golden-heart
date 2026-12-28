import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ENV_FOG, ENV_GLSL, env } from '../render/env';

/**
 * A small modelling kit. Primitives are baked into one vertex-coloured mesh per finish, so an
 * entire building costs a draw call or two however many parts it has. Each part also says what
 * it's made of, and one shader turns that into grain, weave, fur, rust or settled snow.
 */
type Finish = 'solid' | 'glow' | 'ice';
const STUFF = { paint: 0, snow: 1, wood: 2, rock: 3, metal: 4, tin: 5, fur: 6, cloth: 7, knit: 8, skin: 9 } as const;
export type Stuff = keyof typeof STUFF;

export interface PartOptions {
  rx?: number;
  ry?: number;
  rz?: number;
  /** Let snow settle wherever a face points up. */
  snow?: boolean;
  finish?: Finish;
  sx?: number;
  sy?: number;
  sz?: number;
  /** What it's made of. Worked out from the colour when left out. */
  of?: Stuff;
  /** Hard facets, for rock and cut ice. */
  flat?: boolean;
}

export const SNOW_HEX = 0xf1f4fb;
const WOODS = new Set([0x8a5a3c, 0x6e4530, 0xa8703f, 0xb0763f, 0x8b6a54, 0x5b4a45, 0x7d5140, 0x9b5a45, 0x8a6a4a]);

function detailed(mat: THREE.MeshStandardMaterial, ice: boolean): THREE.MeshStandardMaterial {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, env);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aKind; varying vec2 vKind; varying vec3 vWP, vOP, vON;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvKind = aKind; vOP = position; vON = normal; vWP = (modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vKind; varying vec3 vWP, vOP, vON;
        ${ENV_GLSL}
        uniform mat3 normalMatrix;
        float gRim, gSnow, gRough; vec2 gS; // slope along the two face directions`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 an = abs(vON);
        vec2 fuv = an.y > max(an.x,an.z) ? vOP.xz : an.x > an.z ? vOP.zy : vOP.xy;
        vec4 n0 = texture2D(uNoise, (vOP.xz+vOP.y*.7)*.057);
        vec4 n1 = texture2D(uNoise, fuv*.42+vec2(n0.b,-n0.b)*.6), n2 = texture2D(uNoise, mat2(.8,.6,-.6,.8)*fuv*1.1+.37+vec2(-n0.b,n0.b)*.9);
        float code = floor(vKind.x+.5); bool settles = code > 15.5; int kind = int(code - (settles ? 16. : 0.));
        vec3 wn0 = inverseTransformDirection(normalize(vNormal), viewMatrix);
        gS = vec2(0.); gRim = 0.; gRough = .86;
        float far = distance(cameraPosition, vWP);
        float close = smoothstep(34., 6., far);
        ${ice ? `
          diffuseColor.rgb *= .82+.36*n1.b;
          float seam = smoothstep(.5,.62,n2.b)*smoothstep(.7,.6,n2.b);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95,.99,1.), seam*.4);
          diffuseColor.a = clamp(diffuseColor.a + seam*.25 + pow(1.-abs(dot(normalize(vNormal),normalize(vViewPosition))),2.5)*.5, 0., 1.);
          gS = (n2.xy-.5)*.5+(n1.xy-.5)*.5; gRough = .12+.25*n1.b;` : `
          vec3 base = diffuseColor.rgb;
          if (kind == 0) { base *= .88+.24*mix(n1.b,n2.b,.4); gS = (n2.xy-.5)*.16; }
          else if (kind == 1) { base *= mix(vec3(.87,.91,.98), vec3(1.02), smoothstep(.3,.7,n1.b*.6+n2.b*.4)); gS = (n1.xy-.5)*.55+(n2.xy-.5)*.28; gRough = 1.; }
          else if (kind == 2) {
            vec2 g = vKind.y > .5 ? fuv.yx : fuv;
            vec4 grain = texture2D(uNoise, vec2(g.x*.11, g.y*2.3)); vec4 fineG = texture2D(uNoise, vec2(g.x*.35, g.y*7.));
            float k = grain.b*.55+fineG.b*.45;
            base *= .62+.72*k; base = mix(base, vec3(dot(base,vec3(.34)))*vec3(1.05,1.,1.02), .25*n1.b);
            gS = vKind.y > .5 ? vec2(grain.y-.5,0.)*.9 : vec2(0.,grain.y-.5)*.9;
          }
          else if (kind == 3) {
            vec4 n3 = texture2D(uNoise, fuv*.13+.7);
            float cr = smoothstep(.09,.0,abs(n1.b-.5))*.6 + smoothstep(.06,.0,abs(n3.b-.52))*.5;
            base *= (.66+.6*n1.b)*(.8+.4*n2.b); base *= 1.-cr*.42;
            base = mix(base, vec3(.36,.37,.33), smoothstep(.62,.74,n3.b+n2.b*.12-.05)*.4);
            base = mix(base, vec3(.50,.36,.25)*.8, smoothstep(.70,.80,n1.b*.7+n2.b*.34)*.25);
            gS = (n1.xy-.5)*1.3+(n2.xy-.5)*.9;
          }
          else if (kind == 4) { base *= .84+.3*n1.b; gS = (n2.xy-.5)*.08; gRough = .46; }
          else if (kind == 5) {
            float rib = sin(fuv.x*24.);
            float streak = texture2D(uNoise, vec2(fuv.x*.9, fuv.y*.06)).b;
            base *= .86+.16*rib*close; base = mix(base, vec3(.36,.19,.12), smoothstep(.5,.72,streak*.65+n1.b*.4)*.62);
            gS = vec2(cos(fuv.x*24.)*.32*close,0.); gRough = .62;
          }
          else if (kind == 6) {
            float tuft = texture2D(uNoise, vec2(dot(vOP,vec3(2.6,.9,.4)), dot(vOP,vec3(.4,1.1,.75))*.9)).b*.6 + texture2D(uNoise, vOP.xz*vec2(6.,1.6)+vOP.y*2.).b*.4;
            base *= .66+.68*tuft; gS = (n2.xy-.5)*.55; gRim = .55; gRough = 1.;
          }
          else if (kind == 7) { float felt = texture2D(uNoise, fuv*5.3).a; base *= .90+.10*n0.b+.10*felt*close; gS = (texture2D(uNoise, fuv*3.1).xy-.5)*.16; gRim = .16; gRough = 1.; }
          else if (kind == 8) {
            float a = atan(vOP.x, vOP.z)*11.; float r = vOP.y*30.;
            float loop1 = abs(sin(a+sin(r)*.35)); base *= .66+.44*loop1*(.8+.2*sin(r*2.)); gRim = .26; gRough = 1.;
          }
          else { gRim = .12; gRough = .7; base *= .95+.1*n2.b; }
          // Snow settles on ledges, thin at first and broken at its edges.
          gSnow = settles ? smoothstep(.50,.62, wn0.y+(n1.b-.5)*.34) : kind==2 ? smoothstep(.72,1.22, wn0.y+(n2.b-.5)*.6)*.85 : (kind==3||kind==5) ? smoothstep(.80,.97, wn0.y+(n2.b-.5)*.5)*.72 : 0.;
          base = mix(base, vec3(.93,.95,1.)*(.9+.14*n1.b), gSnow);
          gRim *= 1.-gSnow; gRough = mix(gRough, 1., gSnow);
          diffuseColor.rgb = base;`}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `
        {
          vec3 an2 = abs(vON); vec3 T, B;
          if (an2.y > max(an2.x,an2.z)) { T = vec3(1.,0.,0.); B = vec3(0.,0.,1.); }
          else if (an2.x > an2.z) { T = vec3(0.,0.,1.); B = vec3(0.,1.,0.); }
          else { T = vec3(1.,0.,0.); B = vec3(0.,1.,0.); }
          vec2 sl = gS*smoothstep(60., 14., distance(cameraPosition, vWP));
          normal = normalize(normal - normalize(normalMatrix*T)*sl.x - normalize(normalMatrix*B)*sl.y);
        }`)
      .replace('#include <fog_fragment>', ENV_FOG('vWP'))
      .replace('#include <emissivemap_fragment>', `
        vec3 lamp = texture2D(uGlowMap, (vWP.xz-uGlowAt)/560.+.5).rgb; lamp *= lamp*4.*uLamps;
        vec3 wn = inverseTransformDirection(normal, viewMatrix);
        totalEmissiveRadiance += diffuseColor.rgb*lamp*(.42+.12*wn.y);
        ${ice ? `
          vec3 vd = normalize(vWP-cameraPosition); vec3 rr = reflect(vd, wn);
          vec3 sk = mix(uSkyLow,uSkyTop,pow(clamp(rr.y,0.,1.),.5)) + uSunCol*pow(max(0.,dot(rr,normalize(uSunDir))),60.)*1.5;
          totalEmissiveRadiance += sk*(.05+.8*pow(1.-max(0.,dot(-vd,wn)),4.));` : `
          if (gRim > 0.) {
            // Light catching the tips of fur and wool, strongest with the sun behind
            vec3 vd = normalize(cameraPosition-vWP); float edge = pow(1.-max(0.,dot(vd,wn)), 2.6);
            totalEmissiveRadiance += edge*gRim*(diffuseColor.rgb*.5+.12)*(uSkyTop*.5 + uSunCol*(.35+1.1*pow(max(0.,dot(-vd,normalize(uSunDir))),2.)));
          }
          if (kind == 4) { vec3 vd = normalize(vWP-cameraPosition); vec3 rr = reflect(vd,wn); totalEmissiveRadiance += mix(uSkyLow,uSkyTop,smoothstep(-.1,.6,rr.y))*(.06+.3*pow(1.-max(0.,dot(-vd,wn)),4.))*diffuseColor.rgb*1.4*(1.-gSnow); }
          if (kind == 1 || gSnow > 0.) totalEmissiveRadiance += diffuseColor.rgb*uSkyTop*.10*max(gSnow, kind==1?1.:0.);`}`);
  };
  return mat;
}

export const materials = {
  solid: detailed(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }), false),
  /** Unlit windows, bulbs and embers. Brightness above 1 feeds the bloom pass. */
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5) }),
  ice: detailed(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.72,
    emissive: 0x3fa6c9, emissiveIntensity: 0.16, depthWrite: false,
  }), true),
};

const tint = new THREE.Color();
const euler = new THREE.Euler();
const quat = new THREE.Quaternion();
const matrix = new THREE.Matrix4();
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** One ring of a loft: where it sits, half-width and half-height. */
export type Ring = readonly [x: number, y: number, z: number, w: number, h: number];
export type Paint = number | ((t: number, up: number, side: number) => number);

/** Soft bodies: rings threaded on a curve, skinned smoothly and closed at both ends. */
export function loft(rings: readonly Ring[], paint: Paint, sides = 14, steps = 3, ref = V(0, 1, 0), fuzz = 0): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(rings.map(([x, y, z]) => V(x, y, z)), false, 'centripetal');
  const n = (rings.length - 1) * steps;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const seg = rings.length - 1;
  const size = (t: number, k: 3 | 4) => {
    const f = Math.min(seg - 1e-6, t * seg);
    const i = Math.floor(f);
    const u = f - i;
    const [a, b, d, e] = [rings[Math.max(0, i - 1)][k], rings[i][k], rings[i + 1][k], rings[Math.min(seg, i + 2)][k]];
    return Math.max(0.001, 0.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u * u * u));
  };
  let seed = 9;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPoint(t);
    const dir = curve.getPoint(Math.min(1, t + 0.01)).sub(curve.getPoint(Math.max(0, t - 0.01))).normalize();
    const right = ref.clone().cross(dir).normalize();
    const up = dir.clone().cross(right).normalize();
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const f = 1 + rand() * fuzz;
      const q = p.clone().addScaledVector(right, Math.cos(a) * size(t, 3) * f).addScaledVector(up, Math.sin(a) * size(t, 4) * f);
      pos.push(q.x, q.y, q.z);
      c.setHex(typeof paint === 'number' ? paint : paint(t, Math.sin(a), Math.cos(a))).toArray(col, col.length);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k;
    const b = i * sides + ((k + 1) % sides);
    idx.push(a, b, a + sides, b, b + sides, a + sides);
  }
  for (const [at, t, flip] of [[0, 0, false], [n * sides, 1, true]] as const) {
    const p = curve.getPoint(t);
    const mid = pos.length / 3;
    pos.push(p.x, p.y, p.z);
    c.setHex(typeof paint === 'number' ? paint : paint(t, 0, 0)).toArray(col, col.length);
    for (let k = 0; k < sides; k++) idx.push(...(flip ? [mid, at + k, at + ((k + 1) % sides)] : [mid, at + ((k + 1) % sides), at + k]));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export class Kit {
  private parts: Record<Finish, THREE.BufferGeometry[]> = { solid: [], glow: [], ice: [] };
  private origin = new THREE.Matrix4();
  private jitter = 1;
  private stuff: Stuff | null = null;

  /** Everything added after this is placed relative to a spot, optionally turned to face `ry`. */
  at(x: number, y: number, z: number, ry = 0, scale = 1): this {
    this.origin.compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
      new THREE.Vector3(scale, scale, scale),
    );
    return this;
  }

  /** Make everything that follows from one material. Pass nothing to go back to guessing. */
  of(stuff: Stuff | null = null): this {
    this.stuff = stuff;
    return this;
  }

  add(source: THREE.BufferGeometry, color: number, x: number, y: number, z: number, o: PartOptions = {}): this {
    const geo = source.index ? source.toNonIndexed() : source;
    geo.deleteAttribute('uv');
    quat.setFromEuler(euler.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0));
    matrix.compose(new THREE.Vector3(x, y, z), quat, new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    const flat = o.flat || !geo.attributes.normal;
    geo.applyMatrix4(matrix).applyMatrix4(this.origin);
    if (flat) {
      geo.deleteAttribute('normal');
      geo.computeVertexNormals(); // Non-indexed, so this gives crisp facets.
    }
    const n = geo.attributes.position.count;
    const glow = o.finish === 'glow';
    if (!geo.attributes.color) {
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        if (i % 3 === 0) {
          tint.setHex(color);
          if (!glow && flat) {
            this.jitter = (this.jitter * 16807) % 2147483647;
            tint.multiplyScalar(0.95 + (this.jitter % 100) / 1000);
          }
        }
        tint.toArray(colors, i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    const guess: Stuff = color === SNOW_HEX ? 'snow' : WOODS.has(color) ? 'wood' : 'paint';
    const code = STUFF[o.of ?? this.stuff ?? guess] + (o.snow ? 16 : 0);
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    const upright = box.max.y - box.min.y > Math.max(box.max.x - box.min.x, box.max.z - box.min.z) ? 1 : 0;
    const kinds = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      kinds[i * 2] = code;
      kinds[i * 2 + 1] = upright;
    }
    geo.setAttribute('aKind', new THREE.BufferAttribute(kinds, 2));
    this.parts[o.finish ?? 'solid'].push(geo);
    return this;
  }

  /** A soft body made of rings. See `loft`. */
  soft(rings: readonly Ring[], paint: Paint, o: PartOptions & { sides?: number; steps?: number; ref?: 'x' | 'y' | 'z'; fuzz?: number } = {}): this {
    return this.add(loft(rings, paint, o.sides, o.steps, o.ref === 'z' ? V(0, 0, 1) : o.ref === 'x' ? V(1, 0, 0) : V(0, 1, 0), o.fuzz), 0xffffff, 0, 0, 0, { of: 'fur', ...o });
  }

  /** A ragged fur or knitted roll, lying flat unless turned. */
  roll(R: number, r: number, color: number, x: number, y: number, z: number, o: PartOptions = {}, fuzz = 0.5): this {
    const geo = new THREE.TorusGeometry(R, r, 7, 30).rotateX(Math.PI / 2);
    const p = geo.attributes.position;
    let seed = 5;
    const seen = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
      if (!seen.has(key)) {
        seed = (seed * 16807) % 2147483647;
        seen.set(key, 1 + ((seed / 2147483647) - 0.5) * fuzz);
      }
      const k = seen.get(key)!;
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const cx = Math.cos(a) * R;
      const cz = Math.sin(a) * R;
      p.setXYZ(i, cx + (p.getX(i) - cx) * k, p.getY(i) * k, cz + (p.getZ(i) - cz) * k);
    }
    geo.computeVertexNormals();
    return this.add(geo, color, x, y, z, { of: 'fur', ...o });
  }

  /**
   * A winter's worth of snow on a gable roof: thick, rounded at the eaves, sagging a little
   * between the rafters. Ridge along x.
   */
  roofSnow(w: number, rise: number, d: number, x: number, y: number, z: number, thick = 0.42, seed = 1): this {
    const nu = Math.max(8, Math.round(w * 1.6));
    const nv = 20;
    const pos: number[] = [];
    const idx: number[] = [];
    const wob = (u: number, v: number) => Math.sin(u * 9.1 + seed) * 0.05 + Math.sin(u * 4.3 + v * 5 + seed * 2) * 0.06 + Math.sin(v * 11 + seed) * 0.03;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1;
        const v = (j / nv) * 2 - 1;
        const eu = Math.max(0, 1 - Math.abs(u) ** (w * 2.4)) ** 0.5;
        const ev = Math.max(0, 1 - Math.abs(v) ** 14) ** 0.5;
        const roof = rise * (1 - Math.sqrt(v * v + 0.006) / Math.sqrt(1.006));
        const lip = thick * (0.96 + wob(u, v)) * eu * ev;
        pos.push(u * (w / 2) * (1 + 0.012 * ev), roof + lip - (Math.abs(v) > 0.99 ? 0.06 : 0), v * (d / 2) * (1 + 0.02 * eu * Math.sin(u * 7 + seed)));
      }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return this.add(geo, SNOW_HEX, x, y, z);
  }

  /** A weathered boulder. No two seeds alike. */
  stone(r: number, color: number, x: number, y: number, z: number, seed = 1, o: PartOptions = {}, detail = 3): this {
    const geo = new THREE.IcosahedronGeometry(1, detail);
    const p = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      let k = 1 + 0.16 * Math.sin(v.x * 2.7 + seed * 1.7) * Math.sin(v.z * 3.1 + seed) + 0.1 * Math.sin(v.y * 4.3 + v.x * 3 + seed * 2.3) + 0.05 * Math.sin(v.z * 9 + v.y * 7 + seed);
      // Broken faces: a few planes sheared off
      for (let c = 0; c < 5; c++) {
        const a = seed * 2.1 + c * 1.9;
        const e = Math.sin(seed * 1.3 + c * 2.7) * 0.8;
        const d = v.x * Math.cos(a) * Math.cos(e) + v.y * Math.sin(e) + v.z * Math.sin(a) * Math.cos(e);
        if (d > 0) k = Math.min(k, 0.82 / d);
      }
      v.multiplyScalar(r * k);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    return this.add(geo, color, x, y, z, { of: 'rock', snow: true, flat: true, ...o });
  }

  /** A slab-sided column, for tors: squared off, bedded, a little out of true. */
  slab(half: number, h: number, color: number, x: number, y: number, z: number, seed: number, snow: boolean): this {
    const rows = Math.max(3, Math.round(h / 0.34));
    const geo = new THREE.CylinderGeometry(1, 1, h, 72, rows).translate(0, h / 2, 0);
    const p = geo.attributes.position;
    // Bedding cracks at uneven heights, each running a little out of level
    const beds = Array.from({ length: Math.ceil(h / 1.5) }, (_, i) => (i + 0.35 + 0.5 * Math.abs(Math.sin(seed * 3.1 + i * 2.7))) * 1.5);
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i);
      const pz = p.getZ(i);
      const m = Math.hypot(px, pz);
      const a = Math.atan2(pz, px);
      const py = p.getY(i);
      const square = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** 0.72;
      let wob = 1 + 0.07 * Math.sin(a * 2 + seed + py * 0.35) + 0.035 * Math.sin(a * 5 + seed * 2 - py * 0.9) + 0.018 * Math.sin(py * 2.3 + a * 4 + seed) + 0.012 * Math.sin(a * 13 + py * 2.9);
      for (const b of beds) wob -= 0.11 * Math.exp(-(((py - b - 0.16 * Math.sin(a + seed + b)) / 0.13) ** 2));
      // Upright joints, where whole faces have dropped away
      for (let c = 0; c < 4; c++) { const da = Math.atan2(Math.sin(a - c * 1.7 - seed - 0.12 * Math.sin(py * 0.7 + c)), Math.cos(a - c * 1.7 - seed - 0.12 * Math.sin(py * 0.7 + c))); wob -= 0.09 * Math.exp(-((da / 0.1) ** 2)) * Math.max(0, Math.sin(py * 0.55 + c * 2.1 + seed)); }
      const top = 1 - 0.14 * Math.max(0, 1 - (h - py) / 0.3) ** 2;
      const out = m < 0.01 ? 0 : half * square * wob * top;
      p.setXYZ(i, Math.cos(a) * m * out, py, Math.sin(a) * m * out);
    }
    geo.computeVertexNormals();
    return this.add(geo, color, x, y, z, { of: 'rock', snow });
  }

  /** A solid with the given end profile (z, y), running along x. */
  prism(profile: ReadonlyArray<readonly [number, number]>, len: number, color: number, x: number, y: number, z: number, o: PartOptions = {}, round = 0): this {
    const shape = new THREE.Shape(profile.map(([pz, py]) => new THREE.Vector2(-pz, py)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: len - round * 2, bevelEnabled: round > 0, bevelSize: 0, bevelThickness: round, bevelSegments: 3, steps: Math.max(1, Math.round(len / 2)) });
    geo.translate(0, 0, -(len - round * 2) / 2).rotateY(Math.PI / 2);
    return this.add(geo, color, x, y, z, { flat: true, ...o });
  }

  /** A lit window: brightest low in the middle where the lamp is, curtained at the sides. */
  pane(w: number, h: number, x: number, y: number, z: number, ry = 0): this {
    const geo = new THREE.PlaneGeometry(w, h, 10, 6);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    const a = new THREE.Color(0xffd48c);
    const b = new THREE.Color(0xd9762c);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) / w) * 2;
      const v = p.getY(i) / h + 0.5;
      const k = Math.min(1, Math.hypot(u * 0.72, v - 0.3) * 1.05);
      c.lerpColors(a, b, k);
      if (Math.abs(u) > 0.62 + v * -0.2 && Math.abs(u) > 0.5) c.multiplyScalar(0.55).lerp(new THREE.Color(0xb03a28), 0.35);
      c.toArray(col, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return this.add(geo, 0xffffff, x, y, z, { ry, finish: 'glow' });
  }

  /** Snow banked against the foot of a wall. */
  bank(w: number, d: number, high: number, out: number, x = 0, y = 0, z = 0): this {
    const n = 56;
    const rows = 5;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const k = 1 / Math.max(Math.abs(c) / (w / 2), Math.abs(s) / (d / 2));
      const px = c * k;
      const pz = s * k;
      const hump = high * (0.72 + 0.28 * Math.sin(i * 0.9 + w) + 0.16 * Math.sin(i * 2.3));
      for (let j = 0; j < rows; j++) {
        const t = j / (rows - 1);
        const reach = out * (0.85 + 0.25 * Math.sin(i * 1.7 + d)) * t;
        pos.push(px + (px / (w / 2)) * reach - (t === 0 ? Math.sign(px) * 0.12 : 0), hump * (1 - t) ** 1.7 - t * 0.12, pz + (pz / (d / 2)) * reach);
        if (j < rows - 1) {
          const b = i * rows + j;
          const e = ((i + 1) % n) * rows + j;
          idx.push(b, e, b + 1, e, e + 1, b + 1);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return this.add(geo, SNOW_HEX, x, y, z);
  }

  /** Box, cylinder and cone sit *on* the y you pass, which keeps stacking simple. */
  box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, o?: PartOptions): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, o);
  }
  cyl(top: number, bottom: number, h: number, color: number, x = 0, y = 0, z = 0, o?: PartOptions, sides = 12): this {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, sides), color, x, y + h / 2, z, o);
  }
  cone(r: number, h: number, color: number, x = 0, y = 0, z = 0, o?: PartOptions, sides = 12): this {
    return this.add(new THREE.ConeGeometry(r, h, sides), color, x, y + h / 2, z, o);
  }
  ball(r: number, color: number, x = 0, y = 0, z = 0, o?: PartOptions, detail = 1): this {
    // Small things get away with fewer faces.
    return this.add(new THREE.IcosahedronGeometry(r, o?.flat ? detail : Math.max(1, r > 0.3 ? detail + 2 : r > 0.12 ? detail + 1 : detail)), color, x, y, z, o);
  }

  /** A gable: triangular prism with its ridge along x. */
  gable(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, o?: PartOptions): this {
    const a = [-w / 2, 0, d / 2];
    const b = [w / 2, 0, d / 2];
    const c = [w / 2, 0, -d / 2];
    const e = [-w / 2, 0, -d / 2];
    const r0 = [-w / 2, h, 0];
    const r1 = [w / 2, h, 0];
    const tris = [a, b, r1, a, r1, r0, c, e, r0, c, r0, r1, a, r0, e, b, c, r1, a, e, c, a, c, b];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
    return this.add(geo, color, x, y, z, o);
  }

  /** Straight bar between two points. */
  bar(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, color: number, o: PartOptions = {}): this {
    const a = new THREE.Vector3(ax, ay, az);
    const dir = new THREE.Vector3(bx, by, bz).sub(a);
    const geo = new THREE.CylinderGeometry(r, r, dir.length(), 6);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
    const mid = a.addScaledVector(dir, 0.5);
    return this.add(geo, color, mid.x, mid.y, mid.z, o);
  }

  geometry(finish: Finish = 'solid'): THREE.BufferGeometry {
    return mergeGeometries(this.parts[finish]);
  }

  build(shadows = true): THREE.Group {
    const group = new THREE.Group();
    for (const finish of ['solid', 'glow', 'ice'] as const) {
      if (!this.parts[finish].length) continue;
      const mesh = new THREE.Mesh(this.geometry(finish), materials[finish]);
      mesh.castShadow = shadows && finish === 'solid';
      mesh.receiveShadow = finish === 'solid';
      if (finish === 'ice') mesh.renderOrder = 1;
      group.add(mesh);
    }
    return group;
  }
}

/** Painted sign face. Each one owns a texture, so use them for places that deserve a name. */
export function signFace(title: string, sub: string, w: number, h: number, bg = '#2d5b4b', ink = '#fff3dc'): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * h) / w);
  const g = canvas.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.strokeStyle = ink;
  g.lineWidth = 6;
  g.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const fit = (text: string, size: number, y: number) => {
    let px = size;
    do g.font = `700 ${px--}px Georgia, serif`;
    while (g.measureText(text).width > canvas.width - 70);
    g.fillText(text, canvas.width / 2, y);
  };
  fit(title, canvas.height * (sub ? 0.36 : 0.5), canvas.height * (sub ? 0.4 : 0.52));
  if (sub) fit(sub, canvas.height * 0.17, canvas.height * 0.74);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
}

let contactMat: THREE.ShaderMaterial | null = null;
/** The soft dark patch where something heavy meets the snow. */
export function contact(w: number, l: number, z = 0): THREE.Mesh {
  contactMat ??= new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: 'varying vec2 vP; void main(){ vP = uv*2.-1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vP; void main(){ float k = max(0., 1.-dot(vP,vP)); gl_FragColor = vec4(.05,.07,.17, k*k*.46); }',
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), contactMat);
  mesh.position.set(0, 0.035, z);
  mesh.renderOrder = 1;
  return mesh;
}
