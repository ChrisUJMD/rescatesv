'use strict';
// Configuración leída de variables de entorno (inyectadas por el user-data de EC2).

const env = process.env;

module.exports = {
  port: parseInt(env.PORT || '3000', 10),
  version: env.APP_VERSION || require('../package.json').version,
  // URL pública de la app (https://www.midominio.com). Se usa para callbacks OAuth.
  publicUrl: (env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, ''),
  isProduction: env.NODE_ENV === 'production',
  // Secreto para firmar cookies y tokens CSRF. Compartido por todas las instancias.
  sessionSecret: env.SESSION_SECRET || 'solo-para-desarrollo-cambiar',
  // Encabezado secreto que la CDN (Cloudflare) agrega; el ALB y la app rechazan tráfico que no venga de la CDN.
  originVerify: env.ORIGIN_VERIFY || '',
  devAuth: env.DEV_AUTH === '1',
  db: env.DB_HOST
    ? {
        host: env.DB_HOST,
        port: parseInt(env.DB_PORT || '5432', 10),
        database: env.DB_NAME || 'rescatesv',
        user: env.DB_USER,
        password: env.DB_PASSWORD,
        ssl: env.DB_SSL === '0' ? false : { rejectUnauthorized: false },
      }
    : null,
  cognito: {
    region: env.COGNITO_REGION || env.AWS_REGION || 'us-east-1',
    userPoolId: env.COGNITO_USER_POOL_ID || '',
    clientId: env.COGNITO_CLIENT_ID || '',
    // Dominio de la interfaz de inicio de sesión de Cognito, p. ej. https://rescatesv-123.auth.us-east-1.amazoncognito.com
    domain: (env.COGNITO_DOMAIN || '').replace(/\/$/, ''),
    // Grupo de Cognito cuyos miembros administran la plataforma.
    adminGroup: env.COGNITO_ADMIN_GROUP || 'administradores',
  },
  // Solo en desarrollo (DEV_AUTH=1): correos que entran como administradores.
  devAdmins: (env.DEV_ADMINS || 'admin@rescatesv.org').split(',').map((s) => s.trim().toLowerCase()),
};
