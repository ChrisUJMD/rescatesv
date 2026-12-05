'use strict';
// Capa de datos. En producción usa PostgreSQL (Amazon RDS Multi-AZ).
// Sin DB_HOST usa un almacén en memoria para desarrollo y pruebas.

const KG_POR_RACION = 0.42;      // Ración estándar aprox. 420 g (referencia WRAP).
const CO2E_POR_KG = 2.5;         // kg CO2e evitados por kg de alimento no desperdiciado (estimación FAO/WRAP).

const ESTADOS = ['disponible', 'reservada', 'entregada', 'cancelada'];
const CATEGORIAS = ['Panadería', 'Frutas y verduras', 'Lácteos', 'Comida preparada', 'Abarrotes', 'Carnes', 'Otros'];
const DEPARTAMENTOS = ['Ahuachapán', 'Cabañas', 'Chalatenango', 'Cuscatlán', 'La Libertad', 'La Paz', 'La Unión',
  'Morazán', 'San Miguel', 'San Salvador', 'San Vicente', 'Santa Ana', 'Sonsonate', 'Usulután'];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS organizaciones (
  sub         TEXT PRIMARY KEY,
  email       TEXT NOT NULL,
  nombre      TEXT NOT NULL,
  tipo        TEXT NOT NULL CHECK (tipo IN ('donante','receptor')),
  departamento TEXT NOT NULL,
  telefono    TEXT,
  creado      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS donaciones (
  id           SERIAL PRIMARY KEY,
  donante_sub  TEXT NOT NULL REFERENCES organizaciones(sub),
  titulo       TEXT NOT NULL,
  categoria    TEXT NOT NULL,
  descripcion  TEXT,
  kg           NUMERIC(10,2) NOT NULL CHECK (kg > 0),
  departamento TEXT NOT NULL,
  direccion    TEXT NOT NULL,
  vence        TIMESTAMPTZ NOT NULL,
  estado       TEXT NOT NULL DEFAULT 'disponible',
  receptor_sub TEXT REFERENCES organizaciones(sub),
  creado       TIMESTAMPTZ NOT NULL DEFAULT now(),
  reservado_en TIMESTAMPTZ,
  entregado_en TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_donaciones_estado ON donaciones(estado, vence);
`;

function calcularImpacto(kg) {
  const k = Number(kg) || 0;
  return {
    kg: Math.round(k * 100) / 100,
    raciones: Math.floor(k / KG_POR_RACION),
    co2e_kg: Math.round(k * CO2E_POR_KG * 100) / 100,
  };
}

function normalizar(d) {
  if (!d) return null;
  return {
    id: Number(d.id),
    donante_sub: d.donante_sub,
    donante: d.donante || null,
    titulo: d.titulo,
    categoria: d.categoria,
    descripcion: d.descripcion || '',
    kg: Number(d.kg),
    raciones: Math.floor(Number(d.kg) / KG_POR_RACION),
    departamento: d.departamento,
    direccion: d.direccion,
    vence: new Date(d.vence).toISOString(),
    estado: d.estado,
    receptor_sub: d.receptor_sub || null,
    receptor: d.receptor || null,
    creado: new Date(d.creado).toISOString(),
  };
}

// ---------------------------------------------------------------- memoria
class MemoryStore {
  constructor() { this.orgs = new Map(); this.dons = []; this.seq = 0; }
  async init() { if (process.env.SEED_DEMO === '1') await require('./seed').sembrarMemoria(this); }
  async getOrg(sub) { return this.orgs.get(sub) || null; }
  async upsertOrg(o) { const v = { ...o, creado: new Date() }; this.orgs.set(o.sub, v); return v; }
  _join(d) {
    return normalizar({ ...d, donante: this.orgs.get(d.donante_sub)?.nombre, receptor: this.orgs.get(d.receptor_sub)?.nombre });
  }
  async crearDonacion(d) {
    const row = { ...d, id: ++this.seq, estado: 'disponible', creado: new Date(), receptor_sub: null };
    this.dons.push(row);
    return this._join(row);
  }
  async getDonacion(id) { const d = this.dons.find((x) => x.id === Number(id)); return d ? this._join(d) : null; }
  async listarDisponibles({ departamento, categoria, limite = 100 } = {}) {
    const ahora = Date.now();
    return this.dons
      .filter((d) => d.estado === 'disponible' && new Date(d.vence).getTime() > ahora)
      .filter((d) => !departamento || d.departamento === departamento)
      .filter((d) => !categoria || d.categoria === categoria)
      .sort((a, b) => new Date(a.vence) - new Date(b.vence))
      .slice(0, limite)
      .map((d) => this._join(d));
  }
  async listarPorDonante(sub) {
    return this.dons.filter((d) => d.donante_sub === sub).sort((a, b) => b.id - a.id).map((d) => this._join(d));
  }
  async listarPorReceptor(sub) {
    return this.dons.filter((d) => d.receptor_sub === sub).sort((a, b) => b.id - a.id).map((d) => this._join(d));
  }
  async reservar(id, receptorSub) {
    const d = this.dons.find((x) => x.id === Number(id));
    if (!d || d.estado !== 'disponible' || new Date(d.vence).getTime() <= Date.now()) return null;
    Object.assign(d, { estado: 'reservada', receptor_sub: receptorSub, reservado_en: new Date() });
    return this._join(d);
  }
  async cambiarEstado(id, donanteSub, desde, hacia) {
    const d = this.dons.find((x) => x.id === Number(id) && x.donante_sub === donanteSub);
    if (!d || !desde.includes(d.estado)) return null;
    d.estado = hacia;
    if (hacia === 'entregada') d.entregado_en = new Date();
    return this._join(d);
  }
  async estadisticas() {
    const ahora = Date.now();
    const entregadas = this.dons.filter((d) => d.estado === 'entregada');
    const kgEntregado = entregadas.reduce((s, d) => s + Number(d.kg), 0);
    const disp = this.dons.filter((d) => d.estado === 'disponible' && new Date(d.vence).getTime() > ahora);
    const orgs = [...this.orgs.values()];
    return armarEstadisticas({
      kgEntregado,
      donacionesEntregadas: entregadas.length,
      donacionesDisponibles: disp.length,
      kgDisponible: disp.reduce((s, d) => s + Number(d.kg), 0),
      donantes: orgs.filter((o) => o.tipo === 'donante').length,
      receptores: orgs.filter((o) => o.tipo === 'receptor').length,
    });
  }
  async ping() { return true; }
  // ----- administración
  async listarOrgs() { return [...this.orgs.values()].sort((a, b) => a.nombre.localeCompare(b.nombre)); }
  async listarTodas({ limite = 200 } = {}) { return [...this.dons].sort((a, b) => b.id - a.id).slice(0, limite).map((d) => this._join(d)); }
  async cancelarAdmin(id) {
    const d = this.dons.find((x) => x.id === Number(id));
    if (!d || !['disponible', 'reservada'].includes(d.estado)) return null;
    d.estado = 'cancelada';
    return this._join(d);
  }
}

// ---------------------------------------------------------------- PostgreSQL
const SELECT_DON = `
  SELECT d.*, od.nombre AS donante, orr.nombre AS receptor
  FROM donaciones d
  JOIN organizaciones od ON od.sub = d.donante_sub
  LEFT JOIN organizaciones orr ON orr.sub = d.receptor_sub`;

class PgStore {
  constructor(cfg) {
    const { Pool } = require('pg');
    this.pool = new Pool({ ...cfg, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 });
  }
  async init() {
    const c = await this.pool.connect();
    try {
      // Bloqueo consultivo: si varias instancias arrancan a la vez, solo una crea el esquema.
      await c.query('SELECT pg_advisory_lock(424242)');
      await c.query(SCHEMA);
      // Datos de demostración (organizaciones ficticias "demo-*"); SEED_DEMO=0 los desactiva.
      if (process.env.SEED_DEMO !== '0') await require('./seed').sembrarPg(c);
    } finally {
      await c.query('SELECT pg_advisory_unlock(424242)').catch(() => {});
      c.release();
    }
  }
  async q(sql, params) { return (await this.pool.query(sql, params)).rows; }
  async getOrg(sub) { return (await this.q('SELECT * FROM organizaciones WHERE sub=$1', [sub]))[0] || null; }
  async upsertOrg(o) {
    return (await this.q(
      `INSERT INTO organizaciones (sub,email,nombre,tipo,departamento,telefono) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (sub) DO UPDATE SET nombre=EXCLUDED.nombre, departamento=EXCLUDED.departamento, telefono=EXCLUDED.telefono
       RETURNING *`,
      [o.sub, o.email, o.nombre, o.tipo, o.departamento, o.telefono]))[0];
  }
  async crearDonacion(d) {
    const r = (await this.q(
      `INSERT INTO donaciones (donante_sub,titulo,categoria,descripcion,kg,departamento,direccion,vence)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [d.donante_sub, d.titulo, d.categoria, d.descripcion, d.kg, d.departamento, d.direccion, d.vence]))[0];
    return this.getDonacion(r.id);
  }
  async getDonacion(id) { return normalizar((await this.q(`${SELECT_DON} WHERE d.id=$1`, [id]))[0]); }
  async listarDisponibles({ departamento, categoria, limite = 100 } = {}) {
    const rows = await this.q(
      `${SELECT_DON} WHERE d.estado='disponible' AND d.vence > now()
       AND ($1::text IS NULL OR d.departamento=$1) AND ($2::text IS NULL OR d.categoria=$2)
       ORDER BY d.vence ASC LIMIT $3`,
      [departamento || null, categoria || null, limite]);
    return rows.map(normalizar);
  }
  async listarPorDonante(sub) { return (await this.q(`${SELECT_DON} WHERE d.donante_sub=$1 ORDER BY d.id DESC`, [sub])).map(normalizar); }
  async listarPorReceptor(sub) { return (await this.q(`${SELECT_DON} WHERE d.receptor_sub=$1 ORDER BY d.id DESC`, [sub])).map(normalizar); }
  async reservar(id, receptorSub) {
    // UPDATE condicional = reserva atómica: dos comedores no pueden reservar la misma donación.
    const r = await this.q(
      `UPDATE donaciones SET estado='reservada', receptor_sub=$2, reservado_en=now()
       WHERE id=$1 AND estado='disponible' AND vence > now() RETURNING id`, [id, receptorSub]);
    return r.length ? this.getDonacion(id) : null;
  }
  async cambiarEstado(id, donanteSub, desde, hacia) {
    const r = await this.q(
      `UPDATE donaciones SET estado=$4, entregado_en = CASE WHEN $4='entregada' THEN now() ELSE entregado_en END
       WHERE id=$1 AND donante_sub=$2 AND estado = ANY($3::text[]) RETURNING id`, [id, donanteSub, desde, hacia]);
    return r.length ? this.getDonacion(id) : null;
  }
  async estadisticas() {
    const [r] = await this.q(`
      SELECT
        COALESCE(SUM(kg) FILTER (WHERE estado='entregada'),0) AS kg_entregado,
        COUNT(*) FILTER (WHERE estado='entregada') AS don_entregadas,
        COUNT(*) FILTER (WHERE estado='disponible' AND vence > now()) AS don_disponibles,
        COALESCE(SUM(kg) FILTER (WHERE estado='disponible' AND vence > now()),0) AS kg_disponible,
        (SELECT COUNT(*) FROM organizaciones WHERE tipo='donante') AS donantes,
        (SELECT COUNT(*) FROM organizaciones WHERE tipo='receptor') AS receptores
      FROM donaciones`);
    return armarEstadisticas({
      kgEntregado: Number(r.kg_entregado), donacionesEntregadas: Number(r.don_entregadas),
      donacionesDisponibles: Number(r.don_disponibles), kgDisponible: Number(r.kg_disponible),
      donantes: Number(r.donantes), receptores: Number(r.receptores),
    });
  }
  async ping() { await this.q('SELECT 1'); return true; }
  // ----- administración
  async listarOrgs() {
    return this.q(`SELECT o.*, (SELECT COUNT(*)::int FROM donaciones d WHERE d.donante_sub=o.sub OR d.receptor_sub=o.sub) AS donaciones
                   FROM organizaciones o ORDER BY o.nombre`);
  }
  async listarTodas({ limite = 200 } = {}) { return (await this.q(`${SELECT_DON} ORDER BY d.id DESC LIMIT $1`, [limite])).map(normalizar); }
  async cancelarAdmin(id) {
    const r = await this.q(`UPDATE donaciones SET estado='cancelada' WHERE id=$1 AND estado IN ('disponible','reservada') RETURNING id`, [id]);
    return r.length ? this.getDonacion(id) : null;
  }
}

function armarEstadisticas(s) {
  const imp = calcularImpacto(s.kgEntregado);
  return {
    kg_rescatados: imp.kg,
    raciones_equivalentes: imp.raciones,
    co2e_evitado_kg: imp.co2e_kg,
    donaciones_entregadas: s.donacionesEntregadas,
    donaciones_disponibles: s.donacionesDisponibles,
    kg_disponibles: Math.round(s.kgDisponible * 100) / 100,
    organizaciones_donantes: s.donantes,
    organizaciones_receptoras: s.receptores,
    metodologia: { kg_por_racion: KG_POR_RACION, kg_co2e_por_kg: CO2E_POR_KG },
    generado: new Date().toISOString(),
  };
}

function crearStore(dbCfg) { return dbCfg ? new PgStore(dbCfg) : new MemoryStore(); }

module.exports = { crearStore, MemoryStore, calcularImpacto, ESTADOS, CATEGORIAS, DEPARTAMENTOS, KG_POR_RACION, CO2E_POR_KG };
