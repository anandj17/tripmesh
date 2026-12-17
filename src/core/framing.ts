import { concat, readU32, utf8Decode, utf8Encode, writeU32 } from './bytes';

/** Largest frame we accept: 256 KB chunk + header + crypto overhead, with room for big manifests. */
export const MAX_FRAME = 8 * 1024 * 1024;

export const FRAME_PLAIN = 0;
export const FRAME_SEALED = 1;

/** Outer frame: 4-byte big-endian length + body. */
export function encodeFrame(body: Uint8Array): Uint8Array {
  return concat(writeU32(body.length), body);
}

/** Reassembles frames from an arbitrary byte stream. */
export class FrameDecoder {
  private buf: Uint8Array = new Uint8Array(0);

  /** Returns complete frames; throws on an oversized frame. */
  push(data: Uint8Array): Uint8Array[] {
    this.buf = this.buf.length ? concat(this.buf, data) : data;
    const frames: Uint8Array[] = [];
    let off = 0;
    while (this.buf.length - off >= 4) {
      const len = readU32(this.buf, off);
      if (len > MAX_FRAME) throw new Error(`frame too large: ${len}`);
      if (this.buf.length - off - 4 < len) break;
      frames.push(this.buf.slice(off + 4, off + 4 + len));
      off += 4 + len;
    }
    this.buf = off === 0 ? this.buf : this.buf.slice(off);
    return frames;
  }
}

export interface Message {
  header: { t: string; [k: string]: unknown };
  payload: Uint8Array;
}

/** Inner message: 4-byte JSON length + JSON header + optional binary payload. */
export function encodeMessage(header: Message['header'], payload?: Uint8Array): Uint8Array {
  const json = utf8Encode(JSON.stringify(header));
  return payload ? concat(writeU32(json.length), json, payload) : concat(writeU32(json.length), json);
}

export function decodeMessage(b: Uint8Array): Message {
  if (b.length < 4) throw new Error('message too short');
  const len = readU32(b, 0);
  if (4 + len > b.length) throw new Error('bad message header length');
  const header = JSON.parse(utf8Decode(b.subarray(4, 4 + len)));
  if (!header || typeof header.t !== 'string') throw new Error('message without type');
  return { header, payload: b.subarray(4 + len) };
}
