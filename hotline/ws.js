// A small WebSocket server (RFC 6455), so the hotline needs no npm packages, like the rest of Yojana Saathi.
// It handles what Twilio ConversationRelay uses: text messages, ping/pong and close.
const crypto = require('crypto');
const { EventEmitter } = require('events');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 1 << 20; // 1 MB is far more than any ConversationRelay message

class Socket extends EventEmitter {
  constructor(sock) {
    super();
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    this.parts = [];
    this.partLen = 0;
    this.open = true;
    sock.on('data', (d) => this.onData(d));
    sock.on('close', () => this.finish(1006));
    sock.on('error', () => this.finish(1006));
  }

  onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) {
        if (this.buf.length < 10) return;
        const big = this.buf.readBigUInt64BE(2);
        if (big > BigInt(MAX_MESSAGE)) return this.close(1009);
        len = Number(big); off = 10;
      }
      if (!masked) return this.close(1002); // browsers and Twilio always mask what they send
      if (len > MAX_MESSAGE) return this.close(1009);
      if (this.buf.length < off + 4 + len) return;
      const mask = this.buf.subarray(off, off + 4);
      const data = Buffer.from(this.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(off + 4 + len);
      this.frame(fin, op, data);
      if (!this.open) return;
    }
  }

  frame(fin, op, data) {
    if (op === 0x8) { // close: answer with a close and end
      const code = data.length >= 2 ? data.readUInt16BE(0) : 1000;
      return this.close(code);
    }
    if (op === 0x9) return this.write(0xa, data); // ping -> pong
    if (op === 0xa) return; // pong
    if (op === 0x1 || op === 0x2 || op === 0x0) {
      this.parts.push(data);
      this.partLen += data.length;
      if (this.partLen > MAX_MESSAGE) return this.close(1009);
      if (fin) {
        const msg = Buffer.concat(this.parts).toString('utf8');
        this.parts = []; this.partLen = 0;
        this.emit('message', msg);
      }
      return;
    }
    this.close(1002);
  }

  write(op, payload) {
    if (!this.open) return;
    const len = payload.length;
    let head;
    if (len < 126) { head = Buffer.from([0x80 | op, len]); }
    else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    this.sock.write(Buffer.concat([head, payload]));
  }

  send(text) { this.write(0x1, Buffer.from(String(text), 'utf8')); }

  close(code = 1000) {
    if (!this.open) return;
    const p = Buffer.alloc(2); p.writeUInt16BE(code, 0);
    this.write(0x8, p);
    this.sock.end();
    this.finish(code);
  }

  finish(code) {
    if (!this.open) return;
    this.open = false;
    this.emit('close', code);
  }
}

// Completes the WebSocket handshake for an HTTP 'upgrade' request. Returns a Socket, or null if refused.
function accept(req, sock) {
  const key = req.headers['sec-websocket-key'];
  const ok = String(req.headers.upgrade || '').toLowerCase() === 'websocket' && key && req.headers['sec-websocket-version'] === '13';
  if (!ok) { refuse(sock, 400, 'Bad Request'); return null; }
  const acceptKey = crypto.createHash('sha1').update(key + GUID).digest('base64');
  sock.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${acceptKey}`, '', ''].join('\r\n'));
  sock.setNoDelay(true);
  return new Socket(sock);
}

function refuse(sock, code, text) {
  sock.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

module.exports = { accept, refuse };
