export declare function marshalProxyArg(input: unknown): unknown;
export declare function marshalProxyArgs(args: unknown[]): unknown[];
export declare class PolyBridge {
    private readonly runtime;
    private started;
    constructor();
    start(): Promise<void>;
    stop(): Promise<void>;
    python: {
        import: (library: string) => Promise<any>;
    };
    private unwrap;
    private createProxy;
}
declare const singleton: PolyBridge;
export declare const python: {
    import: (library: string) => Promise<any>;
};
export default singleton;
