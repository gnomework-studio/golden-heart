export type PlaceId =
  | 'plaza'
  | 'creamers'
  | 'icepark'
  | 'dredge'
  | 'northpole'
  | 'hotsprings'
  | 'dome'
  | 'birchhill'
  | 'garden'
  | 'lake'
  | 'angel';

/** The four Heart Lanterns that have to be relit, each kept at one place. */
export type LanternId = 'creamers' | 'icepark' | 'dredge' | 'northpole';

export type Surface = 'snow' | 'trail' | 'ice' | 'wood';

export interface Place {
  id: PlaceId;
  name: string;
  blurb: string;
  x: number;
  z: number;
  /** Radius of level ground around the landmark. */
  r: number;
  h: number;
}

export interface InputFrame {
  moveX: number;
  moveZ: number;
  jumpHeld: boolean;
  jump: boolean;
  act: boolean;
  sled: boolean;
  ski: boolean;
  throwBall: boolean;
  brake: boolean;
}

export interface Interactable {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  enabled: () => boolean;
  run: () => void;
}
