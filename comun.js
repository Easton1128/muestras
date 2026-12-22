import { muestraFetch } from './nube.js';
// 三家店共用：建页面元素、三种语言、调接口、出错提示、联系方式表单
const escucha = (e, tipo, f) => { e._o ||= {}; if (!(tipo in e._o)) e.addEventListener(tipo, ev => e._o[tipo]?.(ev)); e._o[tipo] = f; };
export function h(tag, props, ...dentro) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) escucha(e, k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of dentro.flat(9)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
export const leer = (k, d) => { try { return JSON.parse(localStorage.getItem('muestras.' + k)) ?? d; } catch { return d; } };
export const guardar = (k, v) => { try { localStorage.setItem('muestras.' + k, JSON.stringify(v)); } catch { /* 无痕模式存不了，不影响使用 */ } };

const LENG = ['es', 'en', 'zh'];
const pedida = new URLSearchParams(location.search).get('lang');
export let idioma = LENG.includes(pedida) ? pedida : LENG.includes(leer('idioma')) ? leer('idioma') : 'es';
document.documentElement.lang = idioma === 'zh' ? 'zh-CN' : idioma;
export const tr = o => (o && typeof o === 'object' ? o[idioma] || o.es : o);
export const diccionario = D => (k, ...a) => { const v = (D[k] || COMUN[k] || [k])[LENG.indexOf(idioma)] ?? (D[k] || COMUN[k] || [k])[0]; return v.replace(/\{(\d)\}/g, (_, i) => a[i]); };
export function idiomas(alCambiar) {
  return h('div', { class: 'idiomas', role: 'group', 'aria-label': 'Idioma / Language / 语言' }, LENG.map(l => h('button', { type: 'button', 'data-f': 'l-' + l, 'aria-pressed': String(l === idioma), onclick: () => { idioma = l; guardar('idioma', l); document.documentElement.lang = l === 'zh' ? 'zh-CN' : l; alCambiar(); } }, { es: 'ES', en: 'EN', zh: '中文' }[l])));
}
export const euros = c => (idioma === 'en' ? '€' + (c / 100).toFixed(2) : (c / 100).toFixed(2).replace('.', ',') + ' €');
export const fechaLarga = f => new Intl.DateTimeFormat({ es: 'es-ES', en: 'en-GB', zh: 'zh-CN' }[idioma], { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(f + 'T12:00:00Z'));
export const clave = () => (crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''));
export const mas = (f, n) => new Date(Date.parse(f + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const dia = f => new Date(f + 'T12:00:00Z').getUTCDay();

export async function api(ruta, cuerpo) {
  let r;
  try { r = await muestraFetch(ruta, cuerpo ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) } : undefined); }
  catch { throw Object.assign(new Error('red'), { code: 'red' }); }
  const j = await r.json().catch(() => ({ error: 'interno' }));
  if (!r.ok) throw Object.assign(new Error(j.error), { code: j.error, ...j });
  return j;
}
// 重画页面。正在打字的输入框绝不拆掉重建：拆了会打断中文输入法、收起手机键盘。其他控件重建后把焦点放回去。
const ESCRIBE = 'input:not([type=checkbox]):not([type=file]),textarea';
function parchea(viejo, nuevo, act, igual) {
  for (const x of [...viejo.attributes]) if (!nuevo.hasAttribute(x.name) && x.name !== 'open') viejo.removeAttribute(x.name);
  for (const x of nuevo.attributes) if (viejo.getAttribute(x.name) !== x.value) viejo.setAttribute(x.name, x.value);
  for (const k in viejo._o || {}) if (!nuevo._o?.[k]) viejo._o[k] = null;
  for (const k in nuevo._o || {}) escucha(viejo, k, nuevo._o[k]);
  if (viejo === act) { if (viejo.value !== nuevo.value) viejo.value = nuevo.value; return; }
  hijos(viejo, [...nuevo.childNodes], act, igual);
}
function hijos(viejo, L, act, igual) {
  const v = [...viejo.childNodes].find(x => x.contains(act)), n = L.find(x => x.contains(igual)), i = L.indexOf(n);
  for (const x of [...viejo.childNodes]) if (x !== v) x.remove();
  v.before(...L.slice(0, i)); v.after(...L.slice(i + 1)); parchea(v, n, act, igual);
}
export function montar(raiz, ...n) {
  const L = n.flat(9).filter(Boolean), act = document.activeElement, f = raiz.contains(act) ? act?.dataset?.f : null, sel = f && `[data-f="${CSS.escape(f)}"]`;
  if (f && act.matches(ESCRIBE)) { const cont = L.find(x => x.matches?.(sel) || x.querySelector?.(sel)), igual = cont && (cont.matches(sel) ? cont : cont.querySelector(sel)); if (igual?.tagName === act.tagName) return hijos(raiz, L, act, igual); }
  raiz.replaceChildren(...L); if (sel) raiz.querySelector(sel)?.focus({ preventScroll: true });
}

const E3 = {
  red: ['No hay conexión. Comprueba internet y vuelve a pulsar.', 'No connection. Check your internet and press again.', '网络断了，检查后再点一次。'],
  nombre: ['Escribe tu nombre.', 'Enter your name.', '请填写姓名。'],
  telefono: ['Escribe un teléfono válido, por ejemplo 612 345 678.', 'Enter a valid phone number, e.g. 612 345 678.', '电话不对，例如 612 345 678。'],
  email: ['El correo no parece correcto.', 'That email doesn’t look right.', '邮箱格式不对。'],
  acepto: ['Marca la casilla de privacidad para continuar.', 'Tick the privacy box to continue.', '请先勾选隐私说明。'],
  hora_no_disponible: ['Esa hora ya no se puede elegir. Elige otra.', 'That time is no longer available. Choose another.', '这个时间已经不能选了，请换一个。'],
  sin_plazas: ['Acaban de ocuparse esas plazas. Elige otra hora.', 'Those seats have just been taken. Choose another time.', '这个时间刚被订满，请换一个。'],
  hora_llena: ['La cocina está completa a esa hora. Elige otra.', 'The kitchen is full at that time. Choose another.', '这个时间厨房排满了，请换一个。'],
  minimo_personas: ['Para esta opción hacen falta al menos {minimo} personas.', 'This option needs at least {minimo} people.', '这个选项至少要 {minimo} 位。'],
  maximo_personas: ['Para más de {maximo} personas, llámanos.', 'For more than {maximo} people, please call us.', '超过 {maximo} 位请打电话。'],
  fuera_de_fechas: ['Este menú solo se sirve del 1 de diciembre al 6 de enero.', 'This menu is only served from 1 December to 6 January.', '这个套餐只在 12 月 1 日到 1 月 6 日供应。'],
  no_festivo: ['La oferta de cumpleaños no se aplica en festivos.', 'The birthday offer isn’t valid on public holidays.', '节假日不能用生日优惠。'],
  zona: ['Todavía no repartimos en ese código postal. Puedes recogerlo en el local.', 'We don’t deliver to that postcode yet. You can collect it instead.', '这个邮编暂时不送，可以改成自取。'],
  direccion: ['Escribe la calle y el número.', 'Enter the street and number.', '请填写街道和门牌号。'],
  cambio: ['El importe debe cubrir el total.', 'The amount must cover the total.', '金额要够付总价。'],
  agotado: ['Algo de tu pedido se acaba de agotar. Lo hemos quitado; revisa y vuelve a enviar.', 'Something in your order has just sold out. We removed it; check and send again.', '有商品刚卖完，已经帮你去掉，请看一下再提交。'],
  total_cambiado: ['Un precio ha cambiado. Hemos actualizado el total; revisa y vuelve a enviar.', 'A price has changed. We updated the total; check and send again.', '有价格刚变过，合计已更新，请看一下再提交。'],
  tarde_para_cancelar: ['Faltan menos de 2 horas. Llámanos para cancelar.', 'It’s less than 2 hours away. Call us to cancel.', '不到 2 小时了，取消请打电话。'],
  demasiado: ['Demasiados intentos. Espera un minuto.', 'Too many attempts. Wait a minute.', '点得太快了，等一分钟再试。'],
  acceso: ['El correo o la contraseña no coinciden.', 'Email or password don’t match.', '邮箱或密码不对。'],
  empresa: ['Escribe el nombre de la empresa.', 'Enter the company name.', '请填写公司名。'],
  nif: ['El CIF/NIF no es válido. Revisa los números y la letra.', 'That tax number isn’t valid. Check the digits and letter.', '税号不对，请核对数字和字母。'],
  clave: ['La contraseña necesita al menos 8 caracteres.', 'The password needs at least 8 characters.', '密码至少 8 位。'],
  email_usado: ['Ese correo ya tiene cuenta. Entra con tu contraseña.', 'That email already has an account. Log in instead.', '这个邮箱已注册，请直接登录。'],
  doc: ['Adjunta un documento de tu actividad.', 'Attach a document proving your business.', '请上传营业证明。'],
  doc_formato: ['El documento debe ser PDF, JPG o PNG.', 'The document must be PDF, JPG or PNG.', '文件只收 PDF、JPG、PNG。'],
  doc_tamano: ['El documento debe pesar menos de 5 MB.', 'The document must be under 5 MB.', '文件不能超过 5 MB。'],
  minimo: ['Aún no llegas al pedido mínimo.', 'You haven’t reached the minimum order yet.', '还没到起订额。'],
  sin_acceso: ['Entra con tu cuenta de profesional.', 'Log in with your trade account.', '请先登录批发账号。'],
  no_existe: ['No encontramos esa página o reserva.', 'We can’t find that page or booking.', '没找到这条记录。'],
  otro: ['No se ha podido enviar. Vuelve a intentarlo o llámanos.', 'It couldn’t be sent. Try again or call us.', '没有发出去，请再试一次或打电话。'],
};
const COMUN = {
  nombre: ['Nombre', 'Name', '姓名'], telefono: ['Teléfono', 'Phone', '电话'], nota: ['Algo que debamos saber (opcional)', 'Anything we should know (optional)', '备注（可不填）'],
  acepto: ['Acepto que usen mis datos solo para gestionar esto. Se borran a los 180 días.', 'I agree to my details being used only to handle this. They are deleted after 180 days.', '同意仅为处理本次订单或订位使用我的资料，180 天后删除。'],
  personas: ['Personas', 'People', '人数'], adultos: ['Adultos', 'Adults', '大人'], ninos: ['Niños (hasta 10 años)', 'Children (up to 10)', '小孩（10 岁及以下）'],
  fecha: ['Día', 'Day', '日期'], hora: ['Hora', 'Time', '时间'], otraFecha: ['Otra fecha', 'Another date', '其他日期'], cerrado: ['Cerrado', 'Closed', '休息'], lleno: ['Completo', 'Full', '已满'],
  sinHoras: ['Ese día no quedan horas. Prueba con otro.', 'No times left that day. Try another.', '这天没有可选时间，换一天试试。'],
  whatsapp: ['Enviar también por WhatsApp', 'Send it by WhatsApp too', '同时发到店里 WhatsApp'], ver: ['Ver o cancelar', 'View or cancel', '查看或取消'], cerrar: ['Cerrar', 'Close', '关闭'], total: ['Total', 'Total', '合计'],
  llamar: ['Llamar', 'Call', '打电话'], llegar: ['Cómo llegar', 'Directions', '导航'], abierto: ['Abierto ahora', 'Open now', '营业中'], ahoraCerrado: ['Cerrado ahora', 'Closed now', '休息中'],
  demo: ['Página de muestra: nombre, precios y teléfono son inventados.', 'Sample page: name, prices and phone are made up.', '示范页面：店名、价格和电话都是编的。'],
  a_gluten: ['gluten', 'gluten', '麸质'], a_crustaceos: ['crustáceos', 'crustaceans', '甲壳类'], a_huevo: ['huevo', 'egg', '鸡蛋'], a_pescado: ['pescado', 'fish', '鱼'], a_cacahuete: ['cacahuete', 'peanut', '花生'], a_soja: ['soja', 'soya', '大豆'], a_lacteos: ['lácteos', 'milk', '奶'], a_frutos: ['frutos secos', 'nuts', '坚果'], a_apio: ['apio', 'celery', '芹菜'], a_mostaza: ['mostaza', 'mustard', '芥末'], a_sesamo: ['sésamo', 'sesame', '芝麻'], a_sulfitos: ['sulfitos', 'sulphites', '亚硫酸盐'], a_altramuz: ['altramuces', 'lupin', '羽扇豆'], a_moluscos: ['moluscos', 'molluscs', '软体贝类'],
  alergenos: ['Alérgenos', 'Allergens', '过敏原'], sinAlerg: ['Sin alérgenos de declaración obligatoria', 'No declarable allergens', '不含须标注的过敏原'], evitar: ['¿Alguna alergia? Oculta platos', 'Any allergies? Hide dishes', '有过敏？隐藏相关的菜'],
};
export const fallo = e => { const v = (E3[e.code] || E3.otro)[LENG.indexOf(idioma)]; return v.replace(/\{(\w+)\}/g, (_, k) => e[k] ?? ''); };
export const c = diccionario({});
export const wa = (num, txt) => `https://wa.me/${num}?text=${encodeURIComponent(txt)}`;

export function campo(et, props, ayuda) { const id = 'f-' + props.name; return h('div', { class: 'campo' }, h('label', { for: id }, et), h(props.tag || 'input', { id, 'data-f': id, ...props, tag: null }), ayuda && h('p', { class: 'ayuda' }, ayuda)); }
// d 是外面传进来的对象，换语言重画时已填的内容不会丢
export function contacto(d, { nota = true } = {}) {
  const s = k => ev => { d[k] = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value; };
  return [campo(c('nombre'), { name: 'nombre', autocomplete: 'name', value: d.nombre || '', oninput: s('nombre'), maxlength: 60 }), campo(c('telefono'), { name: 'telefono', type: 'tel', inputmode: 'tel', autocomplete: 'tel', value: d.telefono || '', oninput: s('telefono'), maxlength: 20 }),
    nota && campo(c('nota'), { name: 'nota', tag: 'textarea', rows: 2, value: d.nota || '', oninput: s('nota'), maxlength: 300 }),
    h('label', { class: 'casilla' }, h('input', { type: 'checkbox', name: 'acepto', 'data-f': 'acepto', checked: d.acepto, onchange: s('acepto') }), h('span', {}, c('acepto')))];
}
export function contador(et, v, min, max, cambia, f) { return h('div', { class: 'contador' }, h('span', { id: 'c-' + f }, et), h('div', { role: 'group', 'aria-labelledby': 'c-' + f }, h('button', { type: 'button', 'data-f': f + '-', 'aria-label': '−1', disabled: v <= min, onclick: () => cambia(v - 1) }, '−'), h('output', {}, String(v)), h('button', { type: 'button', 'data-f': f + '+', 'aria-label': '+1', disabled: v >= max, onclick: () => cambia(v + 1) }, '+'))); }
// 选日期和时间：休息日直接标出来，满的时间点不了
export function agenda({ T, tienda, tipo, local, pax, d, pinta, dias = 14 }) {
  const L = T.locales.find(l => l.id === local), cierra = f => !L.horario[dia(f)]?.length || T.cierres.some(x => x.local === local && x.fecha === f);
  const k = [tipo, local, d.fecha, pax].join('|');
  if (d.fecha && d.k !== k) { d.k = k; d.tramos = null; api(`/api/tramos?t=${tienda}&tipo=${tipo}&local=${local}&fecha=${d.fecha}&pax=${pax}`).then(r => { if (d.k !== k) return; d.tramos = r.tramos; if (!r.tramos.some(x => x.hora === d.hora && x.libre)) d.hora = null; pinta(); }).catch(e => { d.k = null; d.tramos = []; d.error = fallo(e); pinta(); }); }
  const pon = f => { d.fecha = f; d.hora = null; pinta(); };
  return h('div', { class: 'agenda' }, h('p', { class: 'rot' }, c('fecha')),
    h('div', { class: 'tira', role: 'group', 'aria-label': c('fecha') }, Array.from({ length: dias }, (_, i) => mas(T.hoy, i)).map(f => { const x = new Date(f + 'T12:00:00Z'), F = o => new Intl.DateTimeFormat({ es: 'es-ES', en: 'en-GB', zh: 'zh-CN' }[idioma], { ...o, timeZone: 'UTC' }).format(x), no = cierra(f); return h('button', { type: 'button', class: 'dia', 'data-f': 'd' + f, 'data-fecha': f, disabled: no, 'aria-pressed': String(d.fecha === f), onclick: () => pon(f) }, h('span', {}, F({ weekday: 'short' })), h('b', {}, String(x.getUTCDate())), h('span', {}, no ? c('cerrado') : F({ month: 'short' }))); })),
    h('label', { class: 'otra' }, c('otraFecha'), h('input', { type: 'date', 'data-f': 'otra', min: T.hoy, max: mas(T.hoy, 60), value: d.fecha || '', onchange: ev => ev.target.value && pon(ev.target.value) })),
    d.fecha && h('div', { class: 'zona-horas' }, h('p', { class: 'rot' }, c('hora')), !d.tramos ? h('p', { class: 'ayuda' }, '…') : !d.tramos.length ? h('p', { class: 'ayuda' }, c('sinHoras')) : h('div', { class: 'horas', role: 'group', 'aria-label': c('hora') }, d.tramos.map(x => h('button', { type: 'button', class: 'hora', 'data-f': 'h' + x.hora, 'data-hora': x.hora, disabled: !x.libre, title: x.libre ? null : c('lleno'), 'aria-pressed': String(d.hora === x.hora), onclick: () => { d.hora = x.hora; pinta(); } }, x.hora)))));
}
export const alergenos = a => h('p', { class: 'alerg' }, a.length ? a.map(x => c('a_' + x)).join(', ') : c('sinAlerg'));
