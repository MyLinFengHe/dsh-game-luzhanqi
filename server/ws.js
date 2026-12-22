// Minimal RFC 6455 WebSocket server (text frames only) built on Node.js built-ins.
// One dependency-free module so the online room server can run from a plain Node image.
import crypto from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE_BYTES = 128 * 1024;

function encodeFrame(opcode, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload || '');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, data]);
}

export class WsConnection {
  constructor(socket, req, options = {}) {
    this.socket = socket;
    this.req = req;
    this.buffer = Buffer.alloc(0);
    this.frames = [];
    this.frameOpcode = 0;
    this.frameSize = 0;
    this.open = true;
    this.binding = null;
    this.closedFlag = false;
    this.lastActivity = Date.now();
    this.messageHandlers = new Set();
    this.closeHandlers = new Set();
    this.pingMs = options.pingIntervalMs || 25000;
    socket.on('data', (chunk) => this.feed(chunk));
    socket.on('close', () => this.markClosed());
    socket.on('error', () => this.markClosed());
    this.pingTimer = setInterval(() => {
      if (!this.open) return;
      if (Date.now() - this.lastActivity > this.pingMs * 2.5) {
        this.terminate();
        return;
      }
      this.sendFrame(0x9, Buffer.alloc(0));
    }, this.pingMs);
    if (typeof this.pingTimer.unref === 'function') this.pingTimer.unref();
  }

  onMessage(cb) {
    this.messageHandlers.add(cb);
  }

  onClose(cb) {
    this.closeHandlers.add(cb);
  }

  markClosed() {
    if (this.closedFlag) return;
    this.closedFlag = true;
    this.open = false;
    clearInterval(this.pingTimer);
    for (const cb of [...this.closeHandlers]) {
      try { cb(); } catch (_err) { /* ignore */ }
    }
  }

  sendFrame(opcode, payload) {
    if (!this.open) return;
    try {
      this.socket.write(encodeFrame(opcode, payload));
    } catch (_err) {
      this.terminate();
    }
  }

  /** Send one JSON object as a text frame. */
  send(obj) {
    if (!this.open) return;
    try {
      this.sendFrame(0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
    } catch (_err) {
      this.terminate();
    }
  }

  close(code = 1000, reason = '') {
    if (!this.open) return;
    const reasonBuf = Buffer.from(String(reason || ''), 'utf8').subarray(0, 100);
    const payload = Buffer.alloc(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    this.sendFrame(0x8, payload);
    try { this.socket.end(); } catch (_err) { /* ignore */ }
    this.markClosed();
  }

  terminate() {
    try { this.socket.destroy(); } catch (_err) { /* ignore */ }
    this.markClosed();
  }

  feed(chunk) {
    if (!this.open || !chunk || !chunk.length) return;
    this.buffer = Buffer.concat([this.buffer, chunk]);
    this.lastActivity = Date.now();
    while (this.open) {
      const buf = this.buffer;
      if (buf.length < 2) break;
      const b0 = buf[0];
      const b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < offset + 2) break;
        len = buf.readUInt16BE(offset);
        offset += 2;
      } else if (len === 127) {
        if (buf.length < offset + 8) break;
        const big = buf.readBigUInt64BE(offset);
        if (big > BigInt(MAX_MESSAGE_BYTES)) { this.terminate(); return; }
        len = Number(big);
        offset += 8;
      }
      if (len > MAX_MESSAGE_BYTES) { this.terminate(); return; }
      let mask = null;
      if (masked) {
        if (buf.length < offset + 4) break;
        mask = buf.subarray(offset, offset + 4);
        offset += 4;
      }
      if (buf.length < offset + len) break;
      const payload = Buffer.from(buf.subarray(offset, offset + len));
      if (mask) {
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      this.buffer = buf.subarray(offset + len);
      this.handleFrame(fin, opcode, payload);
    }
  }

  handleFrame(fin, opcode, payload) {
    if (opcode === 0x8) {
      let code = 1000;
      if (payload.length >= 2) code = payload.readUInt16BE(0);
      this.close(code, '');
      return;
    }
    if (opcode === 0x9) {
      this.sendFrame(0xA, payload);
      return;
    }
    if (opcode === 0xA) return;
    if (opcode === 0x1 || opcode === 0x2) {
      if (this.frameOpcode) { this.terminate(); return; }
      this.frameOpcode = opcode;
      this.frames = [payload];
      this.frameSize = payload.length;
    } else if (opcode === 0x0) {
      if (!this.frameOpcode) { this.terminate(); return; }
      this.frames.push(payload);
      this.frameSize += payload.length;
    } else {
      return;
    }
    if (this.frameSize > MAX_MESSAGE_BYTES) { this.terminate(); return; }
    if (!fin) return;
    const full = this.frames.length === 1 ? this.frames[0] : Buffer.concat(this.frames, this.frameSize);
    const op = this.frameOpcode;
    this.frames = [];
    this.frameSize = 0;
    this.frameOpcode = 0;
    if (op !== 0x1) {
      this.close(1003, 'text frames only');
      return;
    }
    const text = full.toString('utf8');
    for (const cb of [...this.messageHandlers]) {
      try { cb(text); } catch (_err) { this.close(1011, 'handler error'); return; }
    }
  }
}

/**
 * Attach a WebSocket endpoint to an http.Server.
 * `options.path` defaults to `/ws`; `options.onConnection(conn)` is called after the handshake.
 */
export function attachWebSocketServer(server, options = {}) {
  const path = options.path || '/ws';
  const connections = new Set();
  server.on('upgrade', (req, socket, head) => {
    let pathname;
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch (_err) {
      socket.destroy();
      return;
    }
    if (pathname !== path) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    const key = req.headers['sec-websocket-key'];
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    if (!key || upgrade !== 'websocket' || String(req.headers['sec-websocket-version']) !== '13') {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      socket.destroy();
      return;
    }
    let accept;
    try {
      accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    } catch (_err) {
      socket.destroy();
      return;
    }
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n'
      + 'Upgrade: websocket\r\n'
      + 'Connection: Upgrade\r\n'
      + 'Sec-WebSocket-Accept: ' + accept + '\r\n\r\n',
    );
    if (typeof socket.setNoDelay === 'function') socket.setNoDelay(true);
    const conn = new WsConnection(socket, req, options);
    connections.add(conn);
    conn.onClose(() => connections.delete(conn));
    if (typeof options.onConnection === 'function') options.onConnection(conn);
    if (head && head.length) conn.feed(head);
  });
  return {
    connections,
    close() {
      for (const conn of [...connections]) conn.terminate();
    },
  };
}
