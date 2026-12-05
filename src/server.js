'use strict';
// RescateSV - servidor HTTP sin framework (solo módulos nativos de Node.js + pg).

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const config = require('./config');
const auth = require('./auth');
const views = require('./views');
const { crearStore, CATEGORIAS, DEPARTAMENTOS } = require('./db');

const STATIC_DIR = path.join(__dirname, '..', 'public');
const MIME = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const SESSION_COOKIE = 'rs_session';
const PKCE_COOKIE = 'rs_pkce';
const FLASH_COOKIE = 'rs_flash';

// ------------------------------------------------------------------ identidad de la instancia (IMDSv2)
const instancia = { id: os.hostname(), az: 'local' };
async function cargarInstancia() {
  try {
    const ctl = AbortSignal.timeout(1000);
    const r = await fetch('http://169.254.169.254/latest/api/token', {
      method: 'PUT', headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '300' }, signal: ctl });
    if (!r.ok) return;
    const token = await r.text();
    const get = async (p) => {
      const x = await fetch(`http://169.254.169.254/latest/meta-data/${p}`, { headers: { 'X-aws-ec2-metadata-token': token }, signal: AbortSignal.timeout(1000) });
      if (!x.ok) throw new Error('IMDS');
      return x.text();
    };
    instancia.id = await get('instance-id');
    instancia.az = await get('placement/availability-zone');
  } catch { /* fuera de EC2 */ }
}

// ------------------------------------------------------------------ utilidades HTTP
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function cookie(nombre, valor, { maxAge, httpOnly = true } = {}) {
  const partes = [`${nombre}=${encodeURIComponent(valor)}`, 'Path=/', 'SameSite=Lax'];
  if (httpOnly) partes.push('HttpOnly');
  if (config.publicUrl.startsWith('https')) partes.push('Secure');
  if (maxAge !== undefined) partes.push(`Max-Age=${maxAge}`);
  return partes.join('; ');
}

const SEGURIDAD = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; form-action 'self' https://*.amazoncognito.com; frame-ancestors 'none'; base-uri 'self'",
};

function enviar(res, status, body, headers = {}) {
  res.writeHead(status, { ...SEGURIDAD, 'X-Served-By': instancia.id, ...headers });
  res.end(body);
}
function html(res, status, body, extra = {}) {
  // Las páginas HTML pueden ser personalizadas por usuario: nunca se guardan en caché compartida.
  enviar(res, status, body, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', ...extra });
}
function json(res, status, data, { cache = 'no-store', extra = {} } = {}) {
  enviar(res, status, JSON.stringify(data, null, 2), {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, 'Access-Control-Allow-Origin': '*', ...extra,
  });
}
function redirigir(res, url, cookies = []) {
  enviar(res, 302, '', { Location: url, 'Set-Cookie': cookies, 'Cache-Control': 'no-store' });
}

function leerCuerpo(req, limite = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > limite) { reject(Object.assign(new Error('Cuerpo demasiado grande'), { status: 413 })); req.destroy(); } });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}
async function leerFormulario(req) { return Object.fromEntries(new URLSearchParams(await leerCuerpo(req))); }

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// ------------------------------------------------------------------ validación
function fechaSV(valor) {
  // datetime-local llega sin zona horaria: se interpreta como hora de El Salvador (UTC-6).
  if (!valor) return null;
  const s = /[zZ]|[+-]\d\d:?\d\d$/.test(valor) ? valor : `${valor}${valor.length === 16 ? ':00' : ''}-06:00`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function validarDonacion(b) {
  const errores = [];
  const titulo = String(b.titulo || '').trim().slice(0, 100);
  const kg = Number(b.kg);
  const vence = fechaSV(b.vence);
  if (titulo.length < 3) errores.push('El título es muy corto');
  if (!CATEGORIAS.includes(b.categoria)) errores.push('Categoría inválida');
  if (!DEPARTAMENTOS.includes(b.departamento)) errores.push('Departamento inválido');
  if (!(kg > 0 && kg <= 10000)) errores.push('El peso debe estar entre 0.1 y 10000 kg');
  if (!vence || vence.getTime() <= Date.now()) errores.push('La fecha límite de retiro debe ser futura');
  if (vence && vence.getTime() > Date.now() + 14 * 86400000) errores.push('La fecha límite no puede superar 14 días');
  if (String(b.direccion || '').trim().length < 5) errores.push('La dirección de retiro es obligatoria');
  if (errores.length) throw new HttpError(400, errores.join('. '));
  return {
    titulo, categoria: b.categoria, kg: Math.round(kg * 100) / 100, departamento: b.departamento,
    descripcion: String(b.descripcion || '').trim().slice(0, 400), direccion: String(b.direccion).trim().slice(0, 200), vence: vence.toISOString(),
  };
}

// Vista pública de una donación: oculta la dirección exacta y los identificadores internos.
const publica = (d) => ({
  id: d.id, titulo: d.titulo, categoria: d.categoria, descripcion: d.descripcion, kg: d.kg, raciones: d.raciones,
  departamento: d.departamento, vence: d.vence, estado: d.estado, donante: d.donante, creado: d.creado,
});

// ------------------------------------------------------------------ aplicación
function crearApp(store) {
  async function contexto(req) {
    const cookies = parseCookies(req);
    const user = await auth.usuarioDesdeCookie(cookies[SESSION_COOKIE]);
    const org = user ? await store.getOrg(user.sub) : null;
    let flash = null;
    const f = auth.unsign(cookies[FLASH_COOKIE]);
    if (f) { try { flash = JSON.parse(Buffer.from(f, 'base64url').toString()); } catch { /* ignorar */ } }
    return { cookies, user, org, flash, csrf: user ? auth.csrfToken(user.sub) : '' };
  }
  const flashCookie = (tipo, msg) => cookie(FLASH_COOKIE, auth.sign(Buffer.from(JSON.stringify({ tipo, msg })).toString('base64url')), { maxAge: 30 });
  const limpiarFlash = (ctx) => (ctx.flash ? { 'Set-Cookie': cookie(FLASH_COOKIE, '', { maxAge: 0 }) } : {});

  function pagina(res, ctx, titulo, contenido, status = 200) {
    html(res, status, views.layout({ titulo, user: ctx.user, org: ctx.org, contenido, instancia, flash: ctx.flash }), limpiarFlash(ctx));
  }
  function exigirSesion(ctx) { if (!ctx.user) throw new HttpError(401, 'Debes iniciar sesión'); }
  function exigirCsrf(ctx, body) { if (!auth.verificarCsrf(ctx.user.sub, body.csrf)) throw new HttpError(403, 'Token CSRF inválido'); }

  async function apiUsuario(req) {
    // Para la API se acepta un access_token o id_token de Cognito en el encabezado Authorization.
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    if (!m) throw new HttpError(401, 'Falta encabezado Authorization: Bearer <token>');
    try { return await auth.verificarJwt(m[1]); } catch (e) { throw new HttpError(401, `Token inválido: ${e.message}`); }
  }

  const rutas = [
    ['GET', /^\/$/, async (req, res, ctx) => {
      const [estadisticas, recientes] = await Promise.all([store.estadisticas(), store.listarDisponibles({ limite: 6 })]);
      pagina(res, ctx, 'Rescate de alimentos', views.inicio({ estadisticas, recientes }));
    }],
    ['GET', /^\/donaciones$/, async (req, res, ctx, url) => {
      const sel = { departamento: url.searchParams.get('departamento') || '', categoria: url.searchParams.get('categoria') || '' };
      const donaciones = await store.listarDisponibles({ departamento: sel.departamento || null, categoria: sel.categoria || null });
      pagina(res, ctx, 'Donaciones disponibles', views.listado({ donaciones, sel, org: ctx.org, csrf: ctx.csrf }));
    }],
    ['GET', /^\/acerca$/, async (req, res, ctx) => pagina(res, ctx, 'ODS 2 Hambre cero', views.acerca())],
    ['GET', /^\/api\/?$/, async (req, res, ctx) => pagina(res, ctx, 'API', views.api())],

    // ----- autenticación
    ['GET', /^\/login$/, async (req, res, ctx) => {
      if (ctx.user) return redirigir(res, '/panel');
      if (!auth.cognitoConfigurado()) {
        if (config.devAuth) return pagina(res, ctx, 'Ingresar', views.loginDev());
        throw new HttpError(503, 'El inicio de sesión no está configurado');
      }
      const { url, cookie: c } = auth.iniciarLogin();
      redirigir(res, url, [cookie(PKCE_COOKIE, c, { maxAge: 600 })]);
    }],
    ['POST', /^\/login-dev$/, async (req, res) => {
      if (!config.devAuth) throw new HttpError(404, 'No encontrado');
      const b = await leerFormulario(req);
      const email = String(b.email || 'demo@rescatesv.org').toLowerCase();
      redirigir(res, '/panel', [cookie(SESSION_COOKIE, auth.cookieDev(`dev-${email}`, email), { maxAge: 3600 })]);
    }],
    ['GET', /^\/auth\/callback$/, async (req, res, ctx, url) => {
      const code = url.searchParams.get('code');
      if (!code) throw new HttpError(400, url.searchParams.get('error_description') || 'Falta el código de autorización');
      const tokens = await auth.completarLogin(code, url.searchParams.get('state'), ctx.cookies[PKCE_COOKIE]);
      redirigir(res, '/panel', [
        cookie(SESSION_COOKIE, tokens.id_token, { maxAge: tokens.expires_in || 3600 }),
        cookie(PKCE_COOKIE, '', { maxAge: 0 }),
      ]);
    }],
    ['GET', /^\/logout$/, async (req, res) => {
      const destino = auth.cognitoConfigurado() ? auth.urlLogout() : '/';
      redirigir(res, destino, [cookie(SESSION_COOKIE, '', { maxAge: 0 })]);
    }],

    // ----- panel
    ['GET', /^\/panel$/, async (req, res, ctx) => {
      if (!ctx.user) return redirigir(res, '/login');
      if (!ctx.org) return pagina(res, ctx, 'Registro', views.perfil({ user: ctx.user, csrf: ctx.csrf }));
      if (ctx.org.tipo === 'donante') {
        const donaciones = await store.listarPorDonante(ctx.user.sub);
        return pagina(res, ctx, 'Mi panel', views.panelDonante({ org: ctx.org, donaciones, csrf: ctx.csrf }));
      }
      const [reservas, disponibles] = await Promise.all([
        store.listarPorReceptor(ctx.user.sub), store.listarDisponibles({ departamento: ctx.org.departamento, limite: 10 })]);
      pagina(res, ctx, 'Mi panel', views.panelReceptor({ org: ctx.org, reservas, disponibles, csrf: ctx.csrf }));
    }],
    ['POST', /^\/perfil$/, async (req, res, ctx) => {
      exigirSesion(ctx);
      const b = await leerFormulario(req);
      exigirCsrf(ctx, b);
      const nombre = String(b.nombre || '').trim().slice(0, 120);
      if (nombre.length < 3 || !['donante', 'receptor'].includes(b.tipo) || !DEPARTAMENTOS.includes(b.departamento)) {
        throw new HttpError(400, 'Datos de la organización incompletos');
      }
      // El tipo no puede cambiarse después del registro.
      const tipo = ctx.org ? ctx.org.tipo : b.tipo;
      await store.upsertOrg({ sub: ctx.user.sub, email: ctx.user.email, nombre, tipo, departamento: b.departamento, telefono: String(b.telefono || '').slice(0, 20) });
      redirigir(res, '/panel', [flashCookie('ok', '¡Organización registrada!')]);
    }],
    ['POST', /^\/donaciones$/, async (req, res, ctx) => {
      exigirSesion(ctx);
      const b = await leerFormulario(req);
      exigirCsrf(ctx, b);
      if (ctx.org?.tipo !== 'donante') throw new HttpError(403, 'Solo los donantes pueden publicar');
      let datos;
      try { datos = validarDonacion(b); } catch (e) { return redirigir(res, '/panel', [flashCookie('error', e.message)]); }
      await store.crearDonacion({ ...datos, donante_sub: ctx.user.sub });
      redirigir(res, '/panel', [flashCookie('ok', 'Donación publicada. Las organizaciones receptoras ya pueden verla.')]);
    }],
    ['POST', /^\/donaciones\/(\d+)\/(reservar|entregar|cancelar)$/, async (req, res, ctx, url, m) => {
      exigirSesion(ctx);
      const b = await leerFormulario(req);
      exigirCsrf(ctx, b);
      const [, id, accion] = m;
      let r;
      if (accion === 'reservar') {
        if (ctx.org?.tipo !== 'receptor') throw new HttpError(403, 'Solo las organizaciones receptoras pueden reservar');
        r = await store.reservar(id, ctx.user.sub);
        return redirigir(res, '/panel', [flashCookie(r ? 'ok' : 'error', r ? `Reservaste "${r.titulo}". Ya puedes ver la dirección de retiro.` : 'Esa donación ya no está disponible.')]);
      }
      if (accion === 'entregar') r = await store.cambiarEstado(id, ctx.user.sub, ['reservada'], 'entregada');
      else r = await store.cambiarEstado(id, ctx.user.sub, ['disponible', 'reservada'], 'cancelada');
      redirigir(res, '/panel', [flashCookie(r ? 'ok' : 'error', r ? (accion === 'entregar' ? 'Entrega confirmada. ¡Gracias por rescatar alimentos!' : 'Publicación cancelada.') : 'No se pudo actualizar la donación.')]);
    }],

    // ----- administración (grupo "administradores" de Cognito)
    ['GET', /^\/admin$/, async (req, res, ctx) => {
      if (!ctx.user) return redirigir(res, '/login');
      if (!ctx.user.admin) throw new HttpError(403, 'Esta sección es solo para administradores');
      const [estadisticas, orgs, donaciones] = await Promise.all([store.estadisticas(), store.listarOrgs(), store.listarTodas({ limite: 100 })]);
      pagina(res, ctx, 'Administración', views.admin({ estadisticas, orgs, donaciones, csrf: ctx.csrf, user: ctx.user }));
    }],
    ['POST', /^\/admin\/donaciones\/(\d+)\/cancelar$/, async (req, res, ctx, url, m) => {
      exigirSesion(ctx);
      if (!ctx.user.admin) throw new HttpError(403, 'Esta sección es solo para administradores');
      exigirCsrf(ctx, await leerFormulario(req));
      const r = await store.cancelarAdmin(m[1]);
      redirigir(res, '/admin', [flashCookie(r ? 'ok' : 'error', r ? `Publicación #${r.id} dada de baja.` : 'No se pudo dar de baja.')]);
    }],

    // ----- API REST v1
    ['GET', /^\/api\/v1\/salud$/, async (req, res) => {
      let db = 'ok';
      try { await store.ping(); } catch { db = 'error'; }
      json(res, db === 'ok' ? 200 : 503, { estado: db === 'ok' ? 'ok' : 'degradado', db, instancia: instancia.id, zona: instancia.az, version: config.version, uptime_s: Math.round(process.uptime()) });
    }],
    ['GET', /^\/api\/v1\/estadisticas$/, async (req, res) => {
      json(res, 200, await store.estadisticas(), { cache: 'public, max-age=60, s-maxage=60' });
    }],
    ['GET', /^\/api\/v1\/donaciones$/, async (req, res, ctx, url) => {
      const dep = url.searchParams.get('departamento'); const cat = url.searchParams.get('categoria');
      const lista = await store.listarDisponibles({ departamento: dep || null, categoria: cat || null, limite: Math.min(Number(url.searchParams.get('limite')) || 100, 500) });
      json(res, 200, { total: lista.length, donaciones: lista.map(publica) }, { cache: 'public, max-age=30, s-maxage=30' });
    }],
    ['GET', /^\/api\/v1\/donaciones\/(\d+)$/, async (req, res, ctx, url, m) => {
      const d = await store.getDonacion(m[1]);
      if (!d) throw new HttpError(404, 'Donación no encontrada');
      json(res, 200, publica(d));
    }],
    ['POST', /^\/api\/v1\/donaciones$/, async (req, res) => {
      const claims = await apiUsuario(req);
      const org = await store.getOrg(claims.sub);
      if (org?.tipo !== 'donante') throw new HttpError(403, 'El token no pertenece a una organización donante registrada');
      let body;
      try { body = JSON.parse(await leerCuerpo(req)); } catch { throw new HttpError(400, 'JSON inválido'); }
      const d = await store.crearDonacion({ ...validarDonacion(body), donante_sub: claims.sub });
      json(res, 201, publica(d), { extra: { Location: `/api/v1/donaciones/${d.id}` } });
    }],
    ['GET', /^\/api\/v1\/admin\/organizaciones$/, async (req, res) => {
      const claims = await apiUsuario(req);
      if (!auth.esAdmin(claims)) throw new HttpError(403, 'Se requiere el grupo administradores');
      json(res, 200, { organizaciones: await store.listarOrgs() });
    }],
    ['GET', /^\/api\/v1\/openapi\.json$/, async (req, res) => {
      json(res, 200, require('./openapi')(config.publicUrl), { cache: 'public, max-age=300' });
    }],
  ];

  async function servirEstatico(req, res, pathname) {
    // /static/<version>/<ruta>: la versión en la ruta permite caché "immutable" de 1 año en el CDN.
    const rel = pathname.replace(/^\/static\/[^/]+\//, '');
    const archivo = path.normalize(path.join(STATIC_DIR, rel));
    if (!archivo.startsWith(STATIC_DIR + path.sep)) throw new HttpError(404, 'No encontrado');
    let data;
    try { data = await fs.promises.readFile(archivo); } catch { throw new HttpError(404, 'No encontrado'); }
    enviar(res, 200, data, { 'Content-Type': MIME[path.extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable' });
  }

  return async function handler(req, res) {
    const inicio = Date.now();
    const url = new URL(req.url, 'http://localhost');
    res.on('finish', () => {
      if (url.pathname !== '/api/v1/salud') console.log(JSON.stringify({ t: new Date().toISOString(), m: req.method, p: url.pathname, s: res.statusCode, ms: Date.now() - inicio, ip: req.headers['x-forwarded-for'] || req.socket.remoteAddress }));
    });
    try {
      // Defensa en profundidad: si se configuró ORIGIN_VERIFY, solo se acepta tráfico que pasó por la CDN (Cloudflare).
      if (config.originVerify && url.pathname !== '/api/v1/salud' && req.headers['x-origin-verify'] !== config.originVerify) {
        throw new HttpError(403, 'Acceso directo no permitido');
      }
      // Dominio canónico: chambalink.online -> www.chambalink.online
      const canon = new URL(config.publicUrl).host;
      if (req.headers.host && canon.startsWith('www.') && req.headers.host === canon.slice(4)) {
        return enviar(res, 301, '', { Location: config.publicUrl + req.url, 'Cache-Control': 'public, max-age=3600' });
      }
      if (req.method === 'GET' && url.pathname.startsWith('/static/')) return await servirEstatico(req, res, url.pathname);
      if (req.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
        return enviar(res, 204, '', { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST', 'Access-Control-Allow-Headers': 'Authorization,Content-Type' });
      }
      const ctx = url.pathname.startsWith('/api/v1/') ? {} : await contexto(req);
      for (const [metodo, re, fn] of rutas) {
        const m = re.exec(url.pathname);
        if (m && metodo === req.method) return await fn(req, res, ctx, url, m);
      }
      throw new HttpError(404, 'Página no encontrada');
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(e);
      if (res.headersSent) return res.end();
      const mensaje = status >= 500 ? 'Ocurrió un error inesperado' : e.message;
      if (url.pathname.startsWith('/api/')) return json(res, status, { error: mensaje });
      if (status === 401) return redirigir(res, '/login');
      html(res, status, views.layout({ titulo: 'Error', contenido: views.error({ codigo: status, mensaje }), instancia }));
    }
  };
}

async function main() {
  await cargarInstancia();
  const store = crearStore(config.db);
  for (let intento = 1; ; intento++) {
    try { await store.init(); break; } catch (e) {
      console.error(`No se pudo inicializar la base de datos (intento ${intento}): ${e.message}`);
      if (intento >= 10) throw e;
      await new Promise((r) => setTimeout(r, 3000 * intento));
    }
  }
  const server = http.createServer(crearApp(store));
  server.keepAliveTimeout = 65000; // mayor que el idle timeout del ALB (60 s)
  server.headersTimeout = 66000;
  server.listen(config.port, () => console.log(`RescateSV v${config.version} escuchando en :${config.port} (instancia ${instancia.id}, ${config.db ? 'PostgreSQL' : 'memoria'})`));
  const cerrar = () => server.close(() => process.exit(0));
  process.on('SIGTERM', cerrar);
  process.on('SIGINT', cerrar);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { crearApp, validarDonacion, fechaSV };
