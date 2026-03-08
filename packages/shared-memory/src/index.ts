import { tableFromIPC } from "apache-arrow";

export type BufferMetadata = {
  id: string;
  format: "arrow" | "bytes";
  createdAt: number;
  byteLength: number;
};

export class SharedMemoryManager {
  private readonly buffers = new Map<string, Buffer>();
  private readonly createdAt = new Map<string, number>();
  private counter = 0;

  allocate(data: Buffer, format: BufferMetadata["format"]): BufferMetadata {
    const id = `buffer_${++this.counter}`;
    this.buffers.set(id, data);
    this.createdAt.set(id, Date.now());
    return {
      id,
      format,
      createdAt: Date.now(),
      byteLength: data.byteLength,
    };
  }

  get(bufferId: string): Buffer | undefined {
    return this.buffers.get(bufferId);
  }

  readArrowTable(bufferId: string) {
    const data = this.get(bufferId);
    if (!data) throw new Error(`Unknown buffer: ${bufferId}`);
    return tableFromIPC(data);
  }

  release(bufferId: string): boolean {
    this.createdAt.delete(bufferId);
    return this.buffers.delete(bufferId);
  }

  pruneOlderThan(ms: number): number {
    const now = Date.now();
    let removed = 0;

    for (const [id] of this.buffers) {
      const created = this.createdAt.get(id) ?? now;
      if (now - created > ms) {
        if (this.release(id)) removed += 1;
      }
    }

    return removed;
  }
}
