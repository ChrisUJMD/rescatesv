# Plan de respaldo y recuperación ante desastres (DRP) – RescateSV

## Objetivos

| Indicador | Objetivo | Cómo se logra |
|---|---|---|
| **RPO** (datos que se pueden perder) | ≤ 5 minutos | RDS con recuperación a un punto en el tiempo (PITR) y retención de 7 días |
| **RTO** fallo de una instancia o zona | ≤ 5 minutos, automático | Auto Scaling en 2 AZ + health checks del ALB + RDS Multi-AZ con conmutación automática |
| **RTO** pérdida de la región | ≤ 2 horas, manual | Snapshot copiado a us-west-2 + misma plantilla CloudFormation |

## Qué se respalda

| Componente | Mecanismo | Frecuencia / retención |
|---|---|---|
| Base de datos RDS PostgreSQL | Backups automáticos + PITR | Continuo, 7 días |
| Base de datos RDS PostgreSQL | Plan de AWS Backup `rescatesv-plan` | Diario, 35 días; copia a us-west-2 |
| Base de datos RDS PostgreSQL | Snapshot final al eliminar el stack (`DeletionPolicy: Snapshot`) | Al eliminar |
| Código de la aplicación | Repositorio Git en GitHub | Cada commit |
| Infraestructura | CloudFormation `infra/rescatesv.yaml` | Versionada en Git |
| Secretos | AWS Secrets Manager | Administrado por AWS |
| Servidores EC2 | **No se respaldan**: son desechables y se recrean desde Git en cada arranque | — |

## Escenarios y procedimientos

### 1. Falla una instancia EC2
**Automático.** El ALB marca la instancia como no saludable tras 3 chequeos fallidos de `/api/v1/salud` (45 s) y deja de enviarle tráfico. El Auto Scaling Group la reemplaza.
*Prueba:* terminar una instancia desde la consola EC2 y verificar que el sitio sigue respondiendo y que aparece una nueva instancia.

### 2. Cae una zona de disponibilidad
**Automático.** La otra AZ sigue atendiendo. RDS Multi-AZ promueve la réplica en espera (60–120 s) y conserva el mismo endpoint DNS.
*Prueba:* RDS → Acciones → *Reiniciar con conmutación por error*.

### 3. Borrado o corrupción de datos (error humano, ataque)
1. RDS → base de datos → **Restaurar a un momento dado**, eligiendo un minuto antes del incidente. Nombre: `rescatesv-db-restaurada`.
2. Verificar los datos restaurados.
3. Actualizar el stack de CloudFormation, o renombrar las instancias, para que la app apunte a la base restaurada. Luego refrescar las instancias del ASG.

### 4. Pérdida completa de la región us-east-1
1. En **us-west-2**, restaurar la copia más reciente del snapshot desde el almacén de AWS Backup.
2. Desplegar `infra/rescatesv.yaml` en us-west-2. La plantilla ya incluye la lista de prefijos de CloudFront de esa región.
3. Apuntar la app a la base restaurada.
4. Actualizar el origen de CloudFront o los registros de Route 53. Ambos servicios son globales.

## Pruebas periódicas
- Mensual: restaurar el último snapshot en una instancia temporal y verificar los datos.
- Por cada cambio de infraestructura: actualizar el stack y verificar el health check.
