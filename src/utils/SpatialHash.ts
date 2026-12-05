export interface SpatialItem {
  x: number;
  z: number;
}

/** Simple uniform grid for neighbour queries. Rebuilt cheaply once per tick. */
export class SpatialHash<T extends SpatialItem> {
  private readonly cells = new Map<number, T[]>();
  private readonly cellSize: number;
  private readonly offset = 512;

  constructor(cellSize = 3) {
    this.cellSize = cellSize;
  }

  clear(): void {
    this.cells.clear();
  }

  private key(cx: number, cz: number): number {
    return (cx + this.offset) * 2048 + (cz + this.offset);
  }

  insert(item: T): void {
    const cx = Math.floor(item.x / this.cellSize);
    const cz = Math.floor(item.z / this.cellSize);
    const key = this.key(cx, cz);
    let bucket = this.cells.get(key);
    if (!bucket) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    bucket.push(item);
  }

  query(x: number, z: number, radius: number, out: T[]): T[] {
    out.length = 0;
    const minX = Math.floor((x - radius) / this.cellSize);
    const maxX = Math.floor((x + radius) / this.cellSize);
    const minZ = Math.floor((z - radius) / this.cellSize);
    const maxZ = Math.floor((z + radius) / this.cellSize);
    const r2 = radius * radius;
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const bucket = this.cells.get(this.key(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          const dx = item.x - x;
          const dz = item.z - z;
          if (dx * dx + dz * dz <= r2) out.push(item);
        }
      }
    }
    return out;
  }
}
