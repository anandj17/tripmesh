import TcpSocket from 'react-native-tcp-socket';
import type { PeerInfo, Socket, Transport } from '../core';

type RNSocket = ReturnType<typeof TcpSocket.createConnection>;
type RNServer = ReturnType<typeof TcpSocket.createServer>;

const CONNECT_TIMEOUT_MS = 5000;
/** A stable port keeps a hotspot QR code valid across app restarts; falls back to any free port. */
export const PREFERRED_PORT = 47300;

function wrap(sock: RNSocket): Socket {
  sock.setNoDelay(true);
  return {
    send: (data) =>
      new Promise((resolve, reject) => {
        if (sock.destroyed) return reject(new Error('socket destroyed'));
        sock.write(data, undefined, (err) => (err ? reject(err) : resolve()));
      }),
    onData: (cb) =>
      sock.on('data', (d: unknown) => {
        if (typeof d === 'string') return; // we never set an encoding
        const b = d as Uint8Array;
        cb(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
      }),
    onClose: (cb) => sock.on('close', () => cb()),
    close: () => sock.destroy(),
  };
}

/** Opens a TCP connection, or rejects on error/timeout. */
export function probe(host: string, port: number, timeoutMs: number): Promise<RNSocket> {
  return new Promise((resolve, reject) => {
    let done = false;
    const sock = TcpSocket.createConnection({ host, port }, () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(sock);
    });
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      sock.destroy();
      reject(new Error('connect timeout'));
    }, timeoutMs);
    sock.on('error', (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(err);
    });
  });
}

export class TcpTransport implements Transport {
  private server: RNServer | null = null;

  async listen(onConnection: (s: Socket) => void): Promise<number> {
    try {
      return await this.listenOn(PREFERRED_PORT, onConnection);
    } catch {
      return this.listenOn(0, onConnection);
    }
  }

  connect(peer: PeerInfo): Promise<Socket> {
    return probe(peer.host, peer.port, CONNECT_TIMEOUT_MS).then(wrap);
  }

  stopListening(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => resolve());
      this.server = null;
      setTimeout(resolve, 500); // close() may not call back if nothing was connected
    });
  }

  private listenOn(port: number, onConnection: (s: Socket) => void): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = TcpSocket.createServer((sock) => {
        sock.on('error', () => {});
        onConnection(wrap(sock));
      });
      server.once('error', (e) => {
        try {
          server.close();
        } catch {
          // not listening
        }
        reject(e);
      });
      server.listen({ port, host: '0.0.0.0', reuseAddress: true }, () => {
        this.server = server;
        const addr = server.address();
        if (!addr || !addr.port) return reject(new Error('server has no port'));
        resolve(addr.port);
      });
    });
  }
}
