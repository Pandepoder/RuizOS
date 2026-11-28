'use client'
import { formatearMxn } from '@ruiz/dominio'
import { Campo, Entrada } from '@ruiz/ui'
import { type EstadoConvenio, crearConvenioAccion } from '@/acciones/pagos'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { formatearFecha } from '../etiquetas'

export function FormularioConvenio({ ventaId, fechaDefault }: { ventaId: number; fechaDefault: string }) {
  return (
    <FormularioAccion<EstadoConvenio>
      accion={crearConvenioAccion}
      textoBoton="Calcular o crear convenio"
      textoEnviando="Calculando…"
      className="grid gap-4 sm:grid-cols-3"
      extra={(estado) =>
        estado.vistaPrevia ? (
          <dl className="grid gap-3 rounded-control border border-borde p-4 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-tenue">Cuotas vencidas incluidas</dt>
              <dd className="font-semibold">{estado.vistaPrevia.cuotasCount}</dd>
            </div>
            <div>
              <dt className="text-xs text-tenue">Deuda capital + cargos</dt>
              <dd className="font-semibold tabular-nums">{formatearMxn(estado.vistaPrevia.plan.deudaCuotasCentavos)}</dd>
            </div>
            <div>
              <dt className="text-xs text-tenue">Recargo original / acordado</dt>
              <dd className="font-semibold tabular-nums">
                {formatearMxn(estado.vistaPrevia.plan.recargoOriginalCentavos)} → {formatearMxn(estado.vistaPrevia.plan.recargoAcordadoCentavos)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-tenue">Mensualidad del convenio</dt>
              <dd className="font-semibold tabular-nums">
                {formatearMxn(estado.vistaPrevia.plan.montoMensualCentavos)} · fin {formatearFecha(estado.vistaPrevia.plan.fechaFinEstimada)}
              </dd>
            </div>
          </dl>
        ) : null
      }
    >
      <input type="hidden" name="ventaId" value={ventaId} />
      <Campo etiqueta="Fecha de inicio" htmlFor="conv_fechaInicio">
        <Entrada id="conv_fechaInicio" name="fechaInicio" type="date" defaultValue={fechaDefault} required />
      </Campo>
      <Campo etiqueta="Plazo del convenio (meses)" htmlFor="conv_meses">
        <Entrada id="conv_meses" name="meses" type="number" min={1} max={60} defaultValue={3} required />
      </Campo>
      <Campo etiqueta="Recargo acordado (pesos)" htmlFor="conv_recargo">
        <Entrada id="conv_recargo" name="recargoAcordado" inputMode="decimal" defaultValue="0.00" required />
      </Campo>
      <div className="sm:col-span-3">
        <Campo etiqueta="Motivo / acuerdo" htmlFor="conv_motivo">
          <Entrada id="conv_motivo" name="motivo" minLength={5} maxLength={300} required />
        </Campo>
      </div>
      <label className="col-span-full flex items-center gap-2 text-sm">
        <input type="checkbox" name="confirmar" value="si" className="size-4 accent-marca" />
        Confirmar y crear el convenio (sin marcar, solo muestra vista previa; máximo 3 en 12 meses).
      </label>
    </FormularioAccion>
  )
}
