import { tableFromIPC } from "apache-arrow";
export class SharedMemoryManager {
    buffers = new Map();
    createdAt = new Map();
    counter = 0;
    allocate(data, format) {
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
    get(bufferId) {
        return this.buffers.get(bufferId);
    }
    readArrowTable(bufferId) {
        const data = this.get(bufferId);
        if (!data)
            throw new Error(`Unknown buffer: ${bufferId}`);
        return tableFromIPC(data);
    }
    release(bufferId) {
        this.createdAt.delete(bufferId);
        return this.buffers.delete(bufferId);
    }
    pruneOlderThan(ms) {
        const now = Date.now();
        let removed = 0;
        for (const [id] of this.buffers) {
            const created = this.createdAt.get(id) ?? now;
            if (now - created > ms) {
                if (this.release(id))
                    removed += 1;
            }
        }
        return removed;
    }
}
