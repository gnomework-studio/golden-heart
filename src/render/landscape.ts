import * as THREE from 'three';
import { HALF, ICE_LEVEL, WORLD_SIZE, heightAt, riverDistance, surfaceAt, trailDistance, PLACES, type Tree } from '../world/geography';
import { Kit, materials } from '../art/kit';

/** R = packed trail, G = ice, sampled smoothly so paths have clean edges at any mesh density. */
function groundMask(): THREE.DataTexture {
  const n = 640;
  const data = new Uint8Array(n * n * 4);
  const plaza = PLACES.plaza;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * WORLD_SIZE;
      const z = ((j + 0.5) / n - 0.5) * WORLD_SIZE;
      const o = (j * n + i) * 4;
      const wobble = Math.sin(x * 0.6) * Math.cos(z * 0.5) * 0.5;
      const trail = Math.max(0, Math.min(1, 1 - (trailDistance(x, z) + wobble - 2.2) / 2));
      const paved = Math.max(0, Math.min(1, (15 - Math.hypot(x - plaza.x, z - plaza.z)) / 2));
      const ice = surfaceAt(x, z) === 'ice' ? 1 : Math.max(0, Math.min(1, (13.2 - riverDistance(x, z)) / 2.4));
      data[o] = Math.max(trail, paved) * 255;
      data[o + 1] = ice * 255;
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function makeTerrain(): THREE.Mesh {
  const seg = 230;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMask = { value: groundMask() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW;
        uniform sampler2D uMask;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
        float cracks(vec2 p){ float n = vnoise(p*.16)*1.3 + vnoise(p*.42)*.45; return smoothstep(.035, .0, abs(fract(n*2.2)-.5)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 mask = texture2D(uMask, vW.xz / ${WORLD_SIZE.toFixed(1)} + .5);
        float drift = vnoise(vW.xz*vec2(.35,.9)) * .6 + vnoise(vW.xz*2.1) * .4;
        vec3 snow = mix(vec3(.80,.85,.95), vec3(.97,.97,1.), drift);
        vec3 trail = mix(vec3(.60,.63,.74), vec3(.72,.74,.82), vnoise(vW.xz*vec2(3.1,2.3)));
        vec3 iceC = mix(vec3(.20,.44,.56), vec3(.36,.62,.72), vnoise(vW.xz*.22));
        iceC = mix(iceC, vec3(.86,.95,1.), cracks(vW.xz) * .6);
        iceC = mix(iceC, snow, smoothstep(.56,.8, vnoise(vW.xz*vec2(.07,.17)+9.)) * .75);
        diffuseColor.rgb = mix(mix(snow, trail, mask.r*.8), iceC, mask.g);
        // Hoarfrost glitter: each grain only flashes from its own narrow angle.
        vec2 cell = floor(vW.xz * 21.);
        float grain = h21(cell);
        float dotShape = smoothstep(.5, .15, length(fract(vW.xz * 21.) - .5));
        float flash = pow(max(0., sin(grain*60. + dot(normalize(cameraPosition - vW), vec3(31.,17.,23.)))), 26.);
        float glitter = step(.95, grain) * dotShape * flash * (1.-mask.g) * smoothstep(24., 5., distance(cameraPosition, vW));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .72, mask.g);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(.95,.97,1.) * glitter * .9;');
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function spruceGeometry(): THREE.BufferGeometry {
  const k = new Kit().cyl(0.09, 0.2, 2.2, 0x4a3a35, 0, -0.3, 0, undefined, 6);
  // Black spruce are narrow and scruffy, with a tuft on top like a bottle brush.
  const tiers = [[1.15, 1.7, 0.9], [0.98, 1.7, 1.9], [0.8, 1.6, 2.95], [0.6, 1.5, 3.95], [0.52, 1.35, 4.95]];
  tiers.forEach(([r, h, y], i) => {
    k.cone(r, h, i % 2 ? 0x47796c : 0x3b6a62, 0, y, 0, { ry: i * 0.7 }, 7);
    k.cone(r * 0.72, h * 0.62, 0xdfe8f4, 0, y + h * 0.42, 0, { ry: i * 0.7 + 0.3 }, 7);
  });
  return k.geometry();
}

function birchGeometry(): THREE.BufferGeometry {
  const k = new Kit().cyl(0.09, 0.17, 5.2, 0xe9e3dc, 0, -0.3, 0, undefined, 7);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.1;
    k.box(0.16, 0.06, 0.05, 0x3b3236, Math.cos(a) * 0.12, 0.5 + i * 0.52, Math.sin(a) * 0.12, { ry: -a + Math.PI / 2 });
  }
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const y = 2.1 + i * 0.27;
    const len = 1.6 - i * 0.08;
    const x = Math.cos(a) * len;
    const z = Math.sin(a) * len;
    k.bar(0, y, 0, x, y + 1.0, z, 0.035, 0xcfc4c4);
    // Twigs furred with rime, which is what gives a cold birch wood its pink-white haze.
    k.bar(x * 0.6, y + 0.6, z * 0.6, x * 1.05 + 0.3, y + 1.5, z * 0.8, 0.03, 0xf0e6ec);
    k.bar(x * 0.8, y + 0.8, z * 0.8, x * 0.9 - 0.3, y + 1.6, z * 1.2, 0.03, 0xf0e6ec);
  }
  return k.geometry();
}

/** One instanced mesh per species per map cell, so off-screen forest is culled wholesale. */
/** Trees standing between the camera and the player thin out instead of filling the screen. */
function forestMaterial(): THREE.Material {
  const mat = materials.solid.clone();
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float keep = max(smoothstep(8., 10., vViewPosition.z), smoothstep(1.6, 2.6, length(vViewPosition.xy)) * smoothstep(3., 5., vViewPosition.z));
      if (keep < fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) + .01) discard;`);
  };
  return mat;
}

export function makeForest(trees: readonly Tree[]): THREE.Group {
  const group = new THREE.Group();
  const cells = 7;
  const bins = new Map<string, Tree[]>();
  for (const t of trees) {
    const cx = Math.min(cells - 1, Math.floor(((t.x + HALF) / WORLD_SIZE) * cells));
    const cz = Math.min(cells - 1, Math.floor(((t.z + HALF) / WORLD_SIZE) * cells));
    const k = `${t.kind}${cx},${cz}`;
    (bins.get(k) ?? bins.set(k, []).get(k)!).push(t);
  }
  const shapes = { spruce: spruceGeometry(), birch: birchGeometry() };
  const bark = forestMaterial();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (const bin of bins.values()) {
    const mesh = new THREE.InstancedMesh(shapes[bin[0].kind], bark, bin.length);
    bin.forEach((t, i) => {
      q.setFromEuler(new THREE.Euler(t.lean, t.rot, t.lean * 0.6));
      m.compose(new THREE.Vector3(t.x, t.y - 0.1, t.z), q, new THREE.Vector3(t.scale, t.scale * 1.05, t.scale));
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}

/** The Alaska Range along the southern skyline, with lower hills everywhere else. */
export function makeMountains(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const seg = 150;
  const rows = [0, 0.45, 1, 0.3];
  const depth = [470, 505, 545, 590];
  const verts: THREE.Vector3[][] = rows.map((f, r) =>
    Array.from({ length: seg + 1 }, (_, i) => {
      const a = ((i % seg) / seg) * Math.PI * 2;
      const south = Math.max(0, Math.sin(a)); // +z
      const jag = Math.abs(Math.sin(a * 23)) * 0.5 + Math.abs(Math.sin(a * 41 + 1)) * 0.34 + Math.abs(Math.sin(a * 9 + 2)) * 0.5;
      const denali = Math.exp(-(((a - 2.25) / 0.11) ** 2)) * 74; // The High One, off to the southwest
      const top = 20 + jag * 10 + south ** 1.6 * (24 + jag * 42) + denali;
      return new THREE.Vector3(Math.cos(a) * depth[r], ICE_LEVEL - 14 + top * f + (r ? Math.sin(a * 67 + r) * 4 * f : 0), Math.sin(a) * depth[r]);
    }),
  );
  const pos: number[] = [];
  const col: number[] = [];
  const light = new THREE.Vector3(0.75, 0.35, -0.2).normalize();
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const lit = 0.5 + 0.5 * Math.max(0, Math.abs(n.dot(light)));
    for (const v of [a, b, c]) {
      pos.push(v.x, v.y, v.z);
      const s = lit * (0.82 + Math.min(0.18, Math.max(0, v.y) / 300));
      col.push(s, s, s);
    }
  };
  for (let r = 0; r < rows.length - 1; r++) {
    for (let i = 0; i < seg; i++) {
      tri(verts[r][i], verts[r + 1][i], verts[r][i + 1]);
      tri(verts[r][i + 1], verts[r + 1][i], verts[r + 1][i + 1]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
}
