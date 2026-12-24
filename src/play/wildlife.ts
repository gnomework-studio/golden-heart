import * as THREE from 'three';
import { makeCritter, type Critter } from '../art/wildlife';
import type { Bus } from '../core/bus';
import type { Save } from '../core/save';
import { NOTES, allNotes, type NoteId } from '../data/extras';
import { wrapAngle } from '../render/camera';
import type { Particles } from '../render/effects';
import type { Interactable } from '../types';
import type { Collision } from '../world/collision';
import { HAUNTS, heightAt, type AnimalId } from '../world/geography';
import type { Player } from './player';

/** Any faster than this and they hear you coming. */
export const CREEP = 4.3;
const EARSHOT = 13;
export const SKETCH = 7.5;

interface Animal {
  id: AnimalId;
  critter: Critter;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  timer: number;
  fleeing: number;
  door: Interactable;
}

/** The animals between the landmarks. Come up slowly and they'll sit for a sketch. */
export class Wildlife {
  readonly group = new THREE.Group();
  readonly animals: Animal[] = [];
  private told = 0;

  constructor(private readonly getSave: () => Save, private readonly bus: Bus, private readonly fx: Particles) {
    for (const id of Object.keys(HAUNTS) as AnimalId[]) {
      const critter = makeCritter(id);
      const { x, z } = HAUNTS[id];
      this.group.add(critter.root);
      this.animals.push({ id, critter, x, z, yaw: id === 'owl' ? -Math.PI / 2 : x * 7, // The owl faces the trail
        speed: 0, timer: 2, fleeing: 0, door: this.sketchDoor(id, x, z) });
    }
  }

  /** Works for the moose too, who live elsewhere in the code. */
  sketchDoor(id: NoteId, x: number, z: number, radius = SKETCH): Interactable {
    const note = NOTES.find((n) => n.id === id)!;
    const door: Interactable = {
      id: `sketch:${id}`, label: `Sketch ${note.the}`, x, y: heightAt(x, z), z, radius,
      enabled: () => this.getSave().hasLantern && !this.getSave().notes.includes(id),
      run: () => this.sketch(id, door),
    };
    return door;
  }

  private sketch(id: NoteId, door: Interactable): void {
    const s = this.getSave();
    if (s.notes.includes(id)) return;
    s.notes.push(id);
    const note = NOTES.find((n) => n.id === id)!;
    this.fx.sparkle(door.x, door.y + 1.4, door.z, 0x9fe8ff, 20);
    this.bus.emit('sfx', { name: allNotes(s) ? 'success' : 'collect' });
    this.bus.emit('banner', allNotes(s)
      ? { title: 'Notebook full', sub: 'Every animal in the valley. Your lantern burns aurora green now.' }
      : { title: note.name, sub: `${note.fact} Field notes: ${s.notes.length} of ${NOTES.length}.` });
    this.bus.emit('changed');
  }

  update(dt: number, player: Player, col: Collision): void {
    this.told = Math.max(0, this.told - dt);
    const save = this.getSave();
    for (const a of this.animals) {
      const home = HAUNTS[a.id];
      const dx = player.pos.x - a.x;
      const dz = player.pos.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 150) continue;
      const known = save.notes.includes(a.id);

      if (home.roam > 0) {
        const loud = player.sledding ? d < EARSHOT + 6 && player.speed > 2 : d < EARSHOT && player.speed > CREEP;
        if ((loud || d < 1.8) && a.fleeing <= 0) {
          a.fleeing = 2.2;
          a.yaw = Math.atan2(-dx, -dz) + Math.sin(a.x * 3 + a.z) * 0.5;
          if (!known && save.hasLantern) this.bus.emit('toast', { text: player.sledding ? 'It heard the dogs. Try again on foot' : 'Too fast, it bolted. Creep up on it' });
        }
        a.timer -= dt;
        if (a.fleeing > 0) {
          a.fleeing -= dt;
          a.speed = 9.5;
        } else if (d < EARSHOT) {
          // Holds still and keeps an eye on you.
          a.speed = 0;
          a.yaw += wrapAngle(Math.atan2(dx, dz) - a.yaw) * Math.min(1, dt * 1.6);
        } else {
          const off = Math.hypot(home.x - a.x, home.z - a.z);
          if (a.timer < 0) {
            a.timer = 2.5 + Math.random() * 4;
            a.speed = a.speed > 0 ? 0 : 1.2;
            a.yaw += (Math.random() - 0.5) * 2.5;
          }
          if (off > home.roam) {
            a.speed = 2.4;
            a.yaw += wrapAngle(Math.atan2(home.x - a.x, home.z - a.z) - a.yaw) * Math.min(1, dt * 3);
          }
        }
        if (a.speed > 0) {
          const nx = a.x + Math.sin(a.yaw) * a.speed * dt;
          const nz = a.z + Math.cos(a.yaw) * a.speed * dt;
          const hit = col.resolve(nx, heightAt(nx, nz), nz, 0.4, 1);
          a.x = hit.x;
          a.z = hit.z;
        }
      }
      a.door.x = a.x;
      a.door.z = a.z;
      a.door.y = heightAt(a.x, a.z);
      if (!known && save.hasLantern && d < 27 && this.told <= 0 && a.fleeing <= 0) {
        this.told = 45;
        const name = NOTES.find((n) => n.id === a.id)!.name.toLowerCase();
        this.bus.emit('toast', { text: a.id === 'owl' ? 'A great gray owl, up on a snag. Walk over and sketch it' : `Something’s there: ${name}. ${player.sledding ? 'Leave the sled and go on foot' : 'Hold X to creep closer'}` });
      }
    }
  }

  render(dt: number, time: number, x: number, z: number): void {
    for (const a of this.animals) {
      const r = a.critter.root;
      r.visible = Math.hypot(x - a.x, z - a.z) < 130;
      if (!r.visible) continue;
      r.position.set(a.x, heightAt(a.x, a.z), a.z);
      r.rotation.y = a.yaw;
      a.critter.animate(dt, time, a.speed);
    }
  }
}
