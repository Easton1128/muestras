// 示范数据：店名、地址、电话、菜品和价格都是编的，给客户做的时候整份换掉。金额单位是分。
const semana = (dias, H) => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, dias.includes(d) ? H : []]));
const TEL = ''; // 示范版不放号码
const mapa = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);

export const TIENDAS = {
  restaurante: {
    nombre: 'Tu Restaurante', nombreZh: '餐馆样板', telefono: TEL, whatsapp: '',
    locales: [{ id: 'sala', nombre: 'Valencia', direccion: 'Calle de Ejemplo, 24, 46001 Valencia', mapa: mapa('46001 Valencia'), plazas: 40, horario: semana([0, 1, 2, 4, 5, 6], [['13:00', '16:00'], ['20:00', '23:30']]) }],
    antelacion: { mesa: 60, recogida: 30, domicilio: 45 }, duracion: 90, pedidosPorTramo: 6, maxPax: 20,
    zonas: { 46001: { envio: 0, minimo: 1500 }, 46002: { envio: 150, minimo: 1500 }, 46003: { envio: 150, minimo: 1500 }, 46007: { envio: 250, minimo: 2000 }, 46008: { envio: 250, minimo: 2000 } },
    regalo: { desde: 4000, nombre: { es: '2 refrescos de regalo', en: '2 free soft drinks', zh: '送 2 瓶饮料' } },
    festivos: ['2026-12-25', '2027-01-01', '2027-01-06'],
    bufe: { laborable: { adulto: 1450, nino: 850 }, finde: { adulto: 1990, nino: 1050 } },
    tiposReserva: { mesa: { min: 1 }, bufe: { min: 1, bufe: true }, cumple: { min: 4, bufe: true, gratis: 1, noFestivo: true } },
  },
  bar: {
    nombre: 'Tu Bar', nombreZh: '酒吧样板', telefono: TEL, whatsapp: '',
    locales: [
      { id: 'centro', nombre: 'Centro', direccion: 'Calle de Ejemplo, 7, 46002 Valencia', mapa: mapa('46002 Valencia'), plazas: 30, horario: { ...semana([1, 2, 3, 4, 5], [['08:00', '17:00']]), 6: [['09:00', '16:00']] } },
      { id: 'playa', nombre: 'Playa', direccion: 'Paseo de Ejemplo, 15, 46011 Valencia', mapa: mapa('46011 Valencia'), plazas: 18, horario: semana([0, 3, 4, 5, 6], [['09:00', '17:00'], ['19:00', '23:00']]) },
    ],
    antelacion: { mesa: 60, grupo: 2880 }, duracion: 90, pedidosPorTramo: 99, maxPax: 30, menuDiaPrecio: 1350, festivos: [],
    tiposReserva: { mesa: { min: 1 }, navidad24: { min: 8, grupo: true, precio: 2400, fechas: ['2026-12-01', '2027-01-06'] }, navidad29: { min: 8, grupo: true, precio: 2900, fechas: ['2026-12-01', '2027-01-06'] } },
    navidad: {
      navidad24: { es: ['Ensaladilla y boquerones', 'Croquetas caseras', 'Secreto con patatas o lubina', 'Tarta de queso', 'Vino, cerveza o refresco'], en: ['Potato salad and anchovies', 'Homemade croquettes', 'Grilled pork or sea bass', 'Cheesecake', 'Wine, beer or soft drink'], zh: ['土豆沙拉配鳀鱼', '自制炸丸子', '烤猪肉配薯条或鲈鱼', '芝士蛋糕', '葡萄酒、啤酒或汽水'] },
      navidad29: { es: ['Jamón y queso curado', 'Calamares a la andaluza', 'Entrecot o bacalao', 'Coulant de chocolate', 'Vino, cerveza o refresco', 'Café y copa de cava'], en: ['Cured ham and cheese', 'Fried squid', 'Rib-eye or cod', 'Chocolate fondant', 'Wine, beer or soft drink', 'Coffee and a glass of cava'], zh: ['火腿配陈年奶酪', '炸鱿鱼', '牛排或鳕鱼', '巧克力熔岩蛋糕', '葡萄酒、啤酒或汽水', '咖啡和一杯起泡酒'] },
    },
  },
  mayorista: { nombre: 'Tu Almacén', nombreZh: '批发店样板', telefono: TEL, whatsapp: '', minimo: 5000, envio: 900, envioGratis: 30000, direccion: 'Polígono de Ejemplo, nave 12, Valencia', mapa: mapa('Valencia polígono industrial') },
};

const n = (es, en, zh) => ({ es, en, zh });
const plato = (id, cat, precio, nombre, alerg = [], mas = {}) => ({ id, cat, precio: Math.round(precio * 100), nombre, alerg, ...mas });
// 批发商品条码用店内专用前缀 200，不会和真实商品撞码
const ean = k => { const b = '2000000' + String(k).padStart(5, '0'); const s = [...b].reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0); return b + ((10 - s % 10) % 10); };
const marco = (k, id, cat, nombre, medida, color, precio, lote, stock, forma = 'marco') => ({ id, cat, ean: ean(k), precio: Math.round(precio * 100), lote, stock, nombre, medida, color, forma });

export const ARTICULOS = {
  restaurante: [
    plato('001', 'entrantes', 4.5, n('Rollitos de primavera (2)', 'Spring rolls (2)', '春卷（2 个）'), ['gluten', 'soja']),
    plato('002', 'entrantes', 5.9, n('Gyozas de cerdo (6)', 'Pork gyoza (6)', '猪肉煎饺（6 个）'), ['gluten', 'soja', 'sesamo'], { top: true }),
    plato('003', 'entrantes', 4.9, n('Ensalada china', 'Chinese salad', '中式沙拉'), ['soja', 'sesamo']),
    plato('004', 'entrantes', 4.2, n('Sopa agripicante', 'Hot and sour soup', '酸辣汤'), ['huevo', 'soja'], { pica: true }),
    plato('021', 'arroces', 6.5, n('Arroz tres delicias', 'Three-treasure fried rice', '扬州炒饭'), ['huevo', 'crustaceos'], { top: true }),
    plato('022', 'arroces', 7.9, n('Tallarines con ternera', 'Beef noodles', '牛肉炒面'), ['gluten', 'huevo', 'soja']),
    plato('023', 'arroces', 7.5, n('Fideos de arroz con verduras', 'Rice noodles with vegetables', '素炒米粉'), ['soja'], { vegano: true }),
    plato('041', 'principales', 9.8, n('Pato laqueado (1/4)', 'Roast duck (quarter)', '烤鸭（四分之一只）'), ['gluten', 'soja', 'sesamo'], { top: true }),
    plato('042', 'principales', 8.4, n('Pollo Kung Pao', 'Kung Pao chicken', '宫保鸡丁'), ['cacahuete', 'soja', 'gluten'], { pica: true }),
    plato('043', 'principales', 8.9, n('Ternera con cebolleta y jengibre', 'Beef with ginger and spring onion', '姜葱牛肉'), ['soja', 'gluten', 'moluscos']),
    plato('044', 'principales', 10.9, n('Gambas sal y pimienta', 'Salt and pepper prawns', '椒盐虾'), ['crustaceos', 'gluten'], { pica: true }),
    plato('045', 'principales', 7.8, n('Tofu mapo sin carne', 'Meat-free mapo tofu', '素麻婆豆腐'), ['soja'], { vegano: true, pica: true }),
    plato('061', 'postres', 3.9, n('Helado frito', 'Fried ice cream', '炸冰淇淋'), ['gluten', 'huevo', 'lacteos']),
    plato('062', 'postres', 3.5, n('Bolitas de sésamo (3)', 'Sesame balls (3)', '芝麻球（3 个）'), ['sesamo']),
    plato('081', 'bebidas', 2.2, n('Refresco 33 cl', 'Soft drink 33 cl', '汽水 33 cl')),
    plato('082', 'bebidas', 2.8, n('Cerveza china 33 cl', 'Chinese beer 33 cl', '中国啤酒 33 cl'), ['gluten']),
    plato('083', 'bebidas', 1.8, n('Agua 50 cl', 'Water 50 cl', '矿泉水 50 cl')),
  ],
  bar: [
    plato('b1', 'bocadillos', 5.5, n('Tortilla de patata y alioli', 'Spanish omelette and alioli', '土豆饼配蒜蓉酱'), ['gluten', 'huevo'], { top: true }),
    plato('b2', 'bocadillos', 6.5, n('Blanco y negro con habas', 'White and black sausage with broad beans', '黑白香肠配蚕豆'), ['gluten', 'sulfitos'], { top: true }),
    plato('b3', 'bocadillos', 6.9, n('Calamares con mayonesa', 'Fried squid and mayonnaise', '炸鱿鱼配蛋黄酱'), ['gluten', 'moluscos', 'huevo']),
    plato('b4', 'bocadillos', 6.2, n('Lomo, queso y pimientos', 'Pork loin, cheese and peppers', '猪里脊奶酪青椒'), ['gluten', 'lacteos']),
    plato('b5', 'bocadillos', 5.8, n('Atún, olivas y tomate', 'Tuna, olives and tomato', '金枪鱼橄榄番茄'), ['gluten', 'pescado']),
    plato('t1', 'tapas', 4.8, n('Patatas bravas', 'Patatas bravas', '辣酱土豆'), ['huevo'], { top: true }),
    plato('t2', 'tapas', 6.5, n('Croquetas caseras (6)', 'Homemade croquettes (6)', '自制炸丸子（6 个）'), ['gluten', 'lacteos', 'huevo']),
    plato('t3', 'tapas', 7.9, n('Sepia a la plancha', 'Grilled cuttlefish', '铁板墨鱼'), ['moluscos']),
    plato('t4', 'tapas', 5.2, n('Ensaladilla rusa', 'Potato and tuna salad', '土豆金枪鱼沙拉'), ['huevo', 'pescado']),
    plato('t5', 'tapas', 5.9, n('Boquerones en vinagre', 'Anchovies in vinegar', '醋渍鳀鱼'), ['pescado', 'sulfitos']),
    plato('d1', 'bebidas', 1.5, n('Café solo', 'Espresso', '浓缩咖啡')),
    plato('d2', 'bebidas', 2.4, n('Cremaet', 'Cremaet (coffee with burnt rum)', '朗姆酒咖啡')),
    plato('d3', 'bebidas', 2.2, n('Caña', 'Small draught beer', '小杯生啤'), ['gluten']),
    plato('d4', 'bebidas', 2.8, n('Copa de vino', 'Glass of wine', '一杯葡萄酒'), ['sulfitos']),
    plato('d5', 'bebidas', 2.2, n('Refresco', 'Soft drink', '汽水')),
    plato('s1', 'barra', 9, n('Cremaet en botella, 25 cl', 'Bottled cremaet, 25 cl', '瓶装朗姆酒咖啡 25 cl'), [], { stock: 12 }),
    plato('s2', 'barra', 14, n('Camiseta del bar', 'Bar T-shirt', '酒吧 T 恤'), [], { stock: 8 }),
    plato('s3', 'barra', 6, n('Tortilla entera (encargo)', 'Whole omelette (pre-order)', '整个土豆饼（预订）'), ['huevo'], { stock: 5 }),
  ],
  mayorista: [
    marco(101, 'MR-1318-NG', 'marcos', n('Marco liso', 'Plain frame', '平线相框'), '13 × 18 cm', '#23272b', 1.35, 12, 960),
    marco(102, 'MR-1318-BL', 'marcos', n('Marco liso', 'Plain frame', '平线相框'), '13 × 18 cm', '#f3f3ef', 1.35, 12, 720),
    marco(103, 'MR-2030-RB', 'marcos', n('Marco roble', 'Oak-look frame', '橡木色相框'), '20 × 30 cm', '#b98b57', 2.6, 6, 480),
    marco(104, 'MR-3040-RB', 'marcos', n('Marco roble', 'Oak-look frame', '橡木色相框'), '30 × 40 cm', '#b98b57', 3.95, 6, 240),
    marco(105, 'MR-A4-DR', 'marcos', n('Marco dorado para diploma', 'Gold certificate frame', '金色证书框'), 'A4', '#c9a33b', 2.2, 12, 36),
    marco(106, 'MR-5070-NG', 'marcos', n('Marco póster', 'Poster frame', '海报框'), '50 × 70 cm', '#23272b', 6.4, 4, 120),
    marco(201, 'ES-4060-DR', 'espejos', n('Espejo envejecido', 'Antiqued mirror', '做旧镜子'), '40 × 60 cm', '#a9843a', 11.9, 2, 64, 'espejo'),
    marco(202, 'ES-RD50-NG', 'espejos', n('Espejo redondo', 'Round mirror', '圆镜'), 'Ø 50 cm', '#23272b', 13.5, 2, 40, 'redondo'),
    marco(203, 'ES-40150-BL', 'espejos', n('Espejo de pie', 'Full-length mirror', '落地镜'), '40 × 150 cm', '#f3f3ef', 22.8, 1, 18, 'espejo'),
    marco(301, 'LZ-3040', 'lienzos', n('Lienzo de algodón', 'Cotton canvas', '纯棉画布'), '30 × 40 cm', '#e9e4d8', 1.85, 10, 600, 'lienzo'),
    marco(302, 'LZ-5070', 'lienzos', n('Lienzo de algodón', 'Cotton canvas', '纯棉画布'), '50 × 70 cm', '#e9e4d8', 3.7, 5, 0, 'lienzo'),
    marco(401, 'PZ-A3-NG', 'pizarras', n('Pizarra con marco', 'Framed chalkboard', '带框黑板'), 'A3', '#6b4a2f', 4.3, 6, 150, 'pizarra'),
  ],
};

export const MENU_DIA = [
  { primeros: ['Lentejas con verduras', 'Ensalada mixta'], segundos: ['Pollo al horno', 'Merluza a la romana'] },
  { primeros: ['Arroz al horno', 'Crema de calabacín'], segundos: ['Lomo a la plancha', 'Sepia con ajo y perejil'] },
  { primeros: ['Puchero', 'Ensalada de queso de cabra'], segundos: ['Albóndigas en salsa', 'Dorada a la plancha'] },
  { primeros: ['Paella valenciana', 'Gazpacho'], segundos: ['Conejo al ajillo', 'Boquerones fritos'] },
  { primeros: ['Fideuà', 'Hervido valenciano'], segundos: ['Entrecot con patatas', 'Bacalao con tomate'] },
];
