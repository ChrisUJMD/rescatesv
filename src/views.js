'use strict';
// Plantillas HTML renderizadas en el servidor (sin dependencias).

const { CATEGORIAS, DEPARTAMENTOS } = require('./db');
const config = require('./config');

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n, d = 0) => Number(n || 0).toLocaleString('es-SV', { maximumFractionDigits: d, minimumFractionDigits: d });
const fecha = (iso) => new Date(iso).toLocaleString('es-SV', { timeZone: 'America/El_Salvador', dateStyle: 'medium', timeStyle: 'short' });
const asset = (p) => `/static/${config.version}/${p}`;

function horasRestantes(iso) {
  const h = (new Date(iso).getTime() - Date.now()) / 3600000;
  if (h <= 0) return 'vencida';
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} días`;
}

function layout({ titulo, user, org, contenido, instancia, flash }) {
  const nav = user
    ? `${user.admin ? '<a href="/admin">Administración</a>' : ''}<a href="/panel">Mi panel</a><a href="/logout" class="btn btn-ghost">Cerrar sesión</a>`
    : `<a href="/login" class="btn btn-primary">Ingresar</a>`;
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)} · RescateSV</title>
<meta name="description" content="RescateSV conecta excedentes de alimentos con comedores y organizaciones sociales de El Salvador. ODS 2: Hambre cero.">
<link rel="icon" href="${asset('img/logo.svg')}" type="image/svg+xml">
<link rel="stylesheet" href="${asset('css/styles.css')}">
</head>
<body>
<header class="top">
  <div class="wrap top-in">
    <a href="/" class="brand"><img src="${asset('img/logo.svg')}" alt="" width="34" height="34"><span>Rescate<b>SV</b></span></a>
    <nav class="nav"><a href="/donaciones">Donaciones</a><a href="/api">API</a><a href="/acerca">ODS 2</a>${nav}</nav>
  </div>
</header>
${flash ? `<div class="wrap"><div class="flash flash-${esc(flash.tipo)}">${esc(flash.msg)}</div></div>` : ''}
<main>${contenido}</main>
<footer class="foot">
  <div class="wrap foot-in">
    <div><b>RescateSV</b> · Menos desperdicio, más platos servidos. Proyecto alineado al <a href="/acerca">ODS 2 Hambre cero</a>.</div>
    <div class="infra" title="Servidor que atendió esta petición (demuestra el balanceo de carga)">
      <span class="dot"></span> Servidor: <code>${esc(instancia.id)}</code> · Zona: <code>${esc(instancia.az)}</code> · v${esc(config.version)}
    </div>
  </div>
</footer>
<script src="${asset('js/app.js')}" defer></script>
</body>
</html>`;
}

function stats(s) {
  return `<section class="stats">
    <div class="stat"><span class="stat-n" data-count="${s.kg_rescatados}">${num(s.kg_rescatados, 1)}</span><span class="stat-l">kg de alimento rescatado</span></div>
    <div class="stat"><span class="stat-n" data-count="${s.raciones_equivalentes}">${num(s.raciones_equivalentes)}</span><span class="stat-l">raciones equivalentes</span></div>
    <div class="stat"><span class="stat-n" data-count="${s.co2e_evitado_kg}">${num(s.co2e_evitado_kg, 1)}</span><span class="stat-l">kg CO₂e evitados</span></div>
    <div class="stat"><span class="stat-n">${num(s.organizaciones_donantes + s.organizaciones_receptoras)}</span><span class="stat-l">organizaciones en la red</span></div>
  </section>`;
}

function tarjeta(d, { acciones = '', mostrarDireccion = false } = {}) {
  return `<article class="card don estado-${esc(d.estado)}">
    <div class="don-top"><span class="tag">${esc(d.categoria)}</span><span class="estado">${esc(d.estado)}</span></div>
    <h3>${esc(d.titulo)}</h3>
    ${d.descripcion ? `<p class="muted">${esc(d.descripcion)}</p>` : ''}
    <dl class="don-meta">
      <div><dt>Cantidad</dt><dd>${num(d.kg, 1)} kg · ≈ ${num(d.raciones)} raciones</dd></div>
      <div><dt>Departamento</dt><dd>${esc(d.departamento)}</dd></div>
      <div><dt>Retirar antes de</dt><dd>${fecha(d.vence)} <small>(${horasRestantes(d.vence)})</small></dd></div>
      ${d.donante ? `<div><dt>Donante</dt><dd>${esc(d.donante)}</dd></div>` : ''}
      ${d.receptor ? `<div><dt>Reservado por</dt><dd>${esc(d.receptor)}</dd></div>` : ''}
      ${mostrarDireccion ? `<div><dt>Dirección de retiro</dt><dd>${esc(d.direccion)}</dd></div>` : ''}
    </dl>
    ${acciones ? `<div class="don-actions">${acciones}</div>` : ''}
  </article>`;
}

function inicio({ estadisticas, recientes }) {
  return `
  <section class="hero">
    <div class="wrap hero-in">
      <div>
        <p class="eyebrow">ODS 2 · Hambre cero · El Salvador</p>
        <h1>La comida que sobra en un lugar es la que falta en otro.</h1>
        <p class="lead">RescateSV conecta a supermercados, panaderías y restaurantes que tienen excedentes aptos para el consumo con comedores, albergues y ONG que alimentan a quienes más lo necesitan, antes de que esa comida termine en la basura.</p>
        <div class="hero-cta"><a class="btn btn-primary" href="/login">Unir mi organización</a><a class="btn btn-ghost" href="/donaciones">Ver donaciones disponibles</a></div>
      </div>
      <div class="hero-art" aria-hidden="true"><img src="${asset('img/hero.svg')}" alt="" width="420" height="340"></div>
    </div>
  </section>
  <div class="wrap">
    ${stats(estadisticas)}
    <section class="how">
      <h2>¿Cómo funciona?</h2>
      <ol class="steps">
        <li><b>Publica</b><span>El donante registra el excedente: qué es, cuántos kg y hasta cuándo puede retirarse.</span></li>
        <li><b>Reserva</b><span>Un comedor u ONG verificada lo reserva. La reserva es atómica: nadie más puede tomarla.</span></li>
        <li><b>Retira</b><span>La organización receptora ve la dirección y retira los alimentos a tiempo.</span></li>
        <li><b>Mide</b><span>Al confirmar la entrega se suman kg, raciones y CO₂e evitado al impacto público.</span></li>
      </ol>
    </section>
    <section>
      <div class="sec-head"><h2>Disponibles ahora</h2><a href="/donaciones">Ver todas →</a></div>
      ${recientes.length ? `<div class="grid">${recientes.map((d) => tarjeta(d)).join('')}</div>` : '<p class="empty">No hay donaciones disponibles en este momento.</p>'}
    </section>
  </div>`;
}

function filtros(sel) {
  const opt = (arr, v) => arr.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  return `<form class="filters" method="get">
    <label>Departamento<select name="departamento"><option value="">Todos</option>${opt(DEPARTAMENTOS, sel.departamento)}</select></label>
    <label>Categoría<select name="categoria"><option value="">Todas</option>${opt(CATEGORIAS, sel.categoria)}</select></label>
    <button class="btn btn-ghost">Filtrar</button>
  </form>`;
}

function listado({ donaciones, sel, org, csrf }) {
  const puedeReservar = org && org.tipo === 'receptor';
  return `<div class="wrap page">
    <h1>Donaciones disponibles</h1>
    <p class="muted">Alimentos aptos para consumo publicados por donantes verificados. ${puedeReservar ? '' : 'Inicia sesión como organización receptora para reservar.'}</p>
    ${filtros(sel)}
    ${donaciones.length ? `<div class="grid">${donaciones.map((d) => tarjeta(d, {
      acciones: puedeReservar ? `<form method="post" action="/donaciones/${d.id}/reservar"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="btn btn-primary">Reservar</button></form>` : '',
    })).join('')}</div>` : '<p class="empty">No hay donaciones con esos filtros.</p>'}
  </div>`;
}

function perfil({ user, csrf }) {
  const opt = DEPARTAMENTOS.map((d) => `<option>${esc(d)}</option>`).join('');
  return `<div class="wrap page narrow">
    <h1>Registra tu organización</h1>
    <p class="muted">Sesión iniciada como <b>${esc(user.email)}</b>. Completa estos datos una sola vez.</p>
    <form method="post" action="/perfil" class="form card">
      <input type="hidden" name="csrf" value="${esc(csrf)}">
      <label>Nombre de la organización<input name="nombre" required maxlength="120" placeholder="Ej. Panadería La Espiga / Comedor San José"></label>
      <fieldset class="radio">
        <legend>¿Qué rol tendrá?</legend>
        <label><input type="radio" name="tipo" value="donante" required> <span><b>Donante</b><small>Supermercado, panadería, restaurante, productor</small></span></label>
        <label><input type="radio" name="tipo" value="receptor"> <span><b>Receptor</b><small>Comedor, albergue, ONG, parroquia</small></span></label>
      </fieldset>
      <label>Departamento<select name="departamento" required>${opt}</select></label>
      <label>Teléfono de contacto<input name="telefono" maxlength="20" placeholder="2222-0000"></label>
      <button class="btn btn-primary">Guardar</button>
    </form>
  </div>`;
}

function panelDonante({ org, donaciones, csrf }) {
  const optCat = CATEGORIAS.map((c) => `<option>${esc(c)}</option>`).join('');
  const optDep = DEPARTAMENTOS.map((d) => `<option ${d === org.departamento ? 'selected' : ''}>${esc(d)}</option>`).join('');
  const manana = new Date(Date.now() + 24 * 3600000 - 6 * 3600000).toISOString().slice(0, 16);
  const accion = (d) => {
    const f = (ruta, txt, cls) => `<form method="post" action="/donaciones/${d.id}/${ruta}"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="btn ${cls}">${txt}</button></form>`;
    if (d.estado === 'reservada') return f('entregar', 'Confirmar entrega', 'btn-primary') + f('cancelar', 'Cancelar', 'btn-ghost');
    if (d.estado === 'disponible') return f('cancelar', 'Retirar publicación', 'btn-ghost');
    return '';
  };
  const entregado = donaciones.filter((d) => d.estado === 'entregada').reduce((s, d) => s + d.kg, 0);
  return `<div class="wrap page">
    <div class="sec-head"><h1>${esc(org.nombre)}</h1><span class="pill">Donante · ${esc(org.departamento)}</span></div>
    <p class="muted">Has entregado <b>${num(entregado, 1)} kg</b> de alimentos (≈ ${num(Math.floor(entregado / 0.42))} raciones).</p>
    <div class="cols">
      <form method="post" action="/donaciones" class="form card">
        <h2>Publicar excedente</h2>
        <input type="hidden" name="csrf" value="${esc(csrf)}">
        <label>Título<input name="titulo" required maxlength="100" placeholder="Ej. 40 panes francés del día"></label>
        <label>Categoría<select name="categoria" required>${optCat}</select></label>
        <label>Descripción<textarea name="descripcion" maxlength="400" rows="3" placeholder="Estado, empaque, condiciones de conservación"></textarea></label>
        <div class="row">
          <label>Peso (kg)<input name="kg" type="number" min="0.1" max="10000" step="0.1" required></label>
          <label>Retirar antes de<input name="vence" type="datetime-local" required value="${manana}"></label>
        </div>
        <label>Departamento<select name="departamento" required>${optDep}</select></label>
        <label>Dirección de retiro<input name="direccion" required maxlength="200" placeholder="Solo visible para quien reserve"></label>
        <button class="btn btn-primary">Publicar donación</button>
      </form>
      <section>
        <h2>Mis publicaciones</h2>
        ${donaciones.length ? donaciones.map((d) => tarjeta(d, { acciones: accion(d), mostrarDireccion: true })).join('') : '<p class="empty">Aún no has publicado donaciones.</p>'}
      </section>
    </div>
  </div>`;
}

function panelReceptor({ org, reservas, disponibles, csrf }) {
  const recibido = reservas.filter((d) => d.estado === 'entregada').reduce((s, d) => s + d.kg, 0);
  return `<div class="wrap page">
    <div class="sec-head"><h1>${esc(org.nombre)}</h1><span class="pill">Receptor · ${esc(org.departamento)}</span></div>
    <p class="muted">Has recibido <b>${num(recibido, 1)} kg</b> de alimentos (≈ ${num(Math.floor(recibido / 0.42))} raciones).</p>
    <div class="cols">
      <section>
        <h2>Mis reservas</h2>
        ${reservas.length ? reservas.map((d) => tarjeta(d, { mostrarDireccion: d.estado === 'reservada' })).join('') : '<p class="empty">Aún no tienes reservas.</p>'}
      </section>
      <section>
        <div class="sec-head"><h2>Cerca de ti (${esc(org.departamento)})</h2><a href="/donaciones">Ver todo →</a></div>
        ${disponibles.length ? disponibles.map((d) => tarjeta(d, {
          acciones: `<form method="post" action="/donaciones/${d.id}/reservar"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="btn btn-primary">Reservar</button></form>`,
        })).join('') : '<p class="empty">No hay donaciones disponibles en tu departamento ahora.</p>'}
      </section>
    </div>
  </div>`;
}

function admin({ estadisticas: s, orgs, donaciones, csrf, user }) {
  const fila = (d) => `<tr><td>${d.id}</td><td>${esc(d.titulo)}</td><td>${esc(d.donante)}</td><td>${esc(d.receptor || '—')}</td>
    <td>${num(d.kg, 1)}</td><td><span class="pill">${esc(d.estado)}</span></td><td>${fecha(d.creado)}</td>
    <td>${['disponible', 'reservada'].includes(d.estado) ? `<form method="post" action="/admin/donaciones/${d.id}/cancelar"><input type="hidden" name="csrf" value="${esc(csrf)}"><button class="btn btn-ghost">Dar de baja</button></form>` : ''}</td></tr>`;
  return `<div class="wrap page">
    <div class="sec-head"><h1>Administración</h1><span class="pill">Administrador · ${esc(user.email)}</span></div>
    <p class="muted">Solo los miembros del grupo <code>${esc(config.cognito.adminGroup)}</code> de Amazon Cognito ven esta página.
      Puedes revisar todas las organizaciones y dar de baja publicaciones inapropiadas.</p>
    ${stats(s)}
    <h2>Organizaciones (${orgs.length})</h2>
    <table class="table"><thead><tr><th>Nombre</th><th>Tipo</th><th>Departamento</th><th>Correo</th><th>Teléfono</th></tr></thead><tbody>
      ${orgs.map((o) => `<tr><td>${esc(o.nombre)}</td><td>${esc(o.tipo)}</td><td>${esc(o.departamento)}</td><td>${esc(o.email)}</td><td>${esc(o.telefono || '—')}</td></tr>`).join('')}
    </tbody></table>
    <h2>Donaciones (últimas ${donaciones.length})</h2>
    <table class="table"><thead><tr><th>#</th><th>Título</th><th>Donante</th><th>Receptor</th><th>kg</th><th>Estado</th><th>Publicada</th><th></th></tr></thead><tbody>
      ${donaciones.map(fila).join('')}
    </tbody></table>
  </div>`;
}

function api() {
  const ep = (m, p, d, auth) => `<tr><td><span class="method m-${m.toLowerCase()}">${m}</span></td><td><code>${p}</code></td><td>${d}</td><td>${auth === 'admin' ? 'Bearer · grupo administradores' : auth ? 'Bearer (Cognito)' : 'Pública'}</td></tr>`;
  return `<div class="wrap page">
    <h1>API pública de RescateSV</h1>
    <p class="lead">Datos abiertos de impacto y donaciones disponibles, para que municipalidades, ONG y medios puedan integrarlos. Especificación OpenAPI: <a href="/api/v1/openapi.json"><code>/api/v1/openapi.json</code></a></p>
    <table class="table">
      <thead><tr><th>Método</th><th>Ruta</th><th>Descripción</th><th>Acceso</th></tr></thead>
      <tbody>
        ${ep('GET', '/api/v1/estadisticas', 'Impacto acumulado: kg rescatados, raciones, CO₂e evitado. En caché de CDN 60 s.', false)}
        ${ep('GET', '/api/v1/donaciones?departamento=&categoria=', 'Donaciones disponibles (sin dirección exacta).', false)}
        ${ep('GET', '/api/v1/donaciones/{id}', 'Detalle de una donación.', false)}
        ${ep('POST', '/api/v1/donaciones', 'Publicar una donación desde el sistema de inventario del donante.', true)}
        ${ep('GET', '/api/v1/salud', 'Health check usado por el balanceador de carga.', false)}
        ${ep('GET', '/api/v1/admin/organizaciones', 'Listado completo de organizaciones con contacto.', 'admin')}
      </tbody>
    </table>
    <h2>Ejemplo</h2>
    <pre class="code">curl ${esc(config.publicUrl)}/api/v1/estadisticas</pre>
    <pre class="code">curl -X POST ${esc(config.publicUrl)}/api/v1/donaciones \\
  -H "Authorization: Bearer &lt;ACCESS_TOKEN&gt;" -H "Content-Type: application/json" \\
  -d '{"titulo":"Pan dulce del día","categoria":"Panadería","kg":12.5,
       "departamento":"San Salvador","direccion":"Col. Escalón, 3a calle","vence":"2026-12-06T18:00:00-06:00"}'</pre>
  </div>`;
}

function acerca() {
  return `<div class="wrap page narrow prose">
    <p class="eyebrow">Objetivo de Desarrollo Sostenible 2</p>
    <h1>Hambre cero</h1>
    <p>El ODS 2 busca poner fin al hambre, lograr la seguridad alimentaria y mejorar la nutrición. Su meta 2.1 plantea asegurar el acceso de todas las personas, en particular las más vulnerables, a una alimentación sana, nutritiva y suficiente durante todo el año.</p>
    <p>Al mismo tiempo, una parte importante de los alimentos que se producen se pierde o se desperdicia. RescateSV ataca ambos problemas a la vez: convierte excedentes que se iban a desechar en raciones para comedores y albergues, y mide públicamente ese impacto.</p>
    <h2>Cómo medimos el impacto</h2>
    <ul>
      <li><b>Raciones equivalentes</b>: kg entregados ÷ 0.42 kg por ración.</li>
      <li><b>CO₂e evitado</b>: kg entregados × 2.5 kg CO₂e por kg de alimento que no termina en el relleno sanitario.</li>
    </ul>
    <p class="muted">Solo se contabilizan las donaciones cuya entrega fue confirmada por el donante.</p>
  </div>`;
}

function error({ codigo, mensaje }) {
  return `<div class="wrap page narrow center"><p class="eyebrow">Error ${esc(codigo)}</p><h1>${esc(mensaje)}</h1><p><a class="btn btn-ghost" href="/">Volver al inicio</a></p></div>`;
}

function loginDev() {
  return `<div class="wrap page narrow">
    <h1>Ingreso de desarrollo</h1>
    <p class="muted">Cognito no está configurado en este entorno (modo local). En producción el ingreso usa Amazon Cognito con MFA.</p>
    <form method="post" action="/login-dev" class="form card">
      <label>Correo<input name="email" type="email" required value="demo@rescatesv.org"></label>
      <button class="btn btn-primary">Entrar</button>
    </form>
  </div>`;
}

module.exports = { admin, layout, inicio, listado, perfil, panelDonante, panelReceptor, api, acerca, error, loginDev, esc };
