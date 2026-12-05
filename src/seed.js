'use strict';
// Datos de demostración. Organizaciones ficticias (sub con prefijo "demo-") para que la
// plataforma muestre impacto real durante la presentación. Se desactiva con SEED_DEMO=0.

const DONANTES = [
  { sub: 'demo-don-1', email: 'donaciones@laespiga.demo', nombre: 'Panadería La Espiga', departamento: 'San Salvador', telefono: '2200-1001' },
  { sub: 'demo-don-2', email: 'rse@superahorro.demo', nombre: 'Supermercado El Ahorro', departamento: 'La Libertad', telefono: '2200-1002' },
  { sub: 'demo-don-3', email: 'cocina@saborescuscatlan.demo', nombre: 'Restaurante Sabores de Cuscatlán', departamento: 'Cuscatlán', telefono: '2200-1003' },
  { sub: 'demo-don-4', email: 'banquetes@brisaspacifico.demo', nombre: 'Hotel Brisas del Pacífico', departamento: 'La Libertad', telefono: '2200-1004' },
  { sub: 'demo-don-5', email: 'ventas@agricolasm.demo', nombre: 'Mercado Agrícola de Oriente', departamento: 'San Miguel', telefono: '2200-1005' },
  { sub: 'demo-don-6', email: 'tienda@lacteossantaana.demo', nombre: 'Lácteos del Volcán', departamento: 'Santa Ana', telefono: '2200-1006' },
].map((o) => ({ ...o, tipo: 'donante' }));

const RECEPTORES = [
  { sub: 'demo-rec-1', email: 'comedor@sanjacinto.demo', nombre: 'Comedor Solidario San Jacinto', departamento: 'San Salvador', telefono: '7000-2001' },
  { sub: 'demo-rec-2', email: 'albergue@casaesperanza.demo', nombre: 'Albergue Casa Esperanza', departamento: 'La Libertad', telefono: '7000-2002' },
  { sub: 'demo-rec-3', email: 'info@manosquealimentan.demo', nombre: 'Fundación Manos que Alimentan', departamento: 'San Miguel', telefono: '7000-2003' },
  { sub: 'demo-rec-4', email: 'comedor@lospinitos.demo', nombre: 'Comedor Infantil Los Pinitos', departamento: 'Santa Ana', telefono: '7000-2004' },
  { sub: 'demo-rec-5', email: 'parroquia@elcalvario.demo', nombre: 'Olla Comunitaria El Calvario', departamento: 'Cuscatlán', telefono: '7000-2005' },
].map((o) => ({ ...o, tipo: 'receptor' }));

// [donante, titulo, categoria, kg, receptor, hace_dias]
const HISTORIAL = [
  [1, 'Pan francés y pan dulce del día', 'Panadería', 38, 1, 58], [2, 'Frutas con detalles estéticos', 'Frutas y verduras', 120, 2, 56],
  [3, 'Arroz y pollo guisado (banquete cancelado)', 'Comida preparada', 45, 1, 53], [5, 'Tomate, chile y pepino de temporada', 'Frutas y verduras', 160, 3, 51],
  [6, 'Yogur y crema próximos a vencer', 'Lácteos', 42, 4, 49], [2, 'Abarrotes con empaque dañado', 'Abarrotes', 95, 2, 46],
  [1, 'Pan de caja y semitas', 'Panadería', 30, 5, 44], [4, 'Buffet de desayuno sobrante', 'Comida preparada', 55, 2, 42],
  [5, 'Plátano y guineo maduro', 'Frutas y verduras', 140, 3, 39], [2, 'Lácteos con fecha corta', 'Lácteos', 60, 1, 37],
  [3, 'Sopa de res y tortillas', 'Comida preparada', 35, 5, 35], [6, 'Quesillo y queso fresco', 'Lácteos', 28, 4, 33],
  [2, 'Verduras mixtas', 'Frutas y verduras', 110, 1, 30], [1, 'Pan dulce surtido', 'Panadería', 40, 1, 28],
  [5, 'Sandía y papaya', 'Frutas y verduras', 180, 3, 26], [4, 'Pasta y vegetales salteados', 'Comida preparada', 48, 2, 24],
  [2, 'Frijol y arroz (sacos rotos)', 'Abarrotes', 130, 5, 21], [6, 'Leche y bebidas lácteas', 'Lácteos', 50, 4, 19],
  [3, 'Pupusas y curtido del cierre', 'Comida preparada', 22, 1, 17], [5, 'Repollo, zanahoria y güisquil', 'Frutas y verduras', 150, 3, 14],
  [1, 'Pan francés del día', 'Panadería', 35, 5, 12], [2, 'Carne molida congelada', 'Carnes', 40, 2, 10],
  [4, 'Almuerzos de evento empresarial', 'Comida preparada', 62, 1, 8], [5, 'Mango y naranja', 'Frutas y verduras', 125, 4, 6],
  [2, 'Abarrotes surtidos', 'Abarrotes', 85, 2, 4], [1, 'Pan dulce y cemitas', 'Panadería', 32, 1, 2],
];

// [donante, titulo, categoria, descripcion, kg, horas_para_vencer]
const DISPONIBLES = [
  [1, 'Pan francés y pan dulce de hoy', 'Panadería', 'Unas 300 piezas horneadas hoy, en bolsas.', 25, 30],
  [2, 'Frutas y verduras con detalles estéticos', 'Frutas y verduras', 'Manzana, zanahoria y papa en cajas.', 90, 54],
  [3, 'Arroz con pollo para 60 personas', 'Comida preparada', 'Refrigerado, en bandejas de aluminio.', 26, 20],
  [5, 'Tomate y cebolla de cosecha', 'Frutas y verduras', 'Producto firme, ideal para consumo esta semana.', 140, 78],
  [6, 'Yogur y crema con fecha corta', 'Lácteos', 'Cadena de frío garantizada hasta la entrega.', 35, 44],
  [2, 'Abarrotes con empaque dañado', 'Abarrotes', 'Arroz, frijol y aceite en buen estado.', 70, 120],
];

function direccion(dep) { return `Bodega de despacho, ${dep}`; }

// Inserta (una vez) organizaciones e historial, y mantiene vigentes las donaciones disponibles de demo.
async function sembrarPg(c) {
  for (const o of [...DONANTES, ...RECEPTORES]) {
    await c.query(
      `INSERT INTO organizaciones (sub,email,nombre,tipo,departamento,telefono) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (sub) DO NOTHING`, [o.sub, o.email, o.nombre, o.tipo, o.departamento, o.telefono]);
  }
  const { rows } = await c.query(`SELECT COUNT(*)::int AS n FROM donaciones WHERE donante_sub LIKE 'demo-%'`);
  if (rows[0].n === 0) {
    for (const [d, titulo, cat, kg, r, dias] of HISTORIAL) {
      const don = DONANTES[d - 1];
      await c.query(
        `INSERT INTO donaciones (donante_sub,titulo,categoria,descripcion,kg,departamento,direccion,vence,estado,receptor_sub,creado,reservado_en,entregado_en)
         VALUES ($1,$2,$3,'',$4,$5,$6, now() - make_interval(days => $7) + interval '1 day','entregada',$8,
                 now() - make_interval(days => $7), now() - make_interval(days => $7) + interval '2 hours',
                 now() - make_interval(days => $7) + interval '5 hours')`,
        [don.sub, titulo, cat, kg, don.departamento, direccion(don.departamento), dias, RECEPTORES[r - 1].sub]);
    }
    for (const [d, titulo, cat, desc, kg, horas] of DISPONIBLES) {
      const don = DONANTES[d - 1];
      await c.query(
        `INSERT INTO donaciones (donante_sub,titulo,categoria,descripcion,kg,departamento,direccion,vence)
         VALUES ($1,$2,$3,$4,$5,$6,$7, now() + make_interval(hours => $8))`,
        [don.sub, titulo, cat, desc, kg, don.departamento, direccion(don.departamento), horas]);
    }
  } else {
    // Las donaciones de demo que sigan disponibles pero ya vencieron se renuevan, para que la demo no quede vacía.
    await c.query(
      `UPDATE donaciones SET vence = now() + interval '2 days', creado = now()
       WHERE donante_sub LIKE 'demo-%' AND estado='disponible' AND vence <= now()`);
  }
}

async function sembrarMemoria(store) {
  if (store.dons.some((d) => d.donante_sub.startsWith('demo-'))) return;
  for (const o of [...DONANTES, ...RECEPTORES]) await store.upsertOrg(o);
  const ahora = Date.now();
  for (const [d, titulo, cat, kg, r, dias] of HISTORIAL) {
    const don = DONANTES[d - 1];
    const creado = new Date(ahora - dias * 864e5);
    store.dons.push({
      id: ++store.seq, donante_sub: don.sub, titulo, categoria: cat, descripcion: '', kg, departamento: don.departamento,
      direccion: direccion(don.departamento), vence: new Date(creado.getTime() + 864e5), estado: 'entregada',
      receptor_sub: RECEPTORES[r - 1].sub, creado, entregado_en: new Date(creado.getTime() + 5 * 36e5),
    });
  }
  for (const [d, titulo, cat, desc, kg, horas] of DISPONIBLES) {
    const don = DONANTES[d - 1];
    await store.crearDonacion({ donante_sub: don.sub, titulo, categoria: cat, descripcion: desc, kg,
      departamento: don.departamento, direccion: direccion(don.departamento), vence: new Date(ahora + horas * 36e5) });
  }
}

module.exports = { sembrarPg, sembrarMemoria, DONANTES, RECEPTORES, HISTORIAL, DISPONIBLES };
