import { BOUND, HALF, PLACE_LIST, TRAILS, TRIAL_SPOTS, heightAt, riverZ } from '../world/geography';
import { isOpen, runInfo } from '../data/extras';
import { TREK, iceDist, legIndex, legNow, lineX, trekLand } from '../world/trek';
import type { Save } from '../core/save';
import { LANTERN_SPOT, type Objective } from '../data/story';

let paper: HTMLCanvasElement | null = null;
const SIZE = 900;
const at = (v: number) => ((v + HALF) / (HALF * 2)) * SIZE;

/** Relief-shaded valley drawn once from the same height function the player walks on. */
function drawPaper(): HTMLCanvasElement {
  const n = 300;
  const small = document.createElement('canvas');
  small.width = small.height = n;
  const s = small.getContext('2d')!;
  const img = s.createImageData(n, n);
  const step = (HALF * 2) / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -HALF + (i + 0.5) * step;
      const z = -HALF + (j + 0.5) * step;
      const h = heightAt(x, z);
      const light = (heightAt(x + 2, z + 2) - h) * 0.055;
      const v = Math.max(0.72, Math.min(1.06, 0.97 - light + h * 0.0009));
      const contour = Math.abs((h / 5) % 1) < 0.07 && h > 6 ? 0.93 : 1;
      img.data.set([244 * v * contour, 233 * v * contour, 222 * v * contour, 255], (j * n + i) * 4);
    }
  }
  s.putImageData(img, 0, 0);

  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, SIZE, SIZE);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#86bccd';
  g.lineWidth = 30;
  g.beginPath();
  for (let x = -HALF - 10; x <= HALF + 10; x += 4) g.lineTo(at(x), at(riverZ(x)));
  g.stroke();
  g.strokeStyle = '#a3584f';
  g.lineWidth = 4;
  g.setLineDash([2, 10]);
  for (const line of TRAILS) {
    g.beginPath();
    for (const [x, z] of line) g.lineTo(at(x), at(z));
    g.stroke();
  }
  g.setLineDash([]);
  g.fillStyle = '#3d7283';
  g.font = 'italic 600 21px Figtree, sans-serif';
  g.save();
  g.translate(at(66), at(riverZ(66)) + 7);
  g.rotate(-0.12);
  g.fillText('Chena River', 0, 0);
  g.restore();
  return c;
}

export function drawMap(canvas: HTMLCanvasElement, save: Save, x: number, z: number, yaw: number, team: { x: number; z: number } | null, goal: Objective): void {
  if (save.trek.on) return drawTrek(canvas, save, x, z, yaw, team, goal);
  paper ??= drawPaper();
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  g.drawImage(paper, 0, 0);
  g.textAlign = 'center';
  for (const p of PLACE_LIST) {
    const spot = LANTERN_SPOT[p.id as keyof typeof LANTERN_SPOT];
    const px = at(p.x);
    const py = at(p.z);
    const lit = p.id === 'dome' ? save.finale : save.lit.includes(p.id as never);
    if (spot || p.id === 'dome') {
      g.save();
      g.translate(px, py);
      g.scale(17, 17);
      g.beginPath();
      g.moveTo(0, 0.9);
      g.bezierCurveTo(-1.6, -0.2, -1, -1.4, 0, -0.55);
      g.bezierCurveTo(1, -1.4, 1.6, -0.2, 0, 0.9);
      g.fillStyle = lit ? '#f29a1f' : '#fbf4ee';
      g.fill();
      g.lineWidth = 0.16;
      g.strokeStyle = '#2a2140';
      g.stroke();
      g.restore();
    } else {
      g.fillStyle = '#2a2140';
      g.beginPath();
      g.arc(px, py, 8, 0, 7);
      g.fill();
    }
    g.font = '24px Caprasimo, Georgia, serif';
    g.lineWidth = 6;
    g.strokeStyle = '#f4e9deee';
    const tx = Math.max(118, Math.min(SIZE - 118, px));
    g.strokeText(p.name, tx, py + 40);
    g.fillStyle = '#2a2140';
    g.fillText(p.name, tx, py + 40);
  }
  // Timing posts, once they're open
  g.font = '700 15px Figtree, sans-serif';
  for (const t of TRIAL_SPOTS) {
    if (!isOpen(save, runInfo(t.id))) continue;
    const [px, py] = [at(t.post[0]), at(t.post[1])];
    g.fillStyle = '#2f6fb8';
    g.fillRect(px - 2, py - 22, 4, 24);
    g.beginPath();
    g.moveTo(px + 2, py - 22);
    g.lineTo(px + 20, py - 15);
    g.lineTo(px + 2, py - 8);
    g.fill();
  }
  g.strokeStyle = '#b93f3a';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(at(goal.x), at(goal.z), 25, 0, 7);
  g.stroke();
  if (team) {
    g.fillStyle = '#b93f3a';
    g.fillRect(at(team.x) - 6, at(team.z) - 6, 12, 12);
  }
  arrow(g, at(Math.max(-BOUND, Math.min(BOUND, x))), at(z), yaw);
}

function arrow(g: CanvasRenderingContext2D, x: number, y: number, yaw: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(Math.PI - yaw);
  g.beginPath();
  g.moveTo(0, -20);
  g.lineTo(13, 14);
  g.lineTo(0, 7);
  g.lineTo(-13, 14);
  g.closePath();
  g.fillStyle = '#b93f3a';
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = '#fff';
  g.stroke();
  g.restore();
}

let strip: { leg: number; paper: HTMLCanvasElement } | null = null;
/** The trail runs north for miles, so its map is squeezed lengthwise. */
const across = (x: number) => 450 + (x - TREK.x) * 0.95;
const up = (z: number) => 852 + z * (800 / TREK.len);

function drawStrip(): HTMLCanvasElement {
  const n = 300;
  const small = document.createElement('canvas');
  small.width = small.height = n;
  const s = small.getContext('2d')!;
  const img = s.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = TREK.x + (((i + 0.5) / n) * SIZE - 450) / 0.95;
    const z = (((j + 0.5) / n) * SIZE - 852) / (800 / TREK.len);
    const h = trekLand(x, z);
    const v = Math.max(0.72, Math.min(1.06, 0.97 - (trekLand(x + 4, z + 6) - h) * 0.03 + h * 0.0008));
    const c = Math.abs((h / 8) % 1) < 0.06 && h > 6 ? 0.94 : 1;
    const river = iceDist(x, z) < -2;
    img.data.set(river ? [134 * v, 188 * v, 205 * v, 255] : [244 * v * c, 233 * v * c, 222 * v * c, 255], (j * n + i) * 4);
  }
  s.putImageData(img, 0, 0);
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, SIZE, SIZE);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = '#a3584f';
  g.lineWidth = 5;
  g.setLineDash([2, 11]);
  g.beginPath();
  for (let t = 0; t <= TREK.len; t += 12) g.lineTo(across(lineX(t)), up(-t));
  g.stroke();
  g.setLineDash([]);
  return c;
}

function drawTrek(canvas: HTMLCanvasElement, save: Save, x: number, z: number, yaw: number, team: { x: number; z: number } | null, goal: Objective): void {
  if (strip?.leg !== legIndex()) strip = { leg: legIndex(), paper: drawStrip() };
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  g.drawImage(strip.paper, 0, 0);
  g.lineWidth = 6;
  g.strokeStyle = '#f4e9deee';
  const label = (text: string, t: number, side: number, font = '40px Caprasimo, Georgia, serif') => {
    g.font = font;
    g.textAlign = side > 0 ? 'left' : 'right';
    const px = across(lineX(t)) + side * 36;
    g.strokeText(text, px, up(-t) + 13);
    g.fillStyle = '#2a2140';
    g.fillText(text, px, up(-t) + 13);
  };
  legNow().places.forEach(([from, name], i) => {
    if (i === 1) return; // Too close to where you set out
    const end = i === legNow().places.length - 1;
    const t = end ? TREK.cabin : i ? from + 40 : 12;
    label(name, t, i % 2 ? -1 : 1, `${end ? 40 : 34}px Caprasimo, Georgia, serif`);
    g.fillStyle = end && save.trek.stage > save.trek.leg ? '#f29a1f' : '#2a2140';
    g.beginPath();
    g.arc(across(lineX(t)), up(-t), 9, 0, 7);
    g.fill();
  });
  if (legIndex() < 3) label('to Quill Creek', TREK.len + 72, legNow().places.length % 2 ? -1 : 1, 'italic 600 32px Figtree, sans-serif');
  g.strokeStyle = '#b93f3a';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(across(goal.x), up(goal.z), 25, 0, 7);
  g.stroke();
  if (team) {
    g.fillStyle = '#b93f3a';
    g.fillRect(across(team.x) - 6, up(team.z) - 6, 12, 12);
  }
  arrow(g, across(x), up(z), yaw);
}
