'use strict';
// Pruebas de integración con el almacén en memoria (se ejecutan en CI con: npm test).
process.env.DEV_AUTH = '1';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { crearApp, validarDonacion, fechaSV } = require('../src/server');
const { MemoryStore, calcularImpacto } = require('../src/db');
const auth = require('../src/auth');

let server; let base; const store = new MemoryStore();

before(async () => {
  server = http.createServer(crearApp(store));
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const sesion = (sub) => `rs_session=${encodeURIComponent(auth.cookieDev(sub, `${sub}@test.org`))}`;
const post = (ruta, sub, datos) => fetch(base + ruta, {
  method: 'POST', redirect: 'manual',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: sesion(sub) },
  body: new URLSearchParams({ ...datos, csrf: auth.csrfToken(sub) }),
});
const manana = () => new Date(Date.now() + 86400000).toISOString();

test('cálculo de impacto', () => {
  assert.deepStrictEqual(calcularImpacto(42), { kg: 42, raciones: 100, co2e_kg: 105 });
});

test('fechas sin zona se interpretan como hora de El Salvador', () => {
  assert.strictEqual(fechaSV('2026-12-06T18:00').toISOString(), '2026-12-07T00:00:00.000Z');
});

test('validación rechaza datos inválidos', () => {
  assert.throws(() => validarDonacion({ titulo: 'x', kg: -1 }), /título/);
});

test('health check y página de inicio', async () => {
  const r = await fetch(`${base}/api/v1/salud`);
  assert.strictEqual(r.status, 200);
  assert.strictEqual((await r.json()).estado, 'ok');
  const h = await fetch(base + '/');
  assert.strictEqual(h.status, 200);
  assert.match(h.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(await h.text(), /RescateSV/);
});

test('flujo completo: donante publica, receptor reserva, donante confirma entrega', async () => {
  let r = await post('/perfil', 'don1', { nombre: 'Panadería La Espiga', tipo: 'donante', departamento: 'San Salvador' });
  assert.strictEqual(r.status, 302);
  r = await post('/perfil', 'rec1', { nombre: 'Comedor San José', tipo: 'receptor', departamento: 'San Salvador' });
  r = await post('/perfil', 'rec2', { nombre: 'Albergue Esperanza', tipo: 'receptor', departamento: 'San Salvador' });

  r = await post('/donaciones', 'don1', { titulo: 'Pan francés del día', categoria: 'Panadería', kg: '21', departamento: 'San Salvador', direccion: 'Calle Arce 123', vence: manana() });
  assert.strictEqual(r.status, 302);

  const lista = await (await fetch(`${base}/api/v1/donaciones`)).json();
  assert.strictEqual(lista.total, 1);
  assert.strictEqual(lista.donaciones[0].direccion, undefined, 'la API pública no expone la dirección');
  const id = lista.donaciones[0].id;

  // Un receptor no puede publicar; un donante no puede reservar.
  r = await post('/donaciones', 'rec1', { titulo: 'x', categoria: 'Panadería', kg: '1', departamento: 'San Salvador', direccion: 'xxxxx', vence: manana() });
  assert.strictEqual(r.status, 403);
  r = await post(`/donaciones/${id}/reservar`, 'don1', {});
  assert.strictEqual(r.status, 403);

  // Reserva atómica: solo el primero la obtiene.
  await post(`/donaciones/${id}/reservar`, 'rec1', {});
  await post(`/donaciones/${id}/reservar`, 'rec2', {});
  assert.strictEqual((await store.getDonacion(id)).receptor_sub, 'rec1');

  await post(`/donaciones/${id}/entregar`, 'don1', {});
  const s = await (await fetch(`${base}/api/v1/estadisticas`)).json();
  assert.strictEqual(s.kg_rescatados, 21);
  assert.strictEqual(s.raciones_equivalentes, 50);
});

test('CSRF: un formulario sin token es rechazado', async () => {
  const r = await fetch(`${base}/perfil`, {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: sesion('x1') },
    body: 'nombre=Hack&tipo=donante&departamento=San+Salvador',
  });
  assert.strictEqual(r.status, 403);
});

test('API POST sin token devuelve 401', async () => {
  const r = await fetch(`${base}/api/v1/donaciones`, { method: 'POST', body: '{}' });
  assert.strictEqual(r.status, 401);
});

test('estáticos con caché inmutable y sin path traversal', async () => {
  const r = await fetch(`${base}/static/1.0.0/css/styles.css`);
  assert.strictEqual(r.status, 200);
  assert.match(r.headers.get('cache-control'), /immutable/);
  const t = await fetch(`${base}/static/1.0.0/..%2F..%2Fpackage.json`);
  assert.strictEqual(t.status, 404);
});
