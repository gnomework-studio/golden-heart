import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * A small modelling kit. Primitives are baked into one vertex-coloured mesh per finish, so an
 * entire building costs a draw call or two however many parts it has, and faces that point up
 * can collect snow on their own.
 */
type Finish = 'solid' | 'glow' | 'ice';

export interface PartOptions {
  rx?: number;
  ry?: number;
  rz?: number;
  /** Turn upward faces white. */
  snow?: boolean;
  finish?: Finish;
  sx?: number;
  sy?: number;
  sz?: number;
}

export const materials = {
  solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 }),
  /** Unlit windows, bulbs and embers. Brightness above 1 feeds the bloom pass. */
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5) }),
  ice: new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.74,
    emissive: 0x3fa6c9, emissiveIntensity: 0.22, depthWrite: false,
  }),
};

const SNOW = new THREE.Color(0xf1f4fb);
const tint = new THREE.Color();
const euler = new THREE.Euler();
const quat = new THREE.Quaternion();
const matrix = new THREE.Matrix4();

export class Kit {
  private parts: Record<Finish, THREE.BufferGeometry[]> = { solid: [], glow: [], ice: [] };
  private origin = new THREE.Matrix4();
  private jitter = 1;

  /** Everything added after this is placed relative to a spot, optionally turned to face `ry`. */
  at(x: number, y: number, z: number, ry = 0, scale = 1): this {
    this.origin.compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
      new THREE.Vector3(scale, scale, scale),
    );
    return this;
  }

  add(source: THREE.BufferGeometry, color: number, x: number, y: number, z: number, o: PartOptions = {}): this {
    const geo = source.index ? source.toNonIndexed() : source;
    geo.deleteAttribute('uv');
    quat.setFromEuler(euler.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0));
    matrix.compose(new THREE.Vector3(x, y, z), quat, new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    geo.applyMatrix4(matrix).applyMatrix4(this.origin);
    geo.deleteAttribute('normal');
    geo.computeVertexNormals(); // Non-indexed, so this gives crisp facets.

    const normal = geo.attributes.normal as THREE.BufferAttribute;
    const colors = new Float32Array(normal.count * 3);
    for (let i = 0; i < normal.count; i += 3) {
      this.jitter = (this.jitter * 16807) % 2147483647;
      tint.setHex(color);
      if (o.snow && normal.getY(i) > 0.55) tint.copy(SNOW);
      else if (o.finish !== 'glow') tint.multiplyScalar(0.94 + (this.jitter % 100) / 830);
      for (let k = 0; k < 3; k++) tint.toArray(colors, (i + k) * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts[o.finish ?? 'solid'].push(geo);
    return this;
  }

  /** Box, cylinder and cone sit *on* the y you pass, which keeps stacking simple. */
  box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, o?: PartOptions): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, o);
  }
  cyl(top: number, bottom: number, h: number, color: number, x = 0, y = 0, z = 0, o?: PartOptions, sides = 8): this {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, sides), color, x, y + h / 2, z, o);
  }
  cone(r: number, h: number, color: number, x = 0, y = 0, z = 0, o?: PartOptions, sides = 8): this {
    return this.add(new THREE.ConeGeometry(r, h, sides), color, x, y + h / 2, z, o);
  }
  ball(r: number, color: number, x = 0, y = 0, z = 0, o?: PartOptions, detail = 1): this {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, x, y, z, o);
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
