/**
 * @module admin/api/reportes/pagos
 * Endpoint `GET /api/reportes/pagos`: exporta en CSV UTF-8 seguro (`pagos` o `cartera`)
 * filtrado por rango de fechas y desarrollo según permisos de reportes.
 */

import { exportarCuotasPendientesCsv, exportarReportePagosCsv } from '@ruiz/operaciones'
import { contextoDe, verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(peticion: Request) {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta

  try {
    const ctx = await contextoDe(acceso.sesion.actor)
    const sp = new URL(peticion.url).searchParams
    const tipo = sp.get('tipo') === 'cartera' ? 'cartera' : 'pagos'
    const filtro = {
      desde: sp.get('desde') || undefined,
      hasta: sp.get('hasta') || undefined,
      desarrolloId: sp.get('desarrolloId') || undefined,
    }
    const { csv } = tipo === 'cartera' ? await exportarCuotasPendientesCsv(ctx, filtro) : await exportarReportePagosCsv(ctx, filtro)
    const nombreArchivo = tipo === 'cartera' ? 'reporte-cartera-pendiente.csv' : 'reporte-pagos.csv'
    return respuestaDescarga(new TextEncoder().encode(csv), nombreArchivo, 'text/csv; charset=utf-8')
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
