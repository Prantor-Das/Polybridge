import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { LengthPrefixedDecoder, encodeFrame } from "@polybridge/protocol";
export class PythonPlugin {
    options;
    runtime = "python";
    proc = null;
    pending = new Map();
    decoder = new LengthPrefixedDecoder();
    constructor(options = {}) {
        this.options = options;
    }
    async start() {
        if (this.proc)
            return;
        const script = this.options.runtimeScriptPath ?? resolve(process.cwd(), "runtimes/python/bridge.py");
        const bin = this.options.pythonPath ?? "python3";
        this.proc = spawn(bin, [script], { stdio: "pipe" });
        this.proc.stdout.on("data", (chunk) => {
            for (const msg of this.decoder.push(chunk)) {
                this.handleMessage(msg);
            }
        });
        this.proc.stderr.on("data", (chunk) => {
            process.stderr.write(`[python-plugin] ${chunk.toString()}`);
        });
        this.proc.on("exit", (code) => {
            const err = new Error(`Python runtime exited with code ${code ?? -1}`);
            for (const [, req] of this.pending)
                req.reject(err);
            this.pending.clear();
            this.proc = null;
        });
    }
    async stop() {
        this.proc?.kill();
        this.proc = null;
    }
    importLibrary(name) {
        return this.request({
            id: randomUUID(),
            type: "import",
            library: name,
            runtime: this.runtime,
        });
    }
    callMethod(objectId, method, args) {
        return this.request({
            id: randomUUID(),
            type: "call",
            runtime: this.runtime,
            objectId,
            method,
            args,
        });
    }
    getAttr(objectId, attr) {
        return this.request({
            id: randomUUID(),
            type: "get_attr",
            runtime: this.runtime,
            objectId,
            attr,
        });
    }
    async fetchBuffer(bufferId) {
        const payload = await this.request({
            id: randomUUID(),
            type: "fetch_buffer",
            runtime: this.runtime,
            bufferId,
        });
        if (payload.type !== "primitive" || !(payload.value instanceof Uint8Array)) {
            throw new Error("Invalid fetch_buffer payload from python runtime");
        }
        return payload.value;
    }
    async destroyObject(objectId) {
        await this.request({
            id: randomUUID(),
            type: "release",
            runtime: this.runtime,
            objectId,
        });
    }
    async touchObject(objectId) {
        await this.request({
            id: randomUUID(),
            type: "touch",
            runtime: this.runtime,
            objectId,
        });
    }
    request(msg) {
        if (!this.proc)
            return Promise.reject(new Error("Python plugin is not started"));
        return new Promise((resolve, reject) => {
            this.pending.set(msg.id, { resolve, reject });
            this.proc?.stdin.write(encodeFrame(msg));
        });
    }
    handleMessage(msg) {
        if (msg.type !== "result")
            return;
        const entry = this.pending.get(msg.id);
        if (!entry)
            return;
        this.pending.delete(msg.id);
        if (!msg.ok) {
            entry.reject(new Error(`${msg.error.code}: ${msg.error.message}`));
            return;
        }
        entry.resolve(msg.payload);
    }
}
