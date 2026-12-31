// A websocket that leaves the server's close unanswered, as one whose network is slow or gone does: the runtime's own
// WebSocket, and `ws`, always answer it. Written on a raw connection, with only what the server tests send and get.
import { randomBytes } from 'node:crypto';
import { request } from 'node:http';
import type { Socket } from 'node:net';
import type { Harness } from './harness.ts';
import { waitFor } from './harness.ts';

const TEXT = 1;
const CLOSE = 8;

/** A client's frame: whole, and masked as every client's must be. */
function frame(opcode: number, payload: Buffer): Buffer {
  const size = payload.length < 126 ? Buffer.from([0x80 | payload.length]) : Buffer.from([0x80 | 126, payload.length >> 8, payload.length & 0xff]);
  const mask = randomBytes(4);
  return Buffer.concat([Buffer.from([0x80 | opcode]), size, mask, payload.map((b, i) => b ^ mask[i % 4]!)]);
}

export class QuietSocket {
  /** The texts it got. */
  readonly messages: string[] = [];
  /** The code the server closed it with; null while it has not. */
  closeCode: number | null = null;
  private unread = Buffer.alloc(0);

  private constructor(private socket: Socket) {
    socket.on('error', () => undefined);
    socket.on('data', (d: Buffer) => this.read(d));
  }

  static open(h: Harness, path: string, protocols: string[]): Promise<QuietSocket> {
    const headers = {
      connection: 'Upgrade',
      upgrade: 'websocket',
      'sec-websocket-version': '13',
      'sec-websocket-key': randomBytes(16).toString('base64'),
      'sec-websocket-protocol': protocols.join(', '),
    };
    return new Promise((resolve, reject) => {
      const req = request(h.url + path, { headers });
      req.on('error', reject);
      req.on('response', (res) => reject(new Error(`socket refused: ${res.statusCode}`)));
      req.on('upgrade', (_res, socket, head) => {
        const s = new QuietSocket(socket as Socket);
        s.read(head);
        resolve(s);
      });
      req.end();
    });
  }

  private read(d: Buffer) {
    this.unread = Buffer.concat([this.unread, d]);
    for (;;) {
      const b = this.unread;
      if (b.length < 2) return;
      const short = b[1]! & 0x7f;
      const start = short < 126 ? 2 : short === 126 ? 4 : 10;
      if (b.length < start) return;
      const length = short < 126 ? short : short === 126 ? b.readUInt16BE(2) : Number(b.readBigUInt64BE(2));
      if (b.length < start + length) return;
      const payload = b.subarray(start, start + length);
      this.unread = b.subarray(start + length);
      const opcode = b[0]! & 0x0f;
      if (opcode === TEXT) this.messages.push(payload.toString());
      if (opcode === CLOSE) this.closeCode = length >= 2 ? payload.readUInt16BE(0) : 1005;
    }
  }

  send(m: unknown) {
    this.socket.write(frame(TEXT, Buffer.from(JSON.stringify(m))));
  }

  /** The code the server closes it with. */
  async closed(): Promise<number> {
    await waitFor(async () => this.closeCode !== null, 5000);
    return this.closeCode!;
  }

  /** Drops the connection. */
  end() {
    this.socket.destroy();
  }
}
