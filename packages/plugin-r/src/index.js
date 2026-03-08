const DEFAULT_TTL_MS = 60_000;
export class RPlugin {
    runtime = "r";
    objects = new Map();
    id = 0;
    async start() { }
    async stop() {
        this.objects.clear();
    }
    async importLibrary(name) {
        if (name === "base") {
            const lib = {
                sum: (...values) => values.reduce((a, b) => a + b, 0),
                mean: (...values) => values.length === 0 ? NaN : values.reduce((a, b) => a + b, 0) / values.length,
                c: (...values) => values,
            };
            return this.storeObject(lib);
        }
        return this.storeObject({ name });
    }
    async callMethod(objectId, method, args) {
        const lease = this.require(objectId);
        this.touch(lease);
        const target = lease.value;
        const fn = target[method];
        if (typeof fn === "function") {
            const out = fn(...args);
            return this.encode(out);
        }
        return this.encode(fn);
    }
    async getAttr(objectId, attr) {
        const lease = this.require(objectId);
        this.touch(lease);
        return this.encode(lease.value[attr]);
    }
    async fetchBuffer(_bufferId) {
        throw new Error("R plugin does not implement shared buffers in this skeleton");
    }
    async destroyObject(objectId) {
        this.objects.delete(objectId);
    }
    async touchObject(objectId) {
        const lease = this.objects.get(objectId);
        if (lease)
            this.touch(lease);
    }
    encode(value) {
        if (value === null ||
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean" ||
            Array.isArray(value) ||
            typeof value === "undefined") {
            return { type: "primitive", value };
        }
        return this.storeObject(value);
    }
    storeObject(value) {
        const objectId = `obj_r_${++this.id}`;
        const now = Date.now();
        this.objects.set(objectId, { value, lastAccessTime: now, ttlMs: DEFAULT_TTL_MS });
        const ref = {
            objectId,
            runtime: this.runtime,
            lastAccessTime: now,
            ttlMs: DEFAULT_TTL_MS,
        };
        return { type: "object_ref", ref };
    }
    require(objectId) {
        const lease = this.objects.get(objectId);
        if (!lease)
            throw new Error(`Unknown R object: ${objectId}`);
        return lease;
    }
    touch(lease) {
        lease.lastAccessTime = Date.now();
    }
}
