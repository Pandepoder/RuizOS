'use client'

/**
 * @module admin/app/(panel)/integridad/verificador-integridad
 * Controles interactivos de la consola de integridad: verificación criptográfica HMAC-SHA256
 * de recibos/cotizaciones contra PostgreSQL y ejecución bajo demanda de las 6 auditorías.
 */

import { Alerta, Boton, Campo, Entrada, Seleccion, Tarjeta } from '@ruiz/ui'
import { useActionState, useState } from 'react'
import {
  type EstadoAuditoriaIntegridad,
  type EstadoVerificacionComprobante,
  ejecutarAuditoriaIntegridadAccion,
  verificarComprobanteAccion,
} from '@/acciones/integridad'

const accionVerificarEstado = (_prev: EstadoVerificacionComprobante, form: FormData) => verificarComprobanteAccion(form)
const accionAuditoriaEstado = (_prev: EstadoAuditoriaIntegridad, form: FormData) => ejecutarAuditoriaIntegridadAccion(form)

export function VerificadorIntegridad() {
  const [estadoVerif, accionVerif, pendienteVerif] = useActionState<EstadoVerificacionComprobante, FormData>(accionVerificarEstado, {})
  const [estadoAudit, accionAudit, pendienteAudit] = useActionState<EstadoAuditoriaIntegridad, FormData>(accionAuditoriaEstado, {})
  const [tipoDoc, setTipoDoc] = useState<'recibo' | 'cotizacion' | 'estado_cuenta'>('recibo')
  const [folioId, setFolioId] = useState('')
  const [sello, setSello] = useState('')
  const [fechaCalculo, setFechaCalculo] = useState('')

  return (
    <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <Tarjeta>
        <h2 className="text-lg font-semibold">Verificar autenticidad de comprobante (HMAC-SHA256)</h2>
        <p className="mt-1 text-xs text-tenue">
          Ingresa el tipo de documento, su número de folio y el sello de 16 caracteres impreso en el pie del PDF para validar que los montos y fechas no fueron alterados fuera del sistema.
        </p>

        <form action={accionVerif} className="mt-4 grid gap-3 sm:grid-cols-[170px_120px_1fr_auto] sm:items-end">
          <Campo etiqueta="Documento" htmlFor="v_tipo">
            <Seleccion
              id="v_tipo"
              name="tipo"
              value={tipoDoc}
              onChange={(e) => setTipoDoc(e.target.value as 'recibo' | 'cotizacion' | 'estado_cuenta')}
            >
              <option value="recibo">Recibo de pago</option>
              <option value="cotizacion">Cotización</option>
              <option value="estado_cuenta">Estado de cuenta</option>
            </Seleccion>
          </Campo>
          <Campo etiqueta="Folio #" htmlFor="v_folio">
            <Entrada id="v_folio" name="folioId" type="number" min={1} required placeholder="Ej. 14" value={folioId} onChange={(e) => setFolioId(e.target.value)} />
          </Campo>
          <Campo etiqueta="Sello digital" htmlFor="v_sello">
            <Entrada
              id="v_sello"
              name="sello"
              required
              maxLength={40}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              className="font-mono uppercase"
              value={sello}
              onChange={(e) => setSello(e.target.value)}
            />
          </Campo>
          <Boton type="submit" cargando={pendienteVerif}>
            Verificar
          </Boton>
          {tipoDoc === 'estado_cuenta' ? (
            <div className="sm:col-span-4">
              <Campo etiqueta="Fecha de corte del PDF (YYYY-MM-DD, opcional)" htmlFor="v_fecha_calculo">
                <Entrada
                  id="v_fecha_calculo"
                  name="fechaCalculo"
                  type="date"
                  value={fechaCalculo}
                  onChange={(e) => setFechaCalculo(e.target.value)}
                />
              </Campo>
            </div>
          ) : null}
        </form>

        {estadoVerif.mensaje ? (
          <Alerta tono={estadoVerif.ok ? 'exito' : 'error'} className="mt-4">
            {estadoVerif.mensaje}
          </Alerta>
        ) : null}
      </Tarjeta>

      <Tarjeta>
        <h2 className="text-lg font-semibold">Auditoría manual bajo demanda</h2>
        <p className="mt-1 text-xs text-tenue">
          Ejecuta las 6 comprobaciones en vivo sobre base de datos, cifrado PII y almacenamiento, registrando el resultado en la bitácora inmutable `audit_log`.
        </p>

        <form action={accionAudit} className="mt-4">
          <Boton type="submit" cargando={pendienteAudit} variante="secundario">
            {pendienteAudit ? 'Auditando sistema…' : 'Ejecutar auditoría y registrar en bitácora'}
          </Boton>
        </form>

        {estadoAudit.mensaje ? (
          <Alerta tono={estadoAudit.ok ? 'exito' : 'error'} className="mt-4">
            {estadoAudit.mensaje}
          </Alerta>
        ) : null}
      </Tarjeta>
    </div>
  )
}
