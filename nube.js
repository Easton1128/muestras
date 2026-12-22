// 网上示范版的入口：服务程序直接在访客的浏览器里跑，数据只存在他自己的设备里，什么都不往外发。
import { llamar, fs } from './shim.js';
import { DatabaseSync } from './minidb.js';
import { crearApp } from './servidor.js';

const VERSION = '3a13c7203a', CLAVE = 'muestra', NOMBRE = 'muestras-tienda', PREFIJO = 'muestras.';
let BD, memoria = null, sinGuardar = false;
const pedir = r => new Promise((s, n) => { r.onsuccess = () => s(r.result); r.onerror = () => n(r.error); });
const abrir = () => new Promise(s => {
  try {
    const r = indexedDB.open(NOMBRE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); BD = null; }; s(r.result); };
    r.onerror = () => s(null); setTimeout(() => s(null), 4000);
  } catch { s(null); }
});

// 读、处理、写都在同一个存储事务里：网站和后台开在两个标签页时，不会互相盖掉
async function atender(ruta, op = {}) {
  let t = null;
  for (let i = 0; i < 2 && !t; i++) { const b = await (BD ||= abrir()); if (!b) break; try { t = b.transaction('k', 'readwrite'); } catch { BD = null; } } // 手机切到后台再回来，连接可能已断，重连一次
  if (!t && !sinGuardar) { sinGuardar = true; cinta(); }
  const k = t?.objectStore('k'), fin = t && new Promise((s, n) => { t.oncomplete = s; t.onabort = () => n(t.error || new Error('没有存上')); });
  try {
    let g = k ? await pedir(k.get('estado')) : memoria;
    if (g?.v !== VERSION) g = { v: VERSION, bd: null, jar: {} };
    DatabaseSync.inicial = g.bd;
    const { server, db } = crearApp({ clave: CLAVE, limite: 1000, docs: 'doc' }), jar = JSON.stringify(g.jar);
    const id = +/^\/panel\/doc\/(\d+)/.exec(ruta)?.[1], doc = id && db.estado.tablas.clientes.find(c => c.id === id)?.doc;
    if (k && doc) { const b = await pedir(k.get('doc/' + doc)); if (b) fs.archivos.set('doc/' + doc, b); }
    const va = async (r, metodo, cuerpo) => {
      const x = await llamar(server, { metodo, ruta: r, cuerpo, cabeceras: { 'content-type': 'application/json', cookie: Object.entries(g.jar).map(p => p.join('=')).join('; ') } });
      const c = /^(\w+)=([^;]*)/.exec(x.cab['set-cookie'] || ''); if (c) { if (c[2]) g.jar[c[1]] = c[2]; else delete g.jar[c[1]]; }
      return x;
    };
    let x = await va(ruta, op.method || 'GET', op.body);
    if (x.status === 401 && ruta.startsWith('/panel/')) { await va('/api/panel/entrar', 'POST', JSON.stringify({ clave: CLAVE })); x = await va(ruta, op.method || 'GET', op.body); } // 示范后台不用输密码
    g.bd = db.estado;
    if (k) { if (db.sucia || JSON.stringify(g.jar) !== jar) k.put(g, 'estado'); for (const [f, b] of fs.archivos) if (f !== 'doc/' + doc) k.put(new Uint8Array(b), f); fs.archivos.clear(); await fin; } else memoria = g;
    return new Response(x.cuerpo, { status: x.status, headers: x.cab });
  } catch (e) { console.error('[示范版出错]', e); try { t?.abort(); } catch { /* 已经结束 */ } fin?.catch(() => {}); return new Response('{"error":"interno"}', { status: 500 }); }
}
export const muestraFetch = atender;
globalThis.muestraFetch = atender;

// ---------- 示范提示条、不能真做的按钮 ----------
const el = (tag, props = {}, ...d) => { const e = Object.assign(document.createElement(tag), props); e.append(...d); return e; };
const pagina = location.pathname.split('/').pop().replace('.html', '') || 'index';
const enlaces = { panel: [['mayorista', '批发店'], ['restaurante', '餐馆'], ['bar', '酒吧']], index: [] }[pagina] || [['panel', '看老板后台'], ['index', '全部样板']];
const barra = el('aside', { className: 'mu', lang: 'zh-CN' });
function cinta() {
  const tx = sinGuardar ? '这个浏览器存不了内容，后台会看不到订单。请换手机自带的浏览器打开。' : { panel: '示范后台，正式版要密码才能进。在这台设备上下的单会出现在这里。', mayorista: '示范页面，填的内容只留在这台设备里。请不要上传真实证件。' }[pagina] || '示范页面，填的内容只留在这台设备里。';
  barra.replaceChildren(el('p', {}, tx), ...(enlaces.length ? [el('nav', { ariaLabel: '示范页面' }, ...enlaces.map(([k, n]) => el('a', { href: k + '.html' }, n)))] : []));
}
function ventana(...d) {
  const v = el('dialog', { className: 'mu-v', lang: 'zh-CN' }), c = el('button', { type: 'button', className: 'mu-b' }, '关闭');
  c.onclick = () => v.close(); v.onclose = () => v.remove(); v.append(...d, c); document.body.append(v); v.showModal();
}
async function borrar() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIJO)) localStorage.removeItem(k);
  const b = await BD; if (b) { const t = b.transaction('k', 'readwrite'); t.objectStore('k').clear(); await new Promise(s => { t.oncomplete = t.onabort = s; }); }
  memoria = null; ventana(el('p', {}, '已清空，样板恢复成最初的样子。'));
}
document.addEventListener('click', async ev => {
  const h = ev.target.closest?.('a[href]')?.getAttribute('href'); if (!h) return;
  if (h.startsWith('tel:')) { ev.preventDefault(); ventana(el('p', {}, '示范页面不会真的拨号。正式使用时，点这里就直接打电话。')); }
  if (h.startsWith('/panel/')) {
    ev.preventDefault(); const r = await atender(h), b = await r.blob(), u = URL.createObjectURL(b);
    if (!r.ok) ventana(el('p', {}, '没有找到这个文件。'));
    else if (h.includes('.csv')) { el('a', { href: u, download: 'pedidos.csv' }).click(); if (/MicroMessenger/i.test(navigator.userAgent)) ventana(el('p', {}, '微信里存不了表格。点右上角“…”，选“在浏览器打开”再导出。')); }
    else ventana(b.type.startsWith('image/') ? el('img', { src: u, alt: '客户上传的营业证明' }) : el('p', {}, '这是一个 PDF 文件。'), el('a', { href: u, target: '_blank', className: 'mu-b' }, b.type.startsWith('image/') ? '看大图' : '打开 PDF'));
  }
}, true);
BD = abrir(); cinta(); document.body.prepend(barra);
if (pagina === 'index') document.body.append(el('div', { className: 'mu-f' }, el('button', { type: 'button', className: 'mu-b', id: 'borrar', onclick: borrar }, '清空我填的内容')));
