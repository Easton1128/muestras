// 商家网站样板：批发店、餐馆、酒吧三套，共用一个后台。只用 Node 自带模块，不装任何依赖。
// 规则：价格、库存、满赠、起订额一律由服务器算，浏览器传来的金额只用来发现“价格刚变过”。
import { http, fs, path, crypto, Buffer, fileURLToPath } from './shim.js';
import { DatabaseSync } from './minidb.js';
import { TIENDAS, ARTICULOS, MENU_DIA } from './datos-demo.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(AQUI, 'web');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

class Falta extends Error { constructor(code, status = 400, extra = {}) { super(code); this.code = code; this.status = status; this.extra = extra; } }
const exigir = (cond, code, status, extra) => { if (!cond) throw new Falta(code, status, extra); };

// ---------- 纯函数（测试直接调用） ----------
export function horaMadrid(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
const aMin = s => { const [h, m] = s.split(':'); return +h * 60 + +m; };
const aHora = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const diaSemana = f => new Date(f + 'T12:00:00Z').getUTCDay();
const masDias = (f, n) => new Date(Date.parse(f + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const esFecha = f => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f + 'T12:00:00Z')) && masDias(f, 0) === f;

// 西班牙税号校验：DNI、NIE、CIF 都有校验位，能当场拦下打错的号；其他欧盟税号只查格式，交给店主人工看。
export function validarNif(x) {
  const v = String(x || '').toUpperCase().replace(/[\s.\-]/g, '').replace(/^ES(?=[A-Z0-9]{9}$)/, '');
  const L = 'TRWAGMYFPDXBNJZSQVHLCKE';
  let m;
  if ((m = /^([XYZ]?)(\d{7,8})([A-Z])$/.exec(v)) && (m[1] ? m[2].length === 7 : m[2].length === 8)) {
    const n = +((m[1] ? 'XYZ'.indexOf(m[1]) : '') + m[2]);
    return { ok: L[n % 23] === m[3], valor: v, tipo: m[1] ? 'NIE' : 'DNI' };
  }
  if ((m = /^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/.exec(v))) {
    let s = 0;
    [...m[2]].forEach((c, i) => { let d = +c; if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; } s += d; });
    const k = (10 - (s % 10)) % 10, letra = 'JABCDEFGHI'[k];
    const ok = 'PQRSNW'.includes(m[1]) ? m[3] === letra : 'ABEH'.includes(m[1]) ? m[3] === String(k) : m[3] === String(k) || m[3] === letra;
    return { ok, valor: v, tipo: 'CIF' };
  }
  if (/^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)[A-Z0-9]{8,12}$/.test(v)) return { ok: true, valor: v, tipo: 'UE', manual: true };
  return { ok: false, valor: v, tipo: '' };
}

// 从 Excel 粘贴的货号表：一行一个，货号和数量之间可以是制表符、分号、逗号或空格。
export function leerPegado(txt) {
  const lineas = [], errores = [];
  String(txt || '').split(/\r?\n/).slice(0, 500).forEach((l, i) => {
    const s = l.trim(); if (!s) return;
    const m = /^"?([A-Za-z0-9][A-Za-z0-9\-_.\/]*)"?\s*[\t;, ]\s*"?(\d{1,6})(?:[.,]0+)?"?(?:[\t;, ].*)?$/.exec(s);
    if (m) lineas.push({ ref: m[1].toUpperCase(), cant: +m[2], linea: i + 1 });
    else if (i === 0 && !/\d/.test(s.split(/[\t;,]/).pop())) return; // 第一行是表头
    else errores.push({ linea: i + 1, texto: s.slice(0, 60), motivo: 'formato' });
  });
  return { lineas, errores };
}

const telefono = x => { const v = String(x || '').replace(/[\s().\-]/g, ''); return /^\+?\d{9,15}$/.test(v) ? v : null; };
const waNumero = t => { const v = t.replace(/^\+|^00/, ''); return v.length === 9 ? '34' + v : v; };
const correo = x => { const v = String(x || '').trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length < 120 ? v : null; };
const texto = (x, max = 200) => String(x ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);
const entero = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const azar = (n = 18) => crypto.randomBytes(n).toString('base64url');

export function crearApp({ dbPath = ':memory:', ahora = () => new Date(), clave, limite = 60, docs, seguro = false } = {}) {
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
  CREATE TABLE IF NOT EXISTS articulos(tienda TEXT,id TEXT,orden INT,cat TEXT,ean TEXT,precio INT,lote INT DEFAULT 1,stock INT,agotado INT DEFAULT 0,datos TEXT,PRIMARY KEY(tienda,id));
  CREATE TABLE IF NOT EXISTS cierres(tienda TEXT,local TEXT,fecha TEXT,PRIMARY KEY(tienda,local,fecha));
  CREATE TABLE IF NOT EXISTS menudia(dia INT PRIMARY KEY,datos TEXT);
  CREATE TABLE IF NOT EXISTS pedidos(id INTEGER PRIMARY KEY,tienda TEXT,tipo TEXT,token TEXT UNIQUE,idem TEXT UNIQUE,cliente INT,fecha TEXT,hora TEXT,total INT,estado TEXT DEFAULT 'nuevo',datos TEXT,creado TEXT);
  CREATE TABLE IF NOT EXISTS reservas(id INTEGER PRIMARY KEY,tienda TEXT,local TEXT,token TEXT UNIQUE,idem TEXT UNIQUE,fecha TEXT,hora TEXT,pax INT,estado TEXT DEFAULT 'nuevo',datos TEXT,creado TEXT);
  CREATE TABLE IF NOT EXISTS clientes(id INTEGER PRIMARY KEY,email TEXT UNIQUE,clave TEXT,estado TEXT DEFAULT 'nuevo',datos TEXT,doc TEXT,creado TEXT);
  CREATE TABLE IF NOT EXISTS sesiones(h TEXT PRIMARY KEY,quien TEXT,cliente INT,caduca INT);
  CREATE INDEX IF NOT EXISTS r_dia ON reservas(tienda,local,fecha); CREATE INDEX IF NOT EXISTS p_dia ON pedidos(tienda,fecha);`);
  const q = sql => db.prepare(sql);
  if (!q('SELECT count(*) n FROM articulos').get().n) {
    const ins = q('INSERT INTO articulos(tienda,id,orden,cat,ean,precio,lote,stock,datos) VALUES(?,?,?,?,?,?,?,?,?)');
    for (const [t, L] of Object.entries(ARTICULOS)) L.forEach((a, i) => { const { id, cat, ean = null, precio, lote = 1, stock = null, ...d } = a; ins.run(t, id, i, cat, ean, precio, lote, stock, JSON.stringify(d)); });
    MENU_DIA.forEach((m, i) => q('INSERT INTO menudia VALUES(?,?)').run(i + 1, JSON.stringify(m)));
  }
  const claveHash = hash('panel:' + clave);
  const tx = fn => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const hoy = () => horaMadrid(ahora());
  const art = a => a && ({ id: a.id, cat: a.cat, ean: a.ean, precio: a.precio, lote: a.lote, stock: a.stock, agotado: !!a.agotado, ...JSON.parse(a.datos) });
  const articulos = t => q('SELECT * FROM articulos WHERE tienda=? ORDER BY orden').all(t).map(art);

  // 个人资料保留 180 天，之后只留金额和人数
  const limpiar = () => { const tope = masDias(hoy().fecha, -180); for (const t of ['pedidos', 'reservas']) q(`UPDATE ${t} SET datos=json_object('borrado',1) WHERE creado<?`).run(tope); q('DELETE FROM sesiones WHERE caduca<?').run(+ahora()); };
  limpiar();

  // ---------- 时段与座位 ----------
  function tramos(tid, tipo, fecha, local, pax = 1, ignorar = 0) {
    const T = TIENDAS[tid], L = T.locales.find(l => l.id === local);
    exigir(L, 'local'); exigir(esFecha(fecha), 'fecha');
    const h = hoy(), dias = Math.round((Date.parse(fecha) - Date.parse(h.fecha)) / 864e5);
    if (dias < 0 || dias > 60 || !L.horario[diaSemana(fecha)]?.length) return [];
    if (q("SELECT 1 FROM cierres WHERE tienda=? AND local=? AND fecha=?").get(tid, local, fecha)) return [];
    const reserva = tipo === 'mesa' || tipo === 'grupo';
    const ocup = reserva ? q("SELECT hora,pax FROM reservas WHERE tienda=? AND local=? AND fecha=? AND estado<>'cancelado' AND id<>?").all(tid, local, fecha, ignorar) : [];
    const cocina = reserva ? {} : Object.fromEntries(q("SELECT hora,count(*) n FROM pedidos WHERE tienda=? AND fecha=? AND estado<>'cancelado' AND tipo IN('recogida','domicilio') GROUP BY hora").all(tid, fecha).map(x => [x.hora, x.n]));
    const out = [];
    for (const [a, b] of L.horario[diaSemana(fecha)]) for (let m = aMin(a); m <= aMin(b) - (reserva ? 60 : 15); m += 30) {
      if (dias * 1440 + m - h.min < T.antelacion[tipo]) continue;
      let libre = true;
      if (reserva) for (let t = m; t < m + T.duracion && libre; t += 30) libre = ocup.reduce((s, r) => s + (aMin(r.hora) <= t && t < aMin(r.hora) + T.duracion ? r.pax : 0), 0) + pax <= L.plazas;
      else libre = (cocina[aHora(m)] || 0) < T.pedidosPorTramo;
      out.push({ hora: aHora(m), libre });
    }
    return out;
  }
  const exigirTramo = (tid, tipo, fecha, hora, local, pax) => { const s = tramos(tid, tipo, fecha, local, pax).find(x => x.hora === hora); exigir(s, 'hora_no_disponible', 409); exigir(s.libre, tipo === 'mesa' || tipo === 'grupo' ? 'sin_plazas' : 'hora_llena', 409); };

  // ---------- 下单、订位 ----------
  function contacto(b, { conCorreo = false } = {}) {
    const nombre = texto(b.nombre, 60), tel = telefono(b.telefono);
    exigir(nombre.length >= 2, 'nombre'); exigir(tel, 'telefono'); exigir(b.acepto === true, 'acepto');
    const email = b.email ? correo(b.email) : null; exigir(!(b.email && !email) && !(conCorreo && !email), 'email');
    return { nombre, telefono: tel, email, nota: texto(b.nota, 300), idioma: ['es', 'en', 'zh'].includes(b.idioma) ? b.idioma : 'es' };
  }
  const idem = b => { exigir(typeof b.idem === 'string' && /^[\w-]{12,60}$/.test(b.idem), 'idem'); return b.idem; };
  const repetido = (tabla, k) => q(`SELECT * FROM ${tabla} WHERE idem=?`).get(k);
  const PRE = { restaurante: 'R', bar: 'B', mayorista: 'M' };
  const codigo = (t, id) => `${PRE[t]}-${String(id).padStart(4, '0')}`;
  const verPedido = p => ({ codigo: codigo(p.tienda, p.id), token: p.token, tipo: p.tipo, fecha: p.fecha, hora: p.hora, total: p.total, estado: p.estado, creado: p.creado, ...JSON.parse(p.datos) });
  const verReserva = r => ({ codigo: codigo(r.tienda, r.id), token: r.token, local: r.local, fecha: r.fecha, hora: r.hora, pax: r.pax, estado: r.estado, creado: r.creado, ...JSON.parse(r.datos) });
  const guardarPedido = (tienda, tipo, b, fecha, hora, total, datos, cliente = null) => {
    const r = q('INSERT INTO pedidos(tienda,tipo,token,idem,cliente,fecha,hora,total,datos,creado) VALUES(?,?,?,?,?,?,?,?,?,?)').run(tienda, tipo, azar(), idem(b), cliente, fecha, hora, total, JSON.stringify(datos), ahora().toISOString());
    return verPedido(q('SELECT * FROM pedidos WHERE id=?').get(r.lastInsertRowid));
  };
  function lineasDe(tid, L, { lote = false } = {}) {
    exigir(Array.isArray(L) && L.length && L.length <= 300, 'carrito_vacio');
    const juntas = new Map();
    for (const l of L) { exigir(l && typeof l.id === 'string' && entero(l.cant, 1, 9999), 'cantidad'); const k = l.id + '|' + texto(l.nota, 80); juntas.set(k, { id: l.id, nota: texto(l.nota, 80), cant: (juntas.get(k)?.cant || 0) + l.cant }); }
    const sin = [], out = [], porId = {};
    for (const l of juntas.values()) {
      const a = art(q('SELECT * FROM articulos WHERE tienda=? AND id=?').get(tid, l.id)); exigir(a, 'articulo', 400, { id: l.id });
      porId[a.id] = (porId[a.id] || 0) + l.cant;
      if (a.agotado || (a.stock != null && a.stock < porId[a.id])) sin.push({ id: a.id, stock: a.agotado ? 0 : a.stock });
      if (lote) exigir(l.cant % a.lote === 0, 'lote', 400, { id: a.id, lote: a.lote });
      out.push({ id: a.id, nombre: a.nombre, cant: l.cant, precio: a.precio, nota: l.nota });
    }
    exigir(!sin.length, 'agotado', 409, { articulos: sin });
    return { lineas: out, suma: out.reduce((s, l) => s + l.cant * l.precio, 0) };
  }
  const restar = (tid, L, signo = -1) => { for (const l of L) q('UPDATE articulos SET stock=stock+? WHERE tienda=? AND id=? AND stock IS NOT NULL').run(signo * l.cant, tid, l.id); };
  const mismoTotal = (b, total) => exigir(b.total === total, 'total_cambiado', 409, { total });

  function pedidoRestaurante(b) {
    const T = TIENDAS.restaurante; const ya = repetido('pedidos', idem(b)); if (ya) return verPedido(ya);
    exigir(['recogida', 'domicilio'].includes(b.modo), 'modo');
    const c = contacto(b); const { lineas, suma } = lineasDe('restaurante', b.lineas);
    let envio = 0, direccion = null;
    if (b.modo === 'domicilio') {
      const z = T.zonas[String(b.cp || '').trim()]; exigir(z, 'zona'); exigir(suma >= z.minimo, 'minimo_zona', 400, { minimo: z.minimo });
      direccion = texto(b.direccion, 160); exigir(direccion.length >= 6 && /\d/.test(direccion), 'direccion'); envio = z.envio;
    }
    exigirTramo('restaurante', b.modo, b.fecha, b.hora, T.locales[0].id);
    const total = suma + envio; mismoTotal(b, total);
    exigir(['efectivo', 'tarjeta'].includes(b.pago), 'pago');
    let cambioDe = null; if (b.pago === 'efectivo' && b.cambioDe) { exigir(entero(b.cambioDe, total, 50000), 'cambio'); cambioDe = b.cambioDe; }
    return guardarPedido('restaurante', b.modo, b, b.fecha, b.hora, total, { ...c, lineas, suma, envio, regalo: suma >= T.regalo.desde ? T.regalo.nombre : null, direccion, cp: direccion ? String(b.cp).trim() : null, pago: b.pago, cambioDe });
  }
  function pedidoBar(b) {
    const ya = repetido('pedidos', idem(b)); if (ya) return verPedido(ya);
    const c = contacto(b); const { lineas, suma } = lineasDe('bar', b.lineas);
    exigir(lineas.every(l => q("SELECT cat FROM articulos WHERE tienda='bar' AND id=?").get(l.id).cat === 'barra'), 'articulo');
    const L = TIENDAS.bar.locales.find(l => l.id === b.local); exigir(L, 'local'); mismoTotal(b, suma); restar('bar', lineas);
    return guardarPedido('bar', 'encargo', b, null, null, suma, { ...c, lineas, suma, local: b.local });
  }
  function reservar(tid, b) {
    const T = TIENDAS[tid]; const ya = repetido('reservas', idem(b)); if (ya) return verReserva(ya);
    const c = contacto(b); const tipo = T.tiposReserva[b.tipo]; exigir(tipo, 'tipo');
    const adultos = b.adultos, ninos = b.ninos ?? 0; exigir(entero(adultos, 1, 40) && entero(ninos, 0, 20), 'personas');
    const pax = adultos + ninos; exigir(pax >= tipo.min, 'minimo_personas', 400, { minimo: tipo.min }); exigir(pax <= T.maxPax, 'maximo_personas', 400, { maximo: T.maxPax });
    exigirTramo(tid, tipo.grupo ? 'grupo' : 'mesa', b.fecha, b.hora, b.local, pax);
    if (tipo.fechas) exigir(b.fecha >= tipo.fechas[0] && b.fecha <= tipo.fechas[1], 'fuera_de_fechas', 400, { fechas: tipo.fechas });
    if (tipo.noFestivo) exigir(!T.festivos.includes(b.fecha), 'no_festivo');
    let previsto = null;
    if (tipo.bufe) { const p = precioBufe(b.fecha, b.hora); previsto = (adultos - (tipo.gratis || 0)) * p.adulto + ninos * p.nino; }
    if (tipo.precio) previsto = pax * tipo.precio;
    const r = q('INSERT INTO reservas(tienda,local,token,idem,fecha,hora,pax,datos,creado) VALUES(?,?,?,?,?,?,?,?,?)').run(tid, b.local, azar(), b.idem, b.fecha, b.hora, pax, JSON.stringify({ ...c, tipo: b.tipo, adultos, ninos, previsto }), ahora().toISOString());
    return verReserva(q('SELECT * FROM reservas WHERE id=?').get(r.lastInsertRowid));
  }
  function precioBufe(fecha, hora) { const P = TIENDAS.restaurante.bufe, d = diaSemana(fecha); return d === 0 || d === 6 || TIENDAS.restaurante.festivos.includes(fecha) || (d === 5 && aMin(hora) >= 1080) ? P.finde : P.laborable; }

  // ---------- 批发 ----------
  const claveScrypt = (p, sal = azar(12)) => sal + ':' + crypto.scryptSync(p, sal, 32).toString('hex');
  const claveOk = (p, g) => { const [s, h] = g.split(':'); return crypto.timingSafeEqual(Buffer.from(h, 'hex'), crypto.scryptSync(p, s, 32)); };
  function registrar(b) {
    const email = correo(b.email); exigir(email, 'email'); const empresa = texto(b.empresa, 90); exigir(empresa.length >= 2, 'empresa');
    const nif = validarNif(b.nif); exigir(nif.ok, 'nif'); const c = contacto({ ...b, email });
    exigir(typeof b.clave === 'string' && b.clave.length >= 8 && b.clave.length <= 100, 'clave');
    exigir(!q('SELECT 1 FROM clientes WHERE email=?').get(email), 'email_usado', 409);
    exigir(typeof b.doc === 'string', 'doc'); const buf = Buffer.from(b.doc.replace(/^data:[^,]*,/, ''), 'base64'); exigir(buf.length > 100 && buf.length <= 5e6, 'doc_tamano');
    const cab = buf.subarray(0, 4).toString('hex'), ext = cab === '25504446' ? 'pdf' : cab.startsWith('ffd8ff') ? 'jpg' : cab === '89504e47' ? 'png' : null; exigir(ext, 'doc_formato');
    const doc = azar(16) + '.' + ext; if (docs) { fs.mkdirSync(docs, { recursive: true }); fs.writeFileSync(path.join(docs, doc), buf); }
    const r = q('INSERT INTO clientes(email,clave,datos,doc,creado) VALUES(?,?,?,?,?)').run(email, claveScrypt(b.clave), JSON.stringify({ empresa, nif: nif.valor, nifTipo: nif.tipo, nombre: c.nombre, telefono: c.telefono, recargo: b.recargo === true, idioma: c.idioma, direccion: texto(b.direccion, 160) }), doc, ahora().toISOString());
    return +r.lastInsertRowid;
  }
  const verCliente = c => c && ({ id: c.id, email: c.email, estado: c.estado, creado: c.creado, ...JSON.parse(c.datos) });
  function totalesMayor(suma, recargo) {
    const T = TIENDAS.mayorista, envio = suma >= T.envioGratis ? 0 : T.envio, base = suma + envio;
    const iva = Math.round(base * 0.21), re = recargo ? Math.round(suma * 0.052) : 0;
    return { suma, envio, iva, recargo: re, total: base + iva + re };
  }
  function pedidoMayor(cli, b) {
    const ya = repetido('pedidos', idem(b)); if (ya) { exigir(ya.cliente === cli.id, 'idem', 409); return verPedido(ya); }
    const { lineas, suma } = lineasDe('mayorista', b.lineas, { lote: true }); const T = TIENDAS.mayorista;
    exigir(suma >= T.minimo, 'minimo', 400, { minimo: T.minimo, falta: T.minimo - suma });
    const t = totalesMayor(suma, cli.recargo); mismoTotal(b, t.total); const direccion = texto(b.direccion || cli.direccion, 160); exigir(direccion.length >= 6, 'direccion');
    restar('mayorista', lineas);
    return guardarPedido('mayorista', 'mayor', b, null, null, t.total, { nombre: cli.nombre, empresa: cli.empresa, nif: cli.nif, telefono: cli.telefono, email: cli.email, idioma: cli.idioma, nota: texto(b.nota, 300), direccion, lineas, ...t }, cli.id);
  }
  const enCarro = (a, cant) => { // 补货时按整箱取整，再按现货封顶
    const max = a.agotado ? 0 : Math.floor(a.stock / a.lote) * a.lote, pedido = Math.ceil(cant / a.lote) * a.lote, final = Math.min(max, pedido);
    return { id: a.id, cant: final, pedido: cant, motivo: final === 0 ? 'agotado' : final < pedido ? 'stock' : pedido !== cant ? 'lote' : null };
  };

  // ---------- 会话 ----------
  const abrir = (quien, cliente, horas) => { const t = azar(24); q('INSERT INTO sesiones VALUES(?,?,?,?)').run(hash(t), quien, cliente, +ahora() + horas * 36e5); return t; };
  const cookies = r => Object.fromEntries((r.headers.cookie || '').split(';').map(x => x.trim().split('=')).filter(x => x[1]));
  const sesion = (r, quien) => { const t = cookies(r)['s_' + quien]; return t ? q('SELECT * FROM sesiones WHERE h=? AND quien=? AND caduca>?').get(hash(t), quien, +ahora()) : null; };
  const galleta = (res, quien, t, horas) => res.setHeader('Set-Cookie', `s_${quien}=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${horas * 3600}${seguro ? '; Secure' : ''}`);
  const cliente = r => { const s = sesion(r, 'cli'); return s ? verCliente(q('SELECT * FROM clientes WHERE id=?').get(s.cliente)) : null; };

  // ---------- 给顾客的 WhatsApp 回复：店主点一下就能发，不用自己写西语 ----------
  function mensaje(clase, x, estado) {
    const T = TIENDAS[x.tienda], i = x.idioma || 'es', n = x.nombre || '', cuando = x.fecha ? `${x.fecha.split('-').reverse().slice(0, 2).join('/')} ${x.hora}` : '';
    const M = {
      reserva: { aceptado: { es: `Hola ${n}, tu reserva ${x.codigo} está confirmada: ${cuando}, ${x.pax} personas. ¡Te esperamos!`, en: `Hi ${n}, your booking ${x.codigo} is confirmed: ${cuando}, ${x.pax} people. See you then!`, zh: `您好 ${n}，订位 ${x.codigo} 已确认：${cuando}，${x.pax} 位。` }, cancelado: { es: `Hola ${n}, sentimos no poder atender tu reserva ${x.codigo} (${cuando}). ¿Te va bien otra hora?`, en: `Hi ${n}, sorry, we can't take your booking ${x.codigo} (${cuando}). Would another time work?`, zh: `您好 ${n}，抱歉，订位 ${x.codigo}（${cuando}）安排不了，换个时间可以吗？` } },
      pedido: { aceptado: { es: `Hola ${n}, hemos aceptado tu pedido ${x.codigo}${cuando ? ` para ${cuando}` : ''}. Total: ${eur(x.total || 0)}.`, en: `Hi ${n}, we've accepted your order ${x.codigo}${cuando ? ` for ${cuando}` : ''}. Total: ${eur(x.total || 0)}.`, zh: `您好 ${n}，订单 ${x.codigo} 已接单${cuando ? `，时间 ${cuando}` : ''}，合计 ${eur(x.total || 0)}。` }, listo: { es: `Hola ${n}, tu pedido ${x.codigo} ya está listo.`, en: `Hi ${n}, your order ${x.codigo} is ready.`, zh: `您好 ${n}，订单 ${x.codigo} 已经准备好了。` }, cancelado: { es: `Hola ${n}, no podemos preparar tu pedido ${x.codigo}. Perdona las molestias.`, en: `Hi ${n}, we can't prepare your order ${x.codigo}. Sorry for the trouble.`, zh: `您好 ${n}，订单 ${x.codigo} 做不了，抱歉。` } },
      cliente: { aceptado: { es: `Hola ${n}, tu cuenta de profesional en ${T?.nombre} ya está activa. Ya puedes ver precios y hacer pedidos.`, en: `Hi ${n}, your trade account at ${T?.nombre} is active. You can now see prices and order.`, zh: `您好 ${n}，您的批发账号已开通，可以看价格和下单了。` }, cancelado: { es: `Hola ${n}, no hemos podido validar tu documentación. ¿Puedes enviarnos el modelo 036/037 o el CIF?`, en: `Hi ${n}, we couldn't validate your document. Could you send us your business registration?`, zh: `您好 ${n}，资料没有通过审核，请再发一份营业证明。` } },
    }[clase][estado];
    return M && x.telefono ? `https://wa.me/?text=${encodeURIComponent(M[i] || M.es)}` : null;
  }
  const conMensajes = (clase, x, T) => ({ ...x, clase, tienda: T, wa: Object.fromEntries(['aceptado', 'listo', 'cancelado'].map(e => [e, mensaje(clase, { ...x, tienda: T }, e)]).filter(y => y[1])) });

  // ---------- 接口 ----------
  const golpes = new Map();
  function frenar(ip, max = limite) { const k = ip + '|' + max, t = +ahora(), L = (golpes.get(k) || []).filter(x => t - x < 60000); exigir(L.length < max, 'demasiado', 429); L.push(t); golpes.set(k, L); if (golpes.size > 5000) golpes.clear(); }
  const publico = (tid, r) => {
    const { zonas, ...T } = TIENDAS[tid], h = hoy(), cli = tid === 'mayorista' ? cliente(r) : null, ve = tid !== 'mayorista' || cli?.estado === 'aceptado';
    const L = articulos(tid).map(a => ve ? a : { ...a, precio: null, stock: null, hay: !a.agotado && a.stock > 0 });
    const cierres = q('SELECT local,fecha FROM cierres WHERE tienda=? AND fecha>=?').all(tid, h.fecha);
    const abierto = Object.fromEntries((T.locales || []).map(l => [l.id, !cierres.some(c => c.local === l.id && c.fecha === h.fecha) && (l.horario[diaSemana(h.fecha)] || []).some(([a, b]) => h.min >= aMin(a) && h.min < aMin(b))]));
    return { ...T, zonas, articulos: L, cierres, hoy: h.fecha, ahora: aHora(h.min), abierto, ...(tid === 'bar' ? { menuDia: q('SELECT * FROM menudia ORDER BY dia').all().map(m => ({ dia: m.dia, ...JSON.parse(m.datos) })) } : {}), ...(tid === 'mayorista' ? { cliente: cli } : {}) };
  };

  const RUTAS = {
    'GET /api/info': (r, u) => { const t = u.searchParams.get('t'); exigir(TIENDAS[t], 'tienda', 404); return publico(t, r); },
    'GET /api/tramos': (r, u) => { const p = u.searchParams, t = p.get('t'); exigir(TIENDAS[t]?.locales, 'tienda', 404); const tipo = p.get('tipo'); exigir(TIENDAS[t].antelacion[tipo] != null, 'tipo'); const pax = +p.get('pax') || 1; return { tramos: tramos(t, tipo, p.get('fecha'), p.get('local'), pax) }; },
    'POST /api/restaurante/pedido': (r, u, b) => tx(() => pedidoRestaurante(b)),
    'POST /api/bar/encargo': (r, u, b) => tx(() => pedidoBar(b)),
    'POST /api/reserva': (r, u, b) => { exigir(TIENDAS[b.tienda]?.tiposReserva, 'tienda', 404); return tx(() => reservar(b.tienda, b)); },
    'GET /api/mio': (r, u) => { const k = u.searchParams.get('k') || ''; const p = q('SELECT * FROM pedidos WHERE token=?').get(k), s = q('SELECT * FROM reservas WHERE token=?').get(k); exigir(p || s, 'no_existe', 404); return p ? { clase: 'pedido', tienda: p.tienda, ...verPedido(p) } : { clase: 'reserva', tienda: s.tienda, ...verReserva(s) }; },
    'POST /api/mio/cancelar': (r, u, b) => tx(() => { const s = q('SELECT * FROM reservas WHERE token=?').get(String(b.k || '')); exigir(s, 'no_existe', 404); if (s.estado === 'cancelado') return verReserva(s); const h = hoy(); exigir(s.fecha > h.fecha || (s.fecha === h.fecha && aMin(s.hora) - h.min >= 120), 'tarde_para_cancelar', 409); q("UPDATE reservas SET estado='cancelado' WHERE id=?").run(s.id); return verReserva(q('SELECT * FROM reservas WHERE id=?').get(s.id)); }),
    'POST /api/mayorista/alta': (r, u, b, res) => { const id = registrar(b); galleta(res, 'cli', abrir('cli', id, 720), 720); return { cliente: verCliente(q('SELECT * FROM clientes WHERE id=?').get(id)) }; },
    'POST /api/mayorista/entrar': (r, u, b, res) => { frenar('login' + r.socket.remoteAddress, 10); const c = q('SELECT * FROM clientes WHERE email=?').get(correo(b.email) || ''); exigir(c && typeof b.clave === 'string' && b.clave.length <= 100 && claveOk(b.clave, c.clave), 'acceso', 401); galleta(res, 'cli', abrir('cli', c.id, 720), 720); return { cliente: verCliente(c) }; },
    'POST /api/mayorista/salir': (r, u, b, res) => { const t = cookies(r).s_cli; if (t) q('DELETE FROM sesiones WHERE h=?').run(hash(t)); galleta(res, 'cli', '', 0); return {}; },
    'POST /api/mayorista/pegar': (r, u, b) => { const c = cliente(r); exigir(c?.estado === 'aceptado', 'sin_acceso', 403); const { lineas, errores } = leerPegado(b.texto), out = []; for (const l of lineas) { const a = art(q("SELECT * FROM articulos WHERE tienda='mayorista' AND (id=? OR ean=?)").get(l.ref, l.ref)); if (!a) errores.push({ linea: l.linea, texto: l.ref, motivo: 'no_existe' }); else if (l.cant < 1) errores.push({ linea: l.linea, texto: l.ref, motivo: 'cantidad' }); else out.push(enCarro(a, l.cant)); } return { lineas: out, errores: errores.sort((x, y) => x.linea - y.linea) }; },
    'POST /api/mayorista/pedido': (r, u, b) => { const c = cliente(r); exigir(c?.estado === 'aceptado', 'sin_acceso', 403); return tx(() => pedidoMayor(c, b)); },
    'GET /api/mayorista/pedidos': r => { const c = cliente(r); exigir(c, 'sin_acceso', 403); return { pedidos: q('SELECT * FROM pedidos WHERE cliente=? ORDER BY id DESC LIMIT 30').all(c.id).map(verPedido) }; },
    'POST /api/mayorista/repetir': (r, u, b) => { const c = cliente(r); exigir(c?.estado === 'aceptado', 'sin_acceso', 403); const p = q('SELECT * FROM pedidos WHERE token=? AND cliente=?').get(String(b.k || ''), c.id); exigir(p, 'no_existe', 404); return { lineas: JSON.parse(p.datos).lineas.map(l => { const a = art(q("SELECT * FROM articulos WHERE tienda='mayorista' AND id=?").get(l.id)); return a ? enCarro(a, l.cant) : { id: l.id, cant: 0, motivo: 'agotado' }; }) }; },

    'POST /api/panel/entrar': (r, u, b, res) => { frenar('panel' + r.socket.remoteAddress, 8); exigir(crypto.timingSafeEqual(Buffer.from(hash('panel:' + String(b.clave || ''))), Buffer.from(claveHash)), 'acceso', 401); galleta(res, 'panel', abrir('panel', null, 24 * 14), 24 * 14); return {}; },
    'GET /panel/datos': () => {
      const h = hoy(); return { hoy: h.fecha, tiendas: Object.fromEntries(Object.entries(TIENDAS).map(([k, t]) => [k, { nombreZh: t.nombreZh, locales: t.locales?.map(l => ({ id: l.id, nombre: l.nombre })) || [], tipos: t.tiposReserva || {} }])),
        pedidos: q('SELECT * FROM pedidos ORDER BY id DESC LIMIT 80').all().map(p => conMensajes('pedido', verPedido(p), p.tienda)),
        reservas: q('SELECT * FROM reservas WHERE fecha>=? ORDER BY fecha,hora LIMIT 200').all(h.fecha).map(s => conMensajes('reserva', verReserva(s), s.tienda)),
        clientes: q('SELECT * FROM clientes ORDER BY id DESC LIMIT 80').all().map(c => conMensajes('cliente', { ...verCliente(c), codigo: 'C-' + c.id }, 'mayorista')),
        articulos: Object.fromEntries(Object.keys(TIENDAS).map(t => [t, articulos(t)])), menuDia: q('SELECT * FROM menudia ORDER BY dia').all().map(m => ({ dia: m.dia, ...JSON.parse(m.datos) })), cierres: q('SELECT * FROM cierres WHERE fecha>=? ORDER BY fecha').all(h.fecha) };
    },
    'POST /panel/estado': (r, u, b) => tx(() => {
      const tabla = { pedido: 'pedidos', reserva: 'reservas', cliente: 'clientes' }[b.clase]; exigir(tabla && ['nuevo', 'aceptado', 'listo', 'entregado', 'cancelado'].includes(b.estado), 'estado');
      const x = b.clase === 'cliente' ? q('SELECT * FROM clientes WHERE id=?').get(+b.id || 0) : q(`SELECT * FROM ${tabla} WHERE token=?`).get(String(b.k || '')); exigir(x, 'no_existe', 404);
      if (b.clase === 'pedido' && x.tipo !== 'recogida' && x.tipo !== 'domicilio' && (x.estado === 'cancelado') !== (b.estado === 'cancelado')) {
        const L = JSON.parse(x.datos).lineas; if (x.estado === 'cancelado') lineasDe(x.tienda, L); restar(x.tienda, L, b.estado === 'cancelado' ? 1 : -1); // 取消退回库存，恢复再扣
      }
      if (b.clase === 'reserva' && x.estado === 'cancelado' && b.estado !== 'cancelado') { const T = TIENDAS[x.tienda].tiposReserva[JSON.parse(x.datos).tipo]; exigirTramo(x.tienda, T?.grupo ? 'grupo' : 'mesa', x.fecha, x.hora, x.local, x.pax); }
      q(`UPDATE ${tabla} SET estado=? WHERE id=?`).run(b.estado, x.id); return {};
    }),
    'POST /panel/articulo': (r, u, b) => { const a = q('SELECT * FROM articulos WHERE tienda=? AND id=?').get(String(b.tienda), String(b.id)); exigir(a, 'no_existe', 404); if (b.precio != null) { exigir(entero(b.precio, 1, 1e6), 'precio'); q('UPDATE articulos SET precio=? WHERE tienda=? AND id=?').run(b.precio, a.tienda, a.id); } if (b.agotado != null) q('UPDATE articulos SET agotado=? WHERE tienda=? AND id=?').run(b.agotado ? 1 : 0, a.tienda, a.id); if (b.stock != null && a.stock != null) { exigir(entero(b.stock, 0, 1e6), 'stock'); q('UPDATE articulos SET stock=? WHERE tienda=? AND id=?').run(b.stock, a.tienda, a.id); } return {}; },
    'POST /panel/menudia': (r, u, b) => { exigir(entero(b.dia, 1, 5), 'dia'); const d = {}; for (const k of ['primeros', 'segundos']) { exigir(Array.isArray(b[k]) && b[k].length >= 1 && b[k].length <= 6, 'platos'); d[k] = b[k].map(x => texto(x, 90)).filter(Boolean); exigir(d[k].length, 'platos'); } q('UPDATE menudia SET datos=? WHERE dia=?').run(JSON.stringify(d), b.dia); return {}; },
    'POST /panel/cierre': (r, u, b) => { exigir(TIENDAS[b.tienda]?.locales?.some(l => l.id === b.local) && esFecha(b.fecha), 'fecha'); if (b.cerrar) { q('INSERT OR IGNORE INTO cierres VALUES(?,?,?)').run(b.tienda, b.local, b.fecha); return { afectadas: q("SELECT count(*) n FROM reservas WHERE tienda=? AND local=? AND fecha=? AND estado<>'cancelado'").get(b.tienda, b.local, b.fecha).n }; } q('DELETE FROM cierres WHERE tienda=? AND local=? AND fecha=?').run(b.tienda, b.local, b.fecha); return { afectadas: 0 }; },
  };

  const server = http.createServer(async (req, res) => {
    const enviar = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'; form-action 'self'; base-uri 'none'");
    try {
      const u = new URL(req.url, 'http://x'), ruta = `${req.method} ${u.pathname}`;
      if (u.pathname.startsWith('/panel/')) exigir(sesion(req, 'panel'), 'sin_acceso', 401);
      if (req.method === 'GET' && u.pathname.startsWith('/panel/doc/')) {
        const c = q('SELECT doc FROM clientes WHERE id=?').get(+u.pathname.split('/')[3] || 0); exigir(c && docs && fs.existsSync(path.join(docs, c.doc)), 'no_existe', 404);
        res.writeHead(200, { 'Content-Type': { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' }[c.doc.split('.')[1]], 'Cache-Control': 'no-store' }); return res.end(fs.readFileSync(path.join(docs, c.doc)));
      }
      if (ruta === 'GET /panel/pedidos.csv') { // 带 BOM，Excel 双击打开中文不乱码；以 = + - @ 开头的格子加撇号，防公式注入
        const t = u.searchParams.get('t'), cel = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
        const F = [['订单号', '下单时间', '状态', '客户', '税号', '电话', '货号', '品名', '数量', '单价(不含税)', '订单合计']]; for (const p of q('SELECT * FROM pedidos WHERE tienda=? ORDER BY id').all(t).map(verPedido)) for (const l of p.lineas || []) F.push([p.codigo, p.creado.slice(0, 16).replace('T', ' '), p.estado, p.empresa || p.nombre, p.nif, p.telefono, l.id, l.nombre.es, l.cant, (l.precio / 100).toFixed(2).replace('.', ','), (p.total / 100).toFixed(2).replace('.', ',')]);
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="pedidos-${t === 'mayorista' ? t : 'tienda'}.csv"` }); return res.end('\ufeff' + F.map(f => f.map(cel).join(';')).join('\r\n'));
      }
      if (RUTAS[ruta]) {
        let b = {};
        if (req.method === 'POST') {
          exigir(/^application\/json/.test(req.headers['content-type'] || ''), 'formato', 415); if (req.headers.origin) exigir(req.headers.origin.replace(/^https?:\/\//, '') === req.headers.host, 'origen', 403);
          frenar(req.socket.remoteAddress); const tope = ruta.endsWith('/alta') ? 7.5e6 : 1e5, partes = []; let n = 0;
          for await (const c of req) { n += c.length; if (n <= tope) partes.push(c); else if (n > 4e7) return req.destroy(); } // 超限也先收完再回话，不然客人只看到“断网”
          exigir(n <= tope, ruta.endsWith('/alta') ? 'doc_tamano' : 'grande', 413);
          try { b = JSON.parse(Buffer.concat(partes).toString('utf8') || '{}'); } catch { throw new Falta('json'); } exigir(b && typeof b === 'object' && !Array.isArray(b), 'json');
        }
        return enviar(200, await RUTAS[ruta](req, u, b, res));
      }
      if (req.method === 'GET') {
        const f = path.join(PUB, path.normalize(u.pathname === '/' ? '/index.html' : /\.\w+$/.test(u.pathname) ? u.pathname : u.pathname + '.html')); exigir(f.startsWith(PUB + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile(), 'no_existe', 404);
        res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); return res.end(fs.readFileSync(f));
      }
      throw new Falta('no_existe', 404);
    } catch (e) {
      if (e instanceof Falta) return res.headersSent ? res.end() : enviar(e.status, { error: e.code, ...e.extra });
      console.error('[出错]', e); if (!res.headersSent) enviar(500, { error: 'interno' }); else res.end();
    }
  });
  return { server, db, limpiar };
}

