'use client'
import { formatearMxn } from '@ruiz/dominio'
import { Alerta, Campo, Entrada } from '@ruiz/ui'
import { type EstadoFormalizar, formalizarVentaAccion } from '@/acciones/ventas'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { formatearFecha } from '../etiquetas'

export function FormularioFormalizar({
  ventaId,
  engancheMinimo,
  puedeDescontar,
  enganchePropuesto,
  plazoPropuesto,
  descuentoCotizado,
  descuentoMotivoCotizado,
}: {
  ventaId: number
  engancheMinimo: string
  puedeDescontar: boolean
  enganchePropuesto?: string
  plazoPropuesto?: number
  /** F-20 (D3): descuento ya autorizado en la cotización de origen, en pesos. */
  descuentoCotizado?: string
  descuentoMotivoCotizado?: string
}) {
  return (
    <FormularioAccion<EstadoFormalizar>
      accion={formalizarVentaAccion}
      textoBoton="Calcular o formalizar"
      textoEnviando="Calculando…"
      className="grid gap-4 sm:grid-cols-3"
      extra={(estado) => (estado.vistaPrevia ? <VistaPrevia v={estado.vistaPrevia} /> : null)}
    >
      <input type="hidden" name="ventaId" value={ventaId} />
      {enganchePropuesto || plazoPropuesto ? (
        <Alerta tono="aviso" className="col-span-full">
          Términos precargados desde la cotización del vendedor ({enganchePropuesto ? `enganche $${enganchePropuesto}` : ''}
          {enganchePropuesto && plazoPropuesto ? ' · ' : ''}
          {plazoPropuesto ? `${plazoPropuesto} meses` : ''}). Puedes revisarlos antes de formalizar.
        </Alerta>
      ) : null}
      {descuentoCotizado ? (
        <Alerta tono="aviso" className="col-span-full">
          La cotización congeló un descuento de ${descuentoCotizado} (ya autorizado) y se respeta al formalizar.
          {puedeDescontar ? ' Si lo cambias o lo quitas, queda registrado a tu nombre.' : ' Solo un administrador puede cambiarlo.'}
        </Alerta>
      ) : null}
      <Campo etiqueta="Enganche total (pesos)" htmlFor="enganche" ayuda={`Mínimo del desarrollo: ${engancheMinimo}. El apartado cuenta como parte del enganche.`}>
        <Entrada id="enganche" name="enganche" required inputMode="decimal" defaultValue={enganchePropuesto} />
      </Campo>
      <Campo etiqueta="Plazo (meses)" htmlFor="plazoMeses">
        <Entrada id="plazoMeses" name="plazoMeses" type="number" min={1} max={360} required defaultValue={plazoPropuesto} />
      </Campo>
      <Campo etiqueta="Primera mensualidad" htmlFor="fechaPrimeraCuota" ayuda="Si es día 29, 30 o 31, los meses cortos vencen su último día.">
        <Entrada id="fechaPrimeraCuota" name="fechaPrimeraCuota" type="date" required />
      </Campo>
      <Campo etiqueta="Fecha del contrato" htmlFor="fechaContrato" ayuda="Vacía = hoy.">
        <Entrada id="fechaContrato" name="fechaContrato" type="date" />
      </Campo>
      {puedeDescontar ? (
        <>
          <Campo etiqueta="Descuento (pesos)" htmlFor="descuento" ayuda="Opcional. Queda registrado a tu nombre.">
            <Entrada id="descuento" name="descuento" inputMode="decimal" defaultValue={descuentoCotizado} />
          </Campo>
          <Campo etiqueta="Motivo del descuento" htmlFor="descuentoMotivo">
            <Entrada id="descuentoMotivo" name="descuentoMotivo" maxLength={200} defaultValue={descuentoMotivoCotizado} />
          </Campo>
        </>
      ) : null}
      <label className="col-span-full flex items-center gap-2 text-sm">
        <input type="checkbox" name="confirmar" value="si" className="size-4 accent-marca" />
        Formalizar la venta con estos términos (sin marcar, solo se calcula el plan). Una venta se formaliza una sola vez.
      </label>
    </FormularioAccion>
  )
}

function VistaPrevia({ v }: { v: NonNullable<EstadoFormalizar['vistaPrevia']> }) {
  const { plan } = v
  const primera = plan.mensualidades[0]!
  const ultima = plan.mensualidades.at(-1)!
  return (
    <dl className="grid gap-3 rounded-control border border-borde p-4 text-sm sm:grid-cols-3" data-testid="vista-previa-plan">
      <div>
        <dt className="text-xs text-tenue">Precio de venta</dt>
        <dd className="font-semibold tabular-nums">{formatearMxn(plan.precio)}</dd>
      </div>
      <div>
        <dt className="text-xs text-tenue">Enganche por pagar</dt>
        <dd className="font-semibold tabular-nums">
          {formatearMxn(plan.engancheRestante)} <span className="font-normal text-tenue">antes del {formatearFecha(v.engancheVenceFecha)}</span>
        </dd>
      </div>
      <div>
        <dt className="text-xs text-tenue">Saldo a mensualidades</dt>
        <dd className="font-semibold tabular-nums">{formatearMxn(plan.saldoFinanciado)}</dd>
      </div>
      <div className="sm:col-span-3">
        <dt className="text-xs text-tenue">Mensualidades</dt>
        <dd>
          {plan.mensualidades.length} pagos: {plan.mensualidades.length > 1 ? `${plan.mensualidades.length - 1} de ${formatearMxn(primera.montoCentavos)} y el último de ${formatearMxn(ultima.montoCentavos)}` : formatearMxn(primera.montoCentavos)}, del{' '}
          {formatearFecha(primera.fechaVencimiento)} al {formatearFecha(ultima.fechaVencimiento)}.
        </dd>
      </div>
    </dl>
  )
}
