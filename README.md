# RescateSV 🥖➡️🍽️

**Plataforma web de rescate de alimentos excedentes para El Salvador.**
Proyecto de cátedra alineado al **ODS 2: Hambre cero** (meta 2.1). También aporta a la meta 12.3 del ODS 12 (reducir a la mitad el desperdicio de alimentos).

🌐 Producción: **https://www.chambalink.online**
📘 API: https://www.chambalink.online/api · OpenAPI: `/api/v1/openapi.json`

## El problema

Supermercados, panaderías y restaurantes desechan cada día alimentos que siguen siendo aptos para el consumo. Mientras tanto, comedores, albergues y ONG atienden a personas en inseguridad alimentaria con recursos limitados. Falta un canal **rápido, confiable y medible** que conecte a ambos antes de que la comida venza.

## La solución

| Rol | Qué hace |
|---|---|
| **Donante** (supermercado, panadería, restaurante) | Publica el excedente: categoría, kg y fecha límite de retiro. |
| **Receptor** (comedor, albergue, ONG) | Ve las donaciones de su departamento y las reserva. La reserva es atómica. |
| **Público / instituciones** | Consulta el impacto (kg, raciones, CO₂e evitado) en la web o por API abierta. |

## Arquitectura en AWS

```
Usuario ─HTTPS─► Cloudflare (DNS + CDN + caché en el borde)
                                   │  HTTPS + encabezado secreto X-Origin-Verify
                                   ▼
                    AWS WAF ─► Application Load Balancer (HTTPS, 2 AZ)
                         │                     │
                  EC2 (AZ a)  ◄─Auto Scaling─►  EC2 (AZ b)
                         │                     │
                         └──► RDS PostgreSQL Multi-AZ (subredes privadas)
Autenticación: Amazon Cognito (OAuth2 + PKCE, MFA TOTP obligatorio)
Respaldos: RDS automático (PITR 7 días) + AWS Backup + copia a us-west-2
```

Toda la infraestructura está definida como código en [`infra/rescatesv.yaml`](infra/rescatesv.yaml) (AWS CloudFormation).

> **Nota sobre la CDN:** el entorno AWS Academy Learner Lab no permite crear distribuciones de CloudFront
> (`cloudfront:CreateDistribution` = implicitDeny). Por eso la CDN es Cloudflare (plan gratuito), delante del ALB.

## Estructura

```
src/        servidor Node.js (sin framework): rutas, vistas, auth Cognito, capa de datos
public/     CSS, JS e imágenes (servidos con caché inmutable de 1 año vía /static/<versión>/)
test/       pruebas de integración (node --test)
infra/      plantilla CloudFormation de toda la infraestructura
docs/       plan de respaldo y recuperación ante desastres
```

## Ejecutar en local

```bash
npm install
npm run dev        # http://localhost:3000 (almacén en memoria + login de desarrollo)
npm test
```

## Seguridad aplicada

- HTTPS de extremo a extremo (certificado de borde de Cloudflare + ACM en el ALB, modo Full strict), HSTS.
- AWS WAF: límite de tasa por IP, reputación de IP, reglas OWASP comunes, entradas maliciosas, inyección SQL.
- MFA obligatorio (TOTP) en Amazon Cognito; la app verifica la firma RS256 del token con las JWKS.
- El ALB solo acepta tráfico de la red de Cloudflare (rangos IP en el grupo de seguridad + encabezado secreto); EC2 solo acepta tráfico del ALB; RDS solo de EC2 y sin acceso a Internet.
- Credenciales en AWS Secrets Manager. Tokens CSRF, cookies `HttpOnly; Secure; SameSite`, Content-Security-Policy estricta.
- Discos EBS y base de datos cifrados en reposo.

## Licencia

Código bajo licencia MIT. Datos de la API bajo CC BY 4.0.
