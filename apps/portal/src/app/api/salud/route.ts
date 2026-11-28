/**
 * @module portal/api/salud
 * Endpoint `GET /api/salud`: healthcheck operativo de `apps/portal` sobre base de datos,
 * almacenamiento y pasarela Quentli.
 */

import { infra, verificarSaludSistema } from '@ruiz/operaciones'

export const dynamic = 'force-dynamic'

export async function GET() {
  const i = infra()
  const reporte = await verificarSaludSistema({
    db: i.db,
    almacenamientoTipo: i.env.STORAGE_PROVIDER,
    pasarelaConfigurada: i.quentli !== null,
    servicio: 'portal',
  })
  return Response.json(reporte, {
    status: reporte.ok ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  })
}
