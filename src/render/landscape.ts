import * as THREE from 'three';
import { HALF, LAKE, PLACES, TRAILS, WORLD_SIZE, heightAt, landHeight, riverDistance, riverZ, surfaceAt, type Tree } from '../world/geography';
import type { Collision } from '../world/collision';
import { LINE_GLSL, TREK, lineX, trekHeight, trekLand } from '../world/trek';
import { ENV_FOG, ENV_GLSL, env } from './env';

const N = 800;
const toTexel = (v: number) => (v / WORLD_SIZE + 0.5) * N - 0.5;
const toWorld = (i: number) => ((i + 0.5) / N - 0.5) * WORLD_SIZE;

/** Calls back for every texel within reach of a point. */
function around(x0: number, x1: number, z0: number, z1: number, f: (x: number, z: number, o: number) => void): void {
  for (let j = Math.max(0, Math.ceil(toTexel(z0))); j <= Math.min(N - 1, Math.floor(toTexel(z1))); j++) {
    for (let i = Math.max(0, Math.ceil(toTexel(x0))); i <= Math.min(N - 1, Math.floor(toTexel(x1))); i++) f(toWorld(i), toWorld(j), (j * N + i) * 4);
  }
}

/** R = distance to the nearest trail, G = still ice, B = how much sky a spot can't see (tree wells, wall bases), A = forest floor. */
function groundMap(col: Collision, trees: readonly Tree[]): THREE.DataTexture {
  const data = new Uint8Array(N * N * 4);
  for (let o = 0; o < data.length; o += 4) data[o] = 255;
  const REACH = 7;
  for (const line of TRAILS) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1];
      const [bx, bz] = line[i];
      const dx = bx - ax;
      const dz = bz - az;
      around(Math.min(ax, bx) - REACH, Math.max(ax, bx) + REACH, Math.min(az, bz) - REACH, Math.max(az, bz) + REACH, (x, z, o) => {
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
        const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
        data[o] = Math.min(data[o], (d / REACH) * 255);
      });
    }
  }
  const plaza = PLACES.plaza;
  around(plaza.x - 18, plaza.x + 18, plaza.z - 18, plaza.z + 18, (x, z, o) => {
    data[o] = Math.min(data[o], Math.max(0, Math.min(1, (Math.hypot(x - plaza.x, z - plaza.z) - 12.5) / REACH + 0.1)) * 255);
  });
  for (const c of [LAKE, PLACES.icepark]) {
    around(c.x - 24, c.x + 24, c.z - 24, c.z + 24, (x, z, o) => {
      let hits = 0;
      for (const [ox, oz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8], [0, 0]]) if (riverDistance(x, z) > 14 && surfaceAt(x + ox, z + oz) === 'ice') hits++;
      data[o + 1] = (hits / 5) * 255;
    });
  }
  const shade = (o: number, k: number) => { data[o + 2] = 255 - (255 - data[o + 2]) * (1 - k); };
  for (const t of trees) {
    const r = (t.kind === 'spruce' ? 2.3 : 1.5) * t.scale;
    around(t.x - r, t.x + r, t.z - r, t.z + r, (x, z, o) => shade(o, (t.kind === 'spruce' ? 0.62 : 0.4) * Math.max(0, 1 - Math.hypot(x - t.x, z - t.z) / r) ** 1.4));
    around(t.x - 7, t.x + 7, t.z - 7, t.z + 7, (x, z, o) => { data[o + 3] = Math.min(255, data[o + 3] + 95 * Math.max(0, 1 - Math.hypot(x - t.x, z - t.z) / 7)); });
  }
  const seen = new Set<object>();
  col.each((b) => {
    if (seen.has(b)) return;
    seen.add(b);
    const reach = 1.7;
    around(b.minX - reach, b.maxX + reach, b.minZ - reach, b.maxZ + reach, (x, z, o) => {
      const gap = b.minY - heightAt(x, z);
      if (gap > 1.6 || b.maxY - heightAt(x, z) < 0.25) return;
      const d = Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ));
      shade(o, 0.6 * Math.max(0, 1 - d / reach) ** 1.6 * (gap > 0.3 ? 0.5 : 1));
    });
  });
  const tex = new THREE.DataTexture(data, N, N);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Metres of detailed ground before the start and past the end of the trail. */
const T_PAD = 40;

function terrainMaterial(map: THREE.Texture, trek = false): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  mat.customProgramCacheKey = () => (trek ? 'ground-trek' : 'ground-valley'); // Same function, different shader
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, env, { uMap: { value: map } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW;
        uniform sampler2D uMap;
        ${ENV_GLSL}
        ${trek ? LINE_GLSL : ''}
        vec3 gNormal; float gIce, gRough; vec3 gGlow, gSpark;
        // Distance to the nearest edge of a cracked-plate pattern.
        float plates(vec2 p){
          vec2 i = floor(p), f = fract(p); float a = 8., b = 8.;
          for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){
            vec2 g = vec2(float(x),float(y)); vec2 o = vec2(h21(i+g), h21(i+g+17.3)); float d = length(g+o*.86-f);
            if (d<a){ b=a; a=d; } else if (d<b) b=d;
          }
          return b-a;
        }`)
      .replace('#include <color_fragment>', `
        float dist = distance(cameraPosition, vW);
        ${trek ? `
        // Beside the trail everything is measured from its winding middle line.
        float tt = -vW.z, mid = lineX(tt), bend = (lineX(tt+1.)-lineX(tt-1.))*.5;
        float inside = step(abs(vW.x-mid), ${TREK.strip.toFixed(1)})*step(-${T_PAD}., tt)*step(tt, ${(TREK.len + T_PAD).toFixed(1)});
        vec4 map4 = texture2D(uMap, vec2((vW.x-mid)/${(TREK.strip * 2).toFixed(1)}+.5, (tt+${T_PAD}.)/${(TREK.len + T_PAD * 2).toFixed(1)}));
        float blow = smoothstep(${TREK.storm[0]}., ${TREK.storm[0] + 90}., tt)*(1.-smoothstep(${TREK.storm[1] - 90}., ${TREK.storm[1]}., tt));
        float trailD = mix(7., min(7., abs(vW.x-mid)/sqrt(1.+bend*bend) + blow*(.4+2.6*texture2D(uNoise, vW.xz*.021).b)), inside), occl = map4.b*inside, wood = mix(.75, map4.a, inside);
        map4.g = 0.;
        float riverD = max(0., abs(tt-${TREK.river}.-10.*sin((vW.x-${TREK.x}.)*.025))-16.);` : `
        vec4 map4 = texture2D(uMap, vW.xz / ${WORLD_SIZE.toFixed(1)} + .5);
        float inside = step(max(abs(vW.x), abs(vW.z)), ${HALF.toFixed(1)});
        float trailD = mix(7., map4.r * 7., inside), occl = map4.b * inside, wood = mix(.75, map4.a, inside);
        float rz = 18.*sin(vW.x*.016) + 10.*sin(vW.x*.037+1.);
        float slope = .288*cos(vW.x*.016) + .37*cos(vW.x*.037+1.);
        float riverD = abs(vW.z-rz)/sqrt(1.+slope*slope);`}

        vec4 nBig = texture2D(uNoise, vW.xz * vec2(.021,.034));
        vec4 nMid = texture2D(uNoise, vW.zx * vec2(.13,.085) + nBig.xy*.08);
        vec4 nFine = texture2D(uNoise, vW.xz * .55);
        // Wind-packed ripples, then the soft lumps of old footprints and clods, then grain up close.
        vec2 tilt = (nBig.xy-.5)*.34 + (nMid.xy-.5)*.62*smoothstep(130.,20.,dist) + (nFine.xy-.5)*.42*smoothstep(38.,4.,dist);

        // Trails: a sunk, groomed bed with a berm thrown up along each side.
        float edge = trailD + (nMid.b-.5)*1.1 + (nBig.b-.5)*.8;
        float bed = smoothstep(2.9, 2.0, edge);
        float berm = exp(-pow((edge-3.15)/.6, 2.));
        vec2 across = vec2(dFdx(edge), dFdy(edge));
        vec3 px = dFdx(vW), pz = dFdy(vW);
        float det = px.x*pz.z - px.z*pz.x;
        vec2 grad = abs(det) > 1e-9 ? vec2(across.x*pz.z - across.y*px.z, across.y*px.x - across.x*pz.x)/det : vec2(0.);
        grad /= max(1., length(grad));
        // Two pairs of runner grooves down the middle, softened where the drift has filled them.
        float groove = trailD + (nBig.b-.5)*.12;
        float ruts = (exp(-pow((groove-.75)/.13,2.))*(groove-.75) + exp(-pow((groove-1.35)/.16,2.))*(groove-1.35))*9.*smoothstep(.25,.6,nMid.b);
        float nearT = smoothstep(75., 18., dist) * inside;
        tilt = mix(tilt, tilt*.55, bed);
        tilt += grad * nearT * (ruts*.5*bed*smoothstep(34.,10.,dist) - (edge-3.15)*berm*.9);

        // Snow: white where it catches light, blue in the hollows, dusted with needles under the trees.
        vec3 snow = mix(vec3(.80,.865,.955), vec3(.965,.972,.985), smoothstep(.25,.75, nMid.b*.55 + nBig.b*.45));
        snow = mix(snow, vec3(.80,.83,.90), bed*(${trek ? '.72' : '.42'} + .2*nFine.b));
        snow = mix(snow, vec3(.99,.99,1.), berm*.5*nearT);
        float litter = smoothstep(.62,.86, nFine.a*.5+nMid.b*.55) * wood * smoothstep(60.,10.,dist) * (1.-bed);
        snow = mix(snow, vec3(.42,.40,.42), litter*.22);
        snow *= mix(vec3(1.), vec3(.86,.89,.95), wood*(1.-bed)*.55);

        // Ice: the river is mostly drifted over, with dark windows blown clear.
        vec4 nEdge = texture2D(uNoise, vW.xz*vec2(.95,.38)+nMid.xy*.25);
        float shore = 12.2 + (nBig.b-.5)*3.4 + (nMid.b-.5)*1.4 + (nEdge.b-.5)*.5;
        float river = smoothstep(shore+.25, shore-.25, riverD);
        float still = smoothstep(.42,.58, map4.g*inside + (nMid.b-.5)*.25);
        gIce = max(river, still);
        gRough = 1.;
        diffuseColor.rgb = snow;
        if (gIce > .003) {
          vec2 iuv = vW.xz;
          float blown = texture2D(uNoise, iuv*vec2(.0085,.0145)+.31).b*.62 + nBig.b*.24 + nMid.b*.16 + (nEdge.b-.5)*.05 + .02;
          float edgeW = max(.010, fwidth(blown)*.8);
          float bare = smoothstep(.505-edgeW,.505+edgeW, blown + still*.075);
          vec3 view = normalize(vW - cameraPosition);
          // Look down through the ice: cracks and bubbles sit at different depths, so they slide past each other.
          vec2 deep = view.xz/max(.18,-view.y);
          vec2 warp = (nMid.xy-.5)*.30 + (nFine.xy-.5)*.10;
          float c1 = plates(iuv*vec2(.085,.13) + warp*.35);
          float c2 = dist > 60. ? 1. : plates((iuv+deep*.22)*vec2(.36,.24) + warp*.5 + 5.);
          float w1 = fwidth(c1)+.004, w2 = fwidth(c2)+.006;
          float crack = (1.-smoothstep(.003+.012*nBig.a, .006+.012*nBig.a+w1*1.3, c1))*(.35+.6*smoothstep(.3,.7,nMid.b))*min(1., .02/w1+.25) + (1.-smoothstep(.008,.008+w2*1.5, c2))*.4*min(1.,.02/w2+.15);
          float veil = smoothstep(.10,.0,c1)*.12*nMid.b;
          vec2 bq = (iuv+deep*.35)*2.3; vec2 bi = floor(bq);
          float br = h21(bi+3.1);
          vec2 bo = vec2(h21(bi),h21(bi+8.))*.5+.25;
          float bub = step(.86,br)*smoothstep(.06+br*.17,.02,length(fract(bq)-bo))*smoothstep(26.,6.,dist);
          vec3 ice = mix(vec3(.030,.095,.135), vec3(.075,.215,.265), smoothstep(.3,.7,nBig.b*.6+nMid.b*.4));
          ice = mix(ice, vec3(.16,.34,.40), still*.35);
          ice += vec3(.62,.78,.86)*(crack+veil)*.8 + vec3(.55,.72,.8)*bub*.55;
          // Thin skim of frost, thicker by the drifts
          float skim = smoothstep(.56,.485,blown+still*.075)*.0 + smoothstep(.45,.75,nFine.b*.6+nMid.b*.5)*.16;
          ice = mix(ice, vec3(.82,.88,.95), skim);
          float show = gIce*bare;
          diffuseColor.rgb = mix(snow, ice, show);
          tilt = mix(tilt, (nMid.xy-.5)*.05 + (nBig.xy-.5)*.03, show);
          // A lip of snow where a drift ends on bare ice
          diffuseColor.rgb *= 1. - .34*show*smoothstep(.535,.505,blown+still*.075);
          // The drift stands a little proud of the ice: a bright rim along its edge
          diffuseColor.rgb += (1.-show)*.10*smoothstep(.475,.503,blown+still*.075);
          gRough = mix(1., .34, show);
          gIce = show;
        } else gIce = 0.;

        {
          // Up close snow is granular: tiny crusts and crumbs, never a smooth blur.
          float near = smoothstep(16., 3., dist)*(1.-gIce);
          if (near > .002) {
          vec4 g1 = texture2D(uNoise, vW.xz*.83), g2 = texture2D(uNoise, vW.zx*2.7+.3);
          tilt += ((g1.xy-.5)*.34 + (g2.xy-.5)*.26)*near;
          diffuseColor.rgb *= 1. + ((g2.a-.5)*.10 + (g1.b-.5)*.07)*near;
          }
        }
        diffuseColor.rgb *= 1. - occl*mix(.72,.5,uLamps*.5)*vec3(1.,.93,.82);

        vec2 glowUv = (vW.xz-uGlowAt)/${WORLD_SIZE.toFixed(1)}+.5;
        gGlow = texture2D(uGlowMap, glowUv).rgb; gGlow *= gGlow*4.*inside*uLamps;

        // Hoarfrost: loose crystals, each flashing from its own narrow angle.
        gSpark = vec3(0.);
        float grain = fwidth(vW.x);
        if (dist < 46. && gIce < .99) for (int k=0;k<2;k++){
          float cell = k==0 ? 15. : 5.;
          vec2 q = vW.xz*cell; vec2 id = mod(floor(q), 1024.);
          float r = h21(id+float(k)*31.7);
          if (r < (k==0?.55:.72)) continue;
          float r2 = h21(id+11.9), r3 = h21(id+4.4);
          vec2 off = fract(q)-vec2(.2+.6*r2,.2+.6*r3);
          float size = max(.055, grain*cell*.8);
          float dotS = smoothstep(size, size*.3, length(off));
          if (dotS <= 0.) continue;
          vec3 v = normalize(cameraPosition-vW);
          vec3 facet = normalize(vec3(r2-.5, .55, r3-.5)*2.);
          float hit = pow(max(0., dot(facet, normalize(v+normalize(uSunDir)))), 90.) + pow(max(0., sin(r*70.+dot(v,vec3(29.,13.,23.)))), 60.)*.5;
          float range = k==0 ? smoothstep(15.,5.,dist) : smoothstep(46.,16.,dist)*smoothstep(7.,14.,dist);
          gSpark += dotS*hit*range*(.7+.6*vec3(r2,.6,r3));
        }
        gSpark *= (1.-gIce)*(1.-bed*.6)*(1.-occl);
        gNormal = vec3(tilt.x, 0., tilt.y);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `
        vec3 wn = normalize(inverseTransformDirection(normal, viewMatrix) - gNormal);
        normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);`)
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance += gGlow*diffuseColor.rgb*(.75+.25*wn.y) + gSpark*(uSunCol*1.6+gGlow*3.+.12);
        // Light soaks into snow and leaks out blue, so shaded drifts never go dead grey.
        totalEmissiveRadiance += (1.-gIce)*diffuseColor.rgb*uSkyTop*.10;
        if (gIce > .0) {
          vec3 vv = normalize(vW-cameraPosition); vec3 rr = reflect(vv, wn);
          float fres = .03 + .97*pow(1.-max(0.,dot(-vv,wn)),5.);
          vec3 skyR = mix(uSkyLow, uSkyTop, pow(clamp(rr.y,0.,1.),.55));
          float s = max(0.,dot(rr,normalize(uSunDir)));
          skyR += uSunCol*(pow(s,220.)*1.6 + pow(s,24.)*.16);
          skyR += vec3(.12,.8,.45)*uAuroraLight*(.25+.5*texture2D(uNoise, rr.xz*.35+uTime*.004).b)*.5;
          totalEmissiveRadiance += skyR*fres*gIce*.85;
        }`)
      .replace('#include <fog_fragment>', ENV_FOG('vW'))
      // The environment reflection above replaces the sun's broad white smear on ice.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= .25;');
  };
  return mat;
}

/** The valley itself, plus a coarse apron of hills running out to the haze. */
export function makeTerrain(col: Collision, trees: readonly Tree[]): THREE.Group {
  const group = new THREE.Group();
  const seg = 230;
  const mat = terrainMaterial(groundMap(col, trees));
  const lay = (geo: THREE.BufferGeometry, y: (x: number, z: number) => number, shadow: boolean) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, y(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = shadow;
    mesh.renderOrder = 2; // After whatever stands on it, so hidden snow is never worked out
    group.add(mesh);
  };
  lay(new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg).rotateX(-Math.PI / 2), heightAt, true);

  const step = WORLD_SIZE / 40;
  const reach = HALF + step * 28;
  const n = Math.round((reach * 2) / step);
  const inner = HALF - step * 0.5;
  const apron = new THREE.PlaneGeometry(reach * 2, reach * 2, n, n).rotateX(-Math.PI / 2);
  const idx = apron.index!;
  const p = apron.attributes.position;
  const keep: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const t = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    if (t.some((v) => Math.max(Math.abs(p.getX(v)), Math.abs(p.getZ(v))) > inner + 1)) keep.push(...t);
  }
  apron.setIndex(keep);
  lay(apron, (x, z) => landHeight(x, z) - (Math.max(Math.abs(x), Math.abs(z)) < HALF - 1 ? 1.2 : 0), false);
  return group;
}

/** Shade under trees and along walls, in a strip straightened out along the trail. */
function trekMap(col: Collision, trees: readonly Tree[]): THREE.DataTexture {
  const w = 256;
  const h = 3072;
  const span = TREK.len + T_PAD * 2;
  const data = new Uint8Array(w * h * 4);
  const near = (x: number, z: number, r: number, f: (d: number, o: number) => void) => {
    for (let j = Math.max(0, Math.floor(((-z - r + T_PAD) / span) * h)); j <= Math.min(h - 1, Math.ceil(((-z + r + T_PAD) / span) * h)); j++) {
      const t = ((j + 0.5) / h) * span - T_PAD;
      const u = (x - lineX(t)) / (TREK.strip * 2) + 0.5;
      const k = r / (TREK.strip * 2);
      for (let i = Math.max(0, Math.floor((u - k) * w)); i <= Math.min(w - 1, Math.ceil((u + k) * w)); i++) f(Math.hypot(((i + 0.5) / w - u) * TREK.strip * 2, t + z), (j * w + i) * 4);
    }
  };
  const shade = (o: number, k: number) => { data[o + 2] = 255 - (255 - data[o + 2]) * (1 - k); };
  for (const t of trees) {
    const r = (t.kind === 'spruce' ? 2.3 : 1.5) * t.scale;
    near(t.x, t.z, 7, (d, o) => {
      if (d < 7) data[o + 3] = Math.min(255, data[o + 3] + 95 * (1 - d / 7));
      if (d < r) shade(o, (t.kind === 'spruce' ? 0.62 : 0.4) * (1 - d / r) ** 1.4);
    });
  }
  const seen = new Set<object>();
  col.each((b) => {
    if (b.minX < 720 || seen.has(b)) return;
    seen.add(b);
    const [x, z] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
    const r = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
    if (b.maxY - heightAt(x, z) > 0.25) near(x, z, r + 1.6, (d, o) => shade(o, 0.5 * Math.max(0, Math.min(1, (r + 1.6 - d) / 1.8))));
  });
  const tex = new THREE.DataTexture(data, w, h);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** The White Mountains trail: a detailed ribbon in short lengths, and rough hills out to the haze. */
export function makeTrekTerrain(col: Collision, trees: readonly Tree[]): THREE.Group {
  const group = new THREE.Group();
  const mat = terrainMaterial(trekMap(col, trees), true);
  const lay = (sides: readonly number[], rows: readonly number[], y: (x: number, z: number) => number, keep: (side: number, t: number) => boolean, shadow: boolean) => {
    const pos: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    const n = new THREE.Vector3();
    for (const t of rows) for (const s of sides) {
      const x = lineX(t) + s;
      const e = 1.2;
      pos.push(x, y(x, -t), -t);
      n.set(y(x - e, -t) - y(x + e, -t), 2 * e, y(x, -t - e) - y(x, -t + e)).normalize();
      nor.push(n.x, n.y, n.z);
    }
    const w = sides.length;
    for (let j = 1; j < rows.length; j++) for (let i = 1; i < w; i++) {
      if (!keep((sides[i] + sides[i - 1]) / 2, (rows[j] + rows[j - 1]) / 2)) continue;
      const a = (j - 1) * w + i - 1;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = shadow;
    mesh.renderOrder = 2;
    group.add(mesh);
  };
  const range = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
  const across = range(-TREK.strip, TREK.strip, 2.25);
  for (let t = -T_PAD; t < TREK.len + T_PAD; t += 155) lay(across, range(t, t + 155, 2.5), trekHeight, () => true, true);
  const out = [90, 104, 124, 150, 182, 220, 266, 320, 385, 460, 550, 660, 790];
  lay([...out.map((v) => -v).reverse(), -45, 0, 45, ...out], range(-T_PAD - 640, TREK.len + T_PAD + 640, 20),
    (x, z) => trekLand(x, z) - (Math.abs(x - lineX(-z)) < 97 && -z > -T_PAD && -z < TREK.len + T_PAD ? 0.35 : 0),
    (s, t) => Math.abs(s) > TREK.strip || t < -T_PAD || t > TREK.len + T_PAD, false);
  return group;
}

/** Warm pools of lamplight on the snow, worked out once from every lamp and window in the valley. */
export function lampMap(lamps: ReadonlyArray<{ x: number; y: number; z: number; size: number; r: number; g: number; b: number }>, tex?: THREE.DataTexture): THREE.DataTexture {
  const n = 640;
  const sum = new Float32Array(n * n * 3);
  const cell = WORLD_SIZE / n;
  for (const l of lamps) {
    if (l.size <= 0) continue;
    const reach = l.size * 2.6;
    const i0 = Math.max(0, Math.floor((l.x - reach + HALF) / cell));
    const i1 = Math.min(n - 1, Math.ceil((l.x + reach + HALF) / cell));
    const j0 = Math.max(0, Math.floor((l.z - reach + HALF) / cell));
    const j1 = Math.min(n - 1, Math.ceil((l.z + reach + HALF) / cell));
    const up = Math.max(0.6, l.y - heightAt(l.x, l.z));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d2 = ((i + 0.5) * cell - HALF - l.x) ** 2 + ((j + 0.5) * cell - HALF - l.z) ** 2;
        const fade = Math.max(0, 1 - d2 / (reach * reach)) ** 2;
        const k = (0.1 * l.size * l.size * fade * up) / Math.pow(d2 + up * up + 0.8, 1.35);
        const o = (j * n + i) * 3;
        sum[o] += k * l.r;
        sum[o + 1] += k * l.g;
        sum[o + 2] += k * l.b;
      }
    }
  }
  const data = (tex?.image.data as Uint8Array | undefined) ?? new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.min(255, Math.sqrt(sum[i * 3 + c] / (1 + sum[i * 3 + c] * 0.3)) * 127.5);
  const out = tex ?? new THREE.DataTexture(data, n, n);
  out.magFilter = out.minFilter = THREE.LinearFilter;
  out.needsUpdate = true;
  return out;
}

export { riverZ };
