export type BufferMetadata = {
    id: string;
    format: "arrow" | "bytes";
    createdAt: number;
    byteLength: number;
};
export declare class SharedMemoryManager {
    private readonly buffers;
    private readonly createdAt;
    private counter;
    allocate(data: Buffer, format: BufferMetadata["format"]): BufferMetadata;
    get(bufferId: string): Buffer | undefined;
    readArrowTable(bufferId: string): import("apache-arrow").Table<any>;
    release(bufferId: string): boolean;
    pruneOlderThan(ms: number): number;
}
