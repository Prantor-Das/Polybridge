import { decode, encode } from "@msgpack/msgpack";
export function encodeFrame(message) {
    const body = Buffer.from(encode(message));
    const length = Buffer.allocUnsafe(4);
    length.writeUInt32BE(body.length, 0);
    return Buffer.concat([length, body]);
}
export function decodeFrame(frame) {
    return decode(frame);
}
export class LengthPrefixedDecoder {
    buffer = Buffer.alloc(0);
    push(chunk) {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        const messages = [];
        while (this.buffer.length >= 4) {
            const msgLength = this.buffer.readUInt32BE(0);
            if (this.buffer.length < 4 + msgLength)
                break;
            const body = this.buffer.subarray(4, 4 + msgLength);
            messages.push(decodeFrame(body));
            this.buffer = this.buffer.subarray(4 + msgLength);
        }
        return messages;
    }
}
