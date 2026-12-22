// 餐馆和酒吧共用的网上订位
import { h, api, c, fallo, contacto, contador, agenda, clave, idioma, fechaLarga, euros, wa, guardar, tr } from './comun.js';
export function reserva({ T, tienda, d, tipos, pinta, t }) {
  d.tipo ||= tipos[0].id; d.local ||= T.locales[0].id; d.adultos ||= 2; d.ninos ||= 0; const tipo = T.tiposReserva[d.tipo];
  if (d.hecha) {
    const r = d.hecha, L = T.locales.find(l => l.id === r.local);
    return h('div', { class: 'hecho', role: 'status' }, h('h3', {}, t('reservaEnviada')), h('p', { class: 'cod' }, r.codigo), h('p', {}, `${fechaLarga(r.fecha)}, ${r.hora}. ${r.pax} ${c('personas').toLowerCase()}. ${T.locales.length > 1 ? L.nombre + '. ' : ''}${r.previsto ? `${t('previsto')}: ${euros(r.previsto)}` : ''}`), h('p', { class: 'ayuda' }, t('confirmaremos')),
      h('div', { class: 'acciones' }, h('a', { class: 'bt', target: '_blank', rel: 'noopener', href: wa(T.whatsapp, `Reserva ${r.codigo}: ${r.fecha.split('-').reverse().join('/')} ${r.hora}, ${r.pax} personas (${L.nombre}). ${r.nombre}, ${r.telefono}. ${r.nota || ''}`) }, c('whatsapp')), h('a', { class: 'bt claro', href: 'mio.html?k=' + r.token }, c('ver')), h('button', { type: 'button', class: 'bt claro', onclick: () => { d.hecha = null; d.idem = null; d.k = null; d.fecha = d.hora = null; pinta(); } }, t('otraReserva'))));
  }
  const enviar = async ev => {
    ev.preventDefault(); if (d.enviando) return; if (!d.fecha || !d.hora) { d.error = t('eligeHora'); return pinta(); }
    d.enviando = true; d.error = null; d.idem ||= clave(); pinta();
    try { d.hecha = await api('/api/reserva', { tienda, idem: d.idem, tipo: d.tipo, local: d.local, fecha: d.fecha, hora: d.hora, adultos: d.adultos, ninos: d.ninos, nombre: d.nombre, telefono: d.telefono, nota: d.nota, acepto: d.acepto, idioma }); guardar('contacto', { nombre: d.nombre, telefono: d.telefono }); }
    catch (e) { d.error = fallo(e); if (['sin_plazas', 'hora_no_disponible'].includes(e.code)) { d.k = null; d.hora = null; } }
    d.enviando = false; pinta();
  };
  const pax = d.adultos + d.ninos;
  return h('form', { class: 'reserva', novalidate: true, onsubmit: enviar },
    T.locales.length > 1 && [h('p', { class: 'rot' }, t('local')), h('div', { class: 'op dos' }, T.locales.map(l => h('button', { type: 'button', 'data-f': 'loc' + l.id, 'data-local': l.id, 'aria-pressed': String(d.local === l.id), onclick: () => { d.local = l.id; d.hora = null; pinta(); } }, h('b', {}, l.nombre), h('small', {}, l.direccion))))],
    tipos.length > 1 && h('div', { class: 'op' }, tipos.map(x => h('button', { type: 'button', 'data-f': 'tipo' + x.id, 'data-tipo': x.id, 'aria-pressed': String(d.tipo === x.id), onclick: () => { d.tipo = x.id; const m = T.tiposReserva[x.id].min; if (d.adultos + d.ninos < m) d.adultos = m - d.ninos; pinta(); } }, h('b', {}, x.nombre), h('small', {}, x.nota)))),
    contador(c('adultos'), d.adultos, 1, T.maxPax, v => { d.adultos = v; pinta(); }, 'ad'), contador(c('ninos'), d.ninos, 0, 20, v => { d.ninos = v; pinta(); }, 'ni'),
    agenda({ T, tienda, tipo: tipo.grupo ? 'grupo' : 'mesa', local: d.local, pax, d, pinta }), contacto(d), d.error && h('p', { class: 'error', role: 'alert' }, d.error),
    h('button', { class: 'bt ancho', 'data-f': 'enviar', disabled: d.enviando }, d.enviando ? '…' : t('reservar')));
}
