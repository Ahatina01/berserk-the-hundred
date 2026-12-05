export interface RunStats {
  kills: number;
  hitsTaken: number;
  hitsDealt: number;
  normalStrikes: number;
  heavyStrikes: number;
  whirlwinds: number;
  dodges: number;
  blocks: number;
  time: number;
}

export function createStats(): RunStats {
  return {
    kills: 0,
    hitsTaken: 0,
    hitsDealt: 0,
    normalStrikes: 0,
    heavyStrikes: 0,
    whirlwinds: 0,
    dodges: 0,
    blocks: 0,
    time: 0,
  };
}

export function formatTime(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}
