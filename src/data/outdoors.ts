export type FishId = 'rainbow' | 'grayling' | 'char' | 'salmon' | 'burbot';
export interface Fish { id: FishId; name: string; line: string; inches: readonly [number, number]; color: number }

export const FISH: readonly Fish[] = [
  { id: 'rainbow', name: 'Rainbow trout', line: 'Pink stripe, short temper.', inches: [9, 18], color: 0xd98a92 },
  { id: 'grayling', name: 'Arctic grayling', line: 'That tall fin opens like a sail.', inches: [8, 15], color: 0x7f86b8 },
  { id: 'char', name: 'Arctic char', line: 'Orange belly, white-edged fins.', inches: [10, 22], color: 0xd9793f },
  { id: 'salmon', name: 'Silver salmon', line: 'Never been to sea, and doesn’t seem to mind.', inches: [8, 14], color: 0xc3cad6 },
  { id: 'burbot', name: 'Burbot', line: 'A freshwater cod with one whisker on its chin.', inches: [16, 32], color: 0x8a7a4e },
];
export const SEEDS = ['Giant cabbage', 'Peony', 'Delphinium', 'Sunflower', 'Forget-me-not'] as const;
