/**
 * @module admin/api/arco/[clienteId]
 * Endpoint `GET /api/arco/[clienteId]` para descargar en JSON el paquete completo de
 * portabilidad ARCO de un cliente bajo verificación de sesión staff y permiso RBAC.
 */

import { exportarPaqueteArco } from '@ruiz/operaciones'
import { contextoDe, verificarAccesoApiStaff } from '@/servidor/auth'
import { respuestaDescarga, respuestaErrorApi } from '@/servidor/respuestas'

export const dynamic = 'force-dynamic'

export async function GET(_peticion: Request, context: { params: Promise<{ clienteId: string }> }) {
  const acceso = await verificarAccesoApiStaff()
  if (!acceso.ok) return acceso.respuesta

  try {
    const { clienteId } = await context.params
    const ctx = await contextoDe(acceso.sesion.actor)
    const paquete = await exportarPaqueteArco(ctx, clienteId)
    const bytes = new TextEncoder().encode(JSON.stringify(paquete, null, 2))
    return respuestaDescarga(bytes, `arco-cliente-${clienteId}.json`, 'application/json; charset=utf-8')
  } catch (e) {
    return respuestaErrorApi(e)
  }
}
