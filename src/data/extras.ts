import type { Save } from '../core/save';
import type { LanternId } from '../types';
import type { AnimalId, TrialId } from '../world/geography';

// --- field notes ------------------------------------------------------------------------------

export type NoteId = AnimalId | 'moose';
export interface Note { id: NoteId; name: string; the: string; fact: string; hint: string }

export const NOTES: readonly Note[] = [
  { id: 'moose', name: 'Moose', the: 'the moose', fact: 'Gets through the whole winter on willow twigs. It takes a lot of willow twigs.', hint: 'Hard to miss. West of Creamer’s Field, for one.' },
  { id: 'hare', name: 'Snowshoe hare', the: 'the hare', fact: 'Brown all summer, white all winter. The big back feet are its snowshoes.', hint: 'Beside the trail from the footbridge to the dredge.' },
  { id: 'fox', name: 'Red fox', the: 'the fox', fact: 'Listens for voles under the snow, then dives in nose first.', hint: 'In the woods south of the trail between downtown and Ice Park.' },
  { id: 'owl', name: 'Great gray owl', the: 'the owl', fact: 'As tall as a toddler and mostly feathers. It can hear a vole under deep snow.', hint: 'On a snag north of the river, east of the trail from Ice Park to Murphy Dome.' },
  { id: 'ptarmigan', name: 'Willow ptarmigan', the: 'the ptarmigan', fact: 'Alaska’s state bird. It dives into soft snow to sleep warm.', hint: 'White on white, north of the trail up Murphy Dome.' },
  { id: 'caribou', name: 'Caribou', the: 'the caribou', fact: 'The ones with antlers in December are mostly the mothers.', hint: 'North of North Pole, in from the river.' },
  { id: 'lynx', name: 'Canada lynx', the: 'the lynx', fact: 'Its numbers rise and fall with the hares, about every ten years.', hint: 'Between the river and Chena Hot Springs, west of the trail.' },
];

// --- timed runs -------------------------------------------------------------------------------

export type RunId = TrialId | 'mail';
export type Medal = 'gold' | 'silver' | 'bronze';
export interface Run { id: RunId; name: string; /** Opens when this lantern is lit. Null means it has some other key. */ needs: LanternId | null; by: 'sled' | 'ski' | 'foot' | 'glide'; how: string; where: string; gold: number; silver: number; limit: number }

export const RUNS: readonly Run[] = [
  { id: 'mail', name: 'North Pole mail run', needs: 'northpole', by: 'sled', how: '', where: 'Talk to Pippa.', gold: 32, silver: 45, limit: 90 },
  { id: 'river', name: 'River slalom', needs: 'icepark', by: 'sled', how: 'West down the river ice, weaving gate to gate', where: 'Post at the north end of the footbridge.', gold: 28, silver: 36, limit: 80 },
  { id: 'dome', name: 'Dome drop', needs: 'creamers', by: 'sled', how: 'Murphy Dome to downtown, and most of it downhill', where: 'Post on top of Murphy Dome.', gold: 21, silver: 28, limit: 70 },
  { id: 'pipe', name: 'Pipeline dash', needs: 'dredge', by: 'foot', how: 'On foot, and this time nothing stops you walking off the edge', where: 'Post by the pipeline stairs.', gold: 20, silver: 28, limit: 90 },
  { id: 'ski', name: 'Birch Hill loop', needs: null, by: 'ski', how: 'Up the back of the hill and down the front', where: 'Post by the ski lodge.', gold: 24, silver: 31, limit: 90 },
  { id: 'glide', name: 'Angel glide', needs: null, by: 'glide', how: 'Jump off the top, keep holding, and float through every ring to the landing', where: 'Post on top of Angel Rocks.', gold: 12, silver: 14, limit: 40 },
];
export const isOpen = (s: Save, r: Run): boolean => (r.needs ? s.lit.includes(r.needs) : r.by === 'ski' ? s.skis : s.hasLantern);
export const runInfo = (id: RunId): Run => RUNS.find((r) => r.id === id)!;
export const bestOf = (s: Save, id: RunId): number | null => (id === 'mail' ? s.mailBest : s.best[id] ?? null);

export function medalFor(run: Run, seconds: number | null): Medal | null {
  if (seconds === null) return null;
  return seconds <= run.gold ? 'gold' : seconds <= run.silver ? 'silver' : 'bronze';
}
export const allNotes = (s: Save): boolean => NOTES.every((n) => s.notes.includes(n.id));
/** Four golds, on any runs, earns the gold dust. */
export const goldRush = (s: Save): boolean => RUNS.filter((r) => medalFor(r, bestOf(s, r.id)) === 'gold').length >= 4;

/** What the clock says about a finished run, and what to aim for next. */
export function verdict(run: Run, seconds: number, improved: boolean): string {
  const medal = medalFor(run, seconds)!;
  const next = medal === 'gold' ? '' : ` ${medal === 'silver' ? 'Gold' : 'Silver'} is ${medal === 'silver' ? run.gold : run.silver} seconds.`;
  return `${medal[0].toUpperCase()}${medal.slice(1)}${improved ? ', and your best yet' : ''}.${next}`;
}
