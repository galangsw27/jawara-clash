export const FLOOR_X = 380000;
export const FLOOR_Y = 0;
export const BODY_BOTTOM = 260000;
export const PLATFORM_Y = -150000;
export const PLATFORMS: readonly (readonly [number, number])[] = [[-290000, -110000], [110000, 290000]];
export const SPAWN_X = 200000;
export const SPAWN_Y = -40000;
export const RESPAWN_Y = -300000;

export interface BlastZone { x: number; top: number; bottom: number }
export const BLAST: BlastZone = { x: 1020000, top: -780000, bottom: 640000 };
export const BLAST_SUDDEN: BlastZone = { x: 867000, top: -663000, bottom: 544000 };

export const platformAt = (x: number): readonly [number, number] | undefined =>
  PLATFORMS.find((p) => x >= p[0] && x <= p[1]);
