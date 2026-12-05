'use strict';
// Especificación OpenAPI 3.0 de la API pública.
module.exports = (servidor) => ({
  openapi: '3.0.3',
  info: {
    title: 'RescateSV API',
    version: '1.0.0',
    description: 'API de datos abiertos de RescateSV: donaciones de alimentos disponibles e impacto acumulado (ODS 2 Hambre cero).',
    license: { name: 'CC BY 4.0 (datos)' },
  },
  servers: [{ url: servidor }],
  components: {
    securitySchemes: { cognito: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Token emitido por Amazon Cognito (usuario con MFA).' } },
    schemas: {
      Donacion: {
        type: 'object',
        properties: {
          id: { type: 'integer' }, titulo: { type: 'string' }, categoria: { type: 'string' }, descripcion: { type: 'string' },
          kg: { type: 'number' }, raciones: { type: 'integer' }, departamento: { type: 'string' },
          vence: { type: 'string', format: 'date-time' }, estado: { type: 'string', enum: ['disponible', 'reservada', 'entregada', 'cancelada'] },
          donante: { type: 'string' }, creado: { type: 'string', format: 'date-time' },
        },
      },
      NuevaDonacion: {
        type: 'object',
        required: ['titulo', 'categoria', 'kg', 'departamento', 'direccion', 'vence'],
        properties: {
          titulo: { type: 'string' }, categoria: { type: 'string' }, descripcion: { type: 'string' }, kg: { type: 'number' },
          departamento: { type: 'string' }, direccion: { type: 'string' }, vence: { type: 'string', format: 'date-time' },
        },
      },
      Estadisticas: {
        type: 'object',
        properties: {
          kg_rescatados: { type: 'number' }, raciones_equivalentes: { type: 'integer' }, co2e_evitado_kg: { type: 'number' },
          donaciones_entregadas: { type: 'integer' }, donaciones_disponibles: { type: 'integer' }, kg_disponibles: { type: 'number' },
          organizaciones_donantes: { type: 'integer' }, organizaciones_receptoras: { type: 'integer' },
        },
      },
      Error: { type: 'object', properties: { error: { type: 'string' } } },
    },
  },
  paths: {
    '/api/v1/estadisticas': { get: { summary: 'Impacto acumulado', responses: { 200: { description: 'OK', content: { 'application/json': { schema: { $ref: '#/components/schemas/Estadisticas' } } } } } } },
    '/api/v1/donaciones': {
      get: {
        summary: 'Listar donaciones disponibles',
        parameters: [
          { name: 'departamento', in: 'query', schema: { type: 'string' } },
          { name: 'categoria', in: 'query', schema: { type: 'string' } },
          { name: 'limite', in: 'query', schema: { type: 'integer', maximum: 500 } },
        ],
        responses: { 200: { description: 'OK' } },
      },
      post: {
        summary: 'Publicar una donación (sistemas de inventario de donantes)',
        security: [{ cognito: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/NuevaDonacion' } } } },
        responses: { 201: { description: 'Creada' }, 400: { description: 'Datos inválidos' }, 401: { description: 'Sin token' }, 403: { description: 'No es donante' } },
      },
    },
    '/api/v1/donaciones/{id}': {
      get: { summary: 'Detalle de una donación', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'OK' }, 404: { description: 'No existe' } } },
    },
    '/api/v1/salud': { get: { summary: 'Health check (balanceador de carga)', responses: { 200: { description: 'Sano' }, 503: { description: 'Base de datos no disponible' } } } },
  },
});
