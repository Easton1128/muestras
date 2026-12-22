// 浏览器里代替 node:sqlite 的小数据库：只认 servidor.mjs 用到的几种 SQL，遇到不认识的直接报错
const lit = s => (s === '?' ? null : /^'.*'$/.test(s) ? { v: s.slice(1, -1).replace(/''/g, "'") } : /^-?\d+$/.test(s) ? { v: +s } : (() => { throw new Error('minidb 不认识的值：' + s); })());
const OP = { '=': (a, b) => a === b, '<>': (a, b) => a !== b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '<': (a, b) => a < b, '>': (a, b) => a > b };
function cond(s) {
  let m; s = s.trim();
  if ((m = /^\((.+)\)$/.exec(s))) { const L = m[1].split(' OR ').map(cond); return P => { const f = L.map(c => c(P)); return r => f.some(x => x(r)); }; }
  if ((m = /^(\w+) IS NOT NULL$/.exec(s))) return () => r => r[m[1]] != null;
  if ((m = /^(\w+) IN\((.+)\)$/.exec(s))) { const L = m[2].split(',').map(x => lit(x.trim()).v); return () => r => L.includes(r[m[1]]); }
  if ((m = /^(\w+)(<>|>=|<=|=|<|>)(\?|'.*'|\d+)$/.exec(s))) { const k = lit(m[3]); return P => { const v = k ? k.v : P(); return r => r[m[1]] != null && v != null && OP[m[2]](r[m[1]], v); }; }
  throw new Error('minidb 不认识的条件：' + s);
}
const donde = w => { const L = w ? w.split(' AND ').map(cond) : []; return P => { const f = L.map(c => c(P)); return r => f.every(x => x(r)); }; };
export class DatabaseSync {
  constructor() { this.estado = DatabaseSync.inicial || { tablas: {}, sec: {} }; DatabaseSync.inicial = null; this.def = {}; this.sucia = false; } // inicial：上次存下来的数据
  close() {}
  exec(sql) {
    for (const s of sql.split(';').map(x => x.trim()).filter(Boolean)) {
      let m;
      if (/^BEGIN/.test(s)) this.copia = JSON.parse(JSON.stringify(this.estado)); else if (s === 'COMMIT') this.copia = null; else if (s === 'ROLLBACK') { this.estado = this.copia; this.copia = null; }
      else if ((m = /^CREATE TABLE IF NOT EXISTS (\w+)\((.+)\)$/.exec(s))) {
        const d = { cols: [], por: {}, unicas: [], auto: null };
        for (const c of m[2].split(/,(?![^(]*\))/)) { const p = /^PRIMARY KEY\((.+)\)$/.exec(c); if (p) { d.unicas.push(p[1].split(',')); continue; } const n = c.split(' ')[0], f = / DEFAULT (\S+)/.exec(c); d.cols.push(n); d.por[n] = f ? lit(f[1]).v : null; if (/INTEGER PRIMARY KEY/.test(c)) d.auto = n; else if (/PRIMARY KEY|UNIQUE/.test(c)) d.unicas.push([n]); }
        this.def[m[1]] = d; this.estado.tablas[m[1]] ||= [];
      } else if (!/^(PRAGMA|CREATE INDEX)/.test(s)) throw new Error('minidb 不认识：' + s);
    }
  }
  prepare(sql) {
    const T = t => this.estado.tablas[t]; let m, f;
    if ((m = /^SELECT (.+?) FROM (\w+)(?: WHERE (.+?))?(?: GROUP BY (\w+))?(?: ORDER BY (.+?))?(?: LIMIT (\d+))?$/.exec(sql))) {
      const [, cols, t, w, g, o, lim] = m, filtro = donde(w), orden = o ? o.split(',').map(x => x.trim().split(' ')) : [];
      f = P => {
        let L = T(t).filter(filtro(P));
        if (g) { const G = new Map(); for (const r of L) G.set(r[g], (G.get(r[g]) || 0) + 1); return [...G].map(([k, n]) => ({ [g]: k, n })); }
        if (cols === 'count(*) n') return [{ n: L.length }];
        if (orden.length) L = [...L].sort((a, b) => { for (const [k, d] of orden) if (a[k] !== b[k]) return (a[k] == null ? -1 : b[k] == null ? 1 : a[k] < b[k] ? -1 : 1) * (d === 'DESC' ? -1 : 1); return 0; });
        if (lim) L = L.slice(0, +lim);
        return L.map(r => (cols === '*' ? { ...r } : cols === '1' ? { 1: 1 } : Object.fromEntries(cols.split(',').map(k => [k, r[k]]))));
      };
    } else if ((m = /^INSERT (OR IGNORE )?INTO (\w+)(?:\(([^)]*)\))? VALUES\((.+)\)$/.exec(sql))) {
      const [, ign, t, c, v] = m, vals = v.match(/'(?:[^']|'')*'|[^,]+/g).map(x => lit(x.trim()));
      f = P => {
        const d = this.def[t], r = { ...d.por }; (c ? c.split(',') : d.cols).forEach((k, i) => { r[k] = vals[i] ? vals[i].v : P(); });
        if (d.unicas.some(u => u.every(k => r[k] != null) && T(t).some(x => u.every(k => x[k] === r[k])))) { if (ign) return { changes: 0 }; throw new Error('UNIQUE constraint failed: ' + t); }
        if (d.auto) r[d.auto] = this.estado.sec[t] = (this.estado.sec[t] || 0) + 1;
        T(t).push(r); this.sucia = true; return { changes: 1, lastInsertRowid: r[d.auto] };
      };
    } else if ((m = /^UPDATE (\w+) SET (\w+)=(.+?) WHERE (.+)$/.exec(sql))) {
      const [, t, k, v, w] = m, filtro = donde(w), suma = v === `${k}+?`, js = v === "json_object('borrado',1)" ? { v: '{"borrado":1}' } : suma ? null : lit(v);
      f = P => { const x = js ? js.v : P(), L = T(t).filter(filtro(P)); for (const r of L) r[k] = suma ? r[k] + x : x; if (L.length) this.sucia = true; return { changes: L.length }; };
    } else if ((m = /^DELETE FROM (\w+) WHERE (.+)$/.exec(sql))) {
      const [, t, w] = m, filtro = donde(w); f = P => { const x = filtro(P), antes = T(t).length; this.estado.tablas[t] = T(t).filter(r => !x(r)); const n = antes - T(t).length; if (n) this.sucia = true; return { changes: n }; };
    } else throw new Error('minidb 不认识的语句：' + sql);
    const corre = a => { let i = 0; return f(() => { if (i >= a.length || a[i] === undefined) throw new TypeError('minidb 缺参数：' + sql); return a[i++]; }); };
    return { get: (...a) => corre(a)[0], all: (...a) => corre(a), run: (...a) => corre(a) };
  }
}
