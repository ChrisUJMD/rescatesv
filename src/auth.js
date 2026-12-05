'use strict';
// Autenticación con Amazon Cognito (OAuth 2.0 Authorization Code + PKCE).
// La autenticación multifactor (TOTP) la exige el User Pool de Cognito (MFA = ON).
// La app solo recibe el id_token ya firmado por Cognito y verifica su firma RS256 con las llaves públicas (JWKS).

const crypto = require('crypto');
const config = require('./config');

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const fromB64url = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// ----------------------------------------------------------------- firma HMAC para cookies propias
function sign(value) {
  const mac = b64url(crypto.createHmac('sha256', config.sessionSecret).update(value).digest());
  return `${value}.${mac}`;
}
function unsign(signed) {
  if (!signed || typeof signed !== 'string') return null;
  const i = signed.lastIndexOf('.');
  if (i < 0) return null;
  const value = signed.slice(0, i);
  const expected = sign(value);
  const a = Buffer.from(expected); const b = Buffer.from(signed);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? value : null;
}

function csrfToken(sub) {
  return b64url(crypto.createHmac('sha256', config.sessionSecret).update(`csrf:${sub}`).digest()).slice(0, 32);
}
function verificarCsrf(sub, token) {
  const a = Buffer.from(csrfToken(sub)); const b = Buffer.from(String(token || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ----------------------------------------------------------------- JWKS + verificación de JWT
const issuer = () => `https://cognito-idp.${config.cognito.region}.amazonaws.com/${config.cognito.userPoolId}`;
let jwksCache = { keys: new Map(), fetched: 0 };

async function obtenerLlave(kid) {
  const fresco = Date.now() - jwksCache.fetched < 3600 * 1000;
  if (!jwksCache.keys.has(kid) || !fresco) {
    const res = await fetch(`${issuer()}/.well-known/jwks.json`);
    if (!res.ok) throw new Error(`JWKS HTTP ${res.status}`);
    const { keys } = await res.json();
    jwksCache = { keys: new Map(keys.map((k) => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })])), fetched: Date.now() };
  }
  return jwksCache.keys.get(kid);
}

async function verificarJwt(token, { tokenUse } = {}) {
  const partes = String(token || '').split('.');
  if (partes.length !== 3) throw new Error('JWT mal formado');
  const header = JSON.parse(fromB64url(partes[0]).toString());
  const payload = JSON.parse(fromB64url(partes[1]).toString());
  if (header.alg !== 'RS256') throw new Error('Algoritmo no permitido');
  const llave = await obtenerLlave(header.kid);
  if (!llave) throw new Error('kid desconocido');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${partes[0]}.${partes[1]}`), llave, fromB64url(partes[2]));
  if (!ok) throw new Error('Firma inválida');
  if (payload.iss !== issuer()) throw new Error('Emisor inválido');
  if (payload.exp * 1000 < Date.now()) throw new Error('Token expirado');
  if (tokenUse && payload.token_use !== tokenUse) throw new Error('token_use inválido');
  const aud = payload.aud || payload.client_id;
  if (aud !== config.cognito.clientId) throw new Error('Audiencia inválida');
  return payload;
}

// ----------------------------------------------------------------- flujo OAuth con PKCE
function iniciarLogin() {
  const verifier = b64url(crypto.randomBytes(32));
  const state = b64url(crypto.randomBytes(16));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.cognito.clientId,
    redirect_uri: `${config.publicUrl}/auth/callback`,
    scope: 'openid email profile',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return {
    url: `${config.cognito.domain}/oauth2/authorize?${params}`,
    cookie: sign(b64url(JSON.stringify({ state, verifier }))),
  };
}

async function completarLogin(code, state, pkceCookie) {
  const raw = unsign(pkceCookie);
  if (!raw) throw new Error('Sesión de inicio de sesión inválida o expirada');
  const pkce = JSON.parse(fromB64url(raw).toString());
  if (pkce.state !== state) throw new Error('Parámetro state no coincide');
  const res = await fetch(`${config.cognito.domain}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.cognito.clientId,
      code,
      redirect_uri: `${config.publicUrl}/auth/callback`,
      code_verifier: pkce.verifier,
    }),
  });
  if (!res.ok) throw new Error(`Cognito token HTTP ${res.status}`);
  const tokens = await res.json();
  await verificarJwt(tokens.id_token, { tokenUse: 'id' });
  return tokens;
}

function urlLogout() {
  const params = new URLSearchParams({ client_id: config.cognito.clientId, logout_uri: `${config.publicUrl}/` });
  return `${config.cognito.domain}/logout?${params}`;
}

// ----------------------------------------------------------------- usuario actual
async function usuarioDesdeCookie(valor) {
  if (!valor) return null;
  if (config.devAuth && valor.startsWith('dev:')) {
    const raw = unsign(valor.slice(4));
    if (!raw) return null;
    const { sub, email } = JSON.parse(fromB64url(raw).toString());
    return { sub, email, mfa: false, dev: true, admin: config.devAdmins.includes(String(email).toLowerCase()) };
  }
  try {
    const p = await verificarJwt(valor, { tokenUse: 'id' });
    return { sub: p.sub, email: p.email, exp: p.exp, admin: esAdmin(p) };
  } catch {
    return null;
  }
}

// Rol administrador: pertenencia al grupo de Cognito (claim cognito:groups del token).
function esAdmin(claims) {
  const grupos = claims['cognito:groups'] || [];
  return Array.isArray(grupos) && grupos.includes(config.cognito.adminGroup);
}

function cookieDev(sub, email) {
  return `dev:${sign(b64url(JSON.stringify({ sub, email })))}`;
}

module.exports = {
  esAdmin,
  sign, unsign, csrfToken, verificarCsrf, verificarJwt, iniciarLogin, completarLogin, urlLogout,
  usuarioDesdeCookie, cookieDev, cognitoConfigurado: () => Boolean(config.cognito.userPoolId && config.cognito.clientId && config.cognito.domain),
};
