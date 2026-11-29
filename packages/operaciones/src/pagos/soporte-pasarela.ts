/**
 * @module @ruiz/operaciones/pagos/soporte-pasarela
 * Utilidades internas no bloqueantes compartidas por caja, pasarela, ventas y posventa:
 * cancelación best-effort de facturas abiertas en Quentli (`inv_*`) y envío de recibo por correo.
 */

import type { Db } from '@ruiz/db'
import { formatearMxn } from '@ruiz/dominio'
import type { ClienteQuentli } from '@ruiz/quentli'
import {
  CONFIG_CORREOS_DEFAULT,
  CONFIG_IDENTIDAD_DEFAULT,
  obtenerConfiguracionCompletaDb,
  renderizarPlantillaTexto,
} from '../configuracion/sistema'
import type { ServicioCorreo } from '../infra/correo'
import { logger } from '../infra/logger'

/**
 * Cancela en Quentli todas las facturas (`inv_*`) cuyos cobros locales fueron cancelados.
 * Se ejecuta siempre post-commit y jamás revierte la operación principal si Quentli falla.
 */
export async function cancelarFacturasQuentli(
  quentli: ClienteQuentli | null | undefined,
  objetosIds: (string | null | undefined)[],
): Promise<void> {
  if (!quentli) return
  const facturasIds = [...new Set(objetosIds.filter((id): id is string => typeof id === 'string' && id.startsWith('inv_')))]
  if (facturasIds.length === 0) return

  const resultados = await Promise.allSettled(facturasIds.map((facturaId) => quentli.cancelarFactura(facturaId)))
  resultados.forEach((res, idx) => {
    if (res.status === 'rejected') {
      logger.warn(
        { facturaId: facturasIds[idx], error: res.reason instanceof Error ? res.reason.message : 'error pasarela' },
        'No se pudo cancelar factura abierta en Quentli tras actualización local',
      )
    }
  })
}

export interface DatosCorreoConfirmacionPago {
  pagoId: number
  clienteEmail: string | null
  clienteNombre: string
  desarrolloNombre: string
  loteClave: string
  montoCentavos: number
  formaPagoEtiqueta: string
  fechaPago: string
}

/**
 * Envía el correo de confirmación de recibo de pago de forma no bloqueante (caja o pasarela).
 */
export async function enviarCorreoConfirmacionPago(
  correo: ServicioCorreo | null | undefined,
  datos: DatosCorreoConfirmacionPago | null | undefined,
  db?: Db,
): Promise<void> {
  if (!correo || !datos || !datos.clienteEmail) return
  try {
    const cfg = db ? await obtenerConfiguracionCompletaDb(db).catch(() => null) : null
    const correosCfg = cfg?.correos ?? CONFIG_CORREOS_DEFAULT
    const empresaNombre = cfg?.identidad.nombreComercial ?? CONFIG_IDENTIDAD_DEFAULT.nombreComercial
    const vars: Record<string, string> = {
      cliente_nombre: datos.clienteNombre,
      pago_folio: String(datos.pagoId),
      desarrollo_nombre: datos.desarrolloNombre,
      lote_clave: datos.loteClave,
      monto_mxn: formatearMxn(datos.montoCentavos),
      forma_pago: datos.formaPagoEtiqueta,
      fecha_pago: datos.fechaPago,
      empresa_nombre: empresaNombre,
    }
    await correo.enviar({
      para: datos.clienteEmail,
      asunto: renderizarPlantillaTexto(correosCfg.asuntoConfirmacionPago, vars),
      texto: renderizarPlantillaTexto(correosCfg.cuerpoConfirmacionPago, vars),
    })
  } catch (e) {
    logger.warn(
      { pagoId: datos.pagoId, error: e instanceof Error ? e.message : 'error correo' },
      'No se pudo enviar confirmación de pago por correo al cliente',
    )
  }
}
