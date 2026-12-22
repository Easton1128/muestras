// 让 servidor.mjs 原样在浏览器里跑：代替 Node 自带的 http、fs、path、crypto、Buffer。只实现它用到的部分。
const enc = new TextEncoder(), dec = new TextDecoder();

export class Buffer extends Uint8Array {
  static from(x, tipo = 'utf8') {
    if (typeof x !== 'string') return new Buffer(x);
    if (tipo === 'hex') return new Buffer((x.match(/[0-9a-f]{2}/gi) || []).map(h => parseInt(h, 16)));
    if (tipo === 'base64') {
      const b = x.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, ''), s = atob(b.length % 4 === 1 ? b.slice(0, -1) : b), r = new Buffer(s.length);
      for (let i = 0; i < s.length; i++) r[i] = s.charCodeAt(i);
      return r;
    }
    return new Buffer(enc.encode(x));
  }
  static concat(L) { const r = new Buffer(L.reduce((s, b) => s + b.length, 0)); let i = 0; for (const b of L) { r.set(b, i); i += b.length; } return r; }
  toString(tipo = 'utf8') {
    if (tipo === 'hex') return [...this].map(x => x.toString(16).padStart(2, '0')).join('');
    if (tipo === 'base64url') return btoa(String.fromCharCode(...this)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return dec.decode(this);
  }
}

const RAIZ = [], K = [];
for (let n = 2; K.length < 64; n++) { let primo = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { primo = false; break; } if (primo) { if (RAIZ.length < 8) RAIZ.push((n ** 0.5 % 1) * 2 ** 32 | 0); K.push((n ** (1 / 3) % 1) * 2 ** 32 | 0); } }
function sha256(d) {
  const largo = d.length, m = new Uint8Array(((largo + 8 >> 6) + 1) << 6), v = new DataView(m.buffer), H = [...RAIZ], w = new Int32Array(64), g = (x, n) => x >>> n | x << 32 - n;
  m.set(d); m[largo] = 128; v.setUint32(m.length - 8, Math.floor(largo / 2 ** 29)); v.setUint32(m.length - 4, largo << 3);
  for (let p = 0; p < m.length; p += 64) {
    for (let i = 0; i < 64; i++) w[i] = i < 16 ? v.getInt32(p + i * 4) : w[i - 16] + (g(w[i - 15], 7) ^ g(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 7] + (g(w[i - 2], 17) ^ g(w[i - 2], 19) ^ w[i - 2] >>> 10);
    let [a, b, c, e, f, h, i, j] = H;
    for (let t = 0; t < 64; t++) {
      const x = j + (g(f, 6) ^ g(f, 11) ^ g(f, 25)) + (f & h ^ ~f & i) + K[t] + w[t] | 0, y = (g(a, 2) ^ g(a, 13) ^ g(a, 22)) + (a & b ^ a & c ^ b & c) | 0;
      j = i; i = h; h = f; f = e + x | 0; e = c; c = b; b = a; a = x + y | 0;
    }
    [a, b, c, e, f, h, i, j].forEach((x, n) => { H[n] = H[n] + x | 0; });
  }
  const r = new Buffer(32), o = new DataView(r.buffer); H.forEach((x, n) => o.setInt32(n * 4, x)); return r;
}
export const crypto = {
  createHash: () => { const L = []; const o = { update: x => { L.push(Buffer.from(x)); return o; }, digest: t => { const r = sha256(Buffer.concat(L)); return t ? r.toString(t) : r; } }; return o; },
  randomBytes: n => globalThis.crypto.getRandomValues(new Buffer(n)),
  // 示范账号只存在访客自己的设备里，不是真账号；正式版用 Node 的 scrypt
  scryptSync: (p, sal, n) => { let r = Buffer.from(sal + ':' + p); for (let i = 0; i < 300; i++) r = sha256(r); return r.subarray(0, n); },
  timingSafeEqual: (a, b) => { if (a.length !== b.length) throw new RangeError('长度不同'); let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; },
};

const archivos = new Map();
export const fs = { archivos, mkdirSync() {}, writeFileSync: (f, b) => { archivos.set(f, b); }, existsSync: f => archivos.has(f), readFileSync: f => archivos.get(f), statSync: () => ({ isFile: () => true }) };
export const path = { sep: '/', join: (...p) => p.join('/').replace(/\/+/g, '/'), normalize: p => p, dirname: p => p.replace(/\/[^/]*$/, ''), extname: p => /\.\w+$/.exec(p)?.[0] || '' };
export const fileURLToPath = u => new URL(u).pathname;
export const http = { createServer: manejar => ({ manejar }) };

// 把一次请求交给服务程序，拿回状态、响应头和内容
export async function llamar(server, { metodo = 'GET', ruta, cabeceras = {}, cuerpo, ip = 'local' }) {
  const r = { status: 200, cab: {}, cuerpo: null }, pon = (k, v) => { r.cab[k.toLowerCase()] = v; };
  const req = { method: metodo, url: ruta, headers: cabeceras, socket: { remoteAddress: ip }, destroy() {}, async* [Symbol.asyncIterator]() { if (cuerpo) yield Buffer.from(cuerpo); } };
  const res = { headersSent: false, setHeader: pon, writeHead(s, h = {}) { r.status = s; for (const k in h) pon(k, h[k]); res.headersSent = true; }, end(x) { if (x != null) r.cuerpo = Buffer.from(x); } };
  await server.manejar(req, res);
  return r;
}
