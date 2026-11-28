'use client'
import { formatearMxn } from '@ruiz/dominio'
import { Boton } from '@ruiz/ui'
import Link from 'next/link'
import { useState } from 'react'
import { iniciarPagoMultiplesCuotasAccion } from '@/acciones/portal'
import { BotonPagoOnline } from '@/componentes/boton-pago-online'

export interface CuotaPendienteProyeccion {
  cuotaId: number
  etiqueta: string
  fechaVencimiento: string
  pendienteTotalCentavos: number
}

export function CalculadoraAdelantoCuotas({
  ventaId,
  loteId,
  desarrolloNombre,
  loteClave,
  saldoTotalRestanteCentavos,
  cuotasPendientes,
}: {
  ventaId: number
  loteId?: number
  desarrolloNombre: string
  loteClave: string
  saldoTotalRestanteCentavos: number
  cuotasPendientes: CuotaPendienteProyeccion[]
}) {
  const [cantidad, setCantidad] = useState(Math.min(3, cuotasPendientes.length))

  if (cuotasPendientes.length <= 1) return null

  const seleccionadas = cuotasPendientes.slice(0, Math.max(1, Math.min(cantidad, cuotasPendientes.length)))
  const totalAdelantoCentavos = seleccionadas.reduce((acc, c) => acc + c.pendienteTotalCentavos, 0)
  const saldoProyectadoCentavos = Math.max(0, saldoTotalRestanteCentavos - totalAdelantoCentavos)
  const ultima = seleccionadas[seleccionadas.length - 1]
  const opciones = [1, 2, 3, 6, 12, cuotasPendientes.length]
    .filter((n, idx, arr) => n <= cuotasPendientes.length && arr.indexOf(n) === idx)

  const asunto = `Ficha de adelanto (${seleccionadas.length} cuotas) · Venta #${ventaId} · Lote ${loteClave}`
  const mensaje = `Solicito ficha de pago referenciada / autorización de adelanto para cubrir ${seleccionadas.length} cuotas consecutivas de ${desarrolloNombre} (Lote ${loteClave}, Venta #${ventaId}) por ${formatearMxn(totalAdelantoCentavos)}.`
  const hrefSoporte = `/soporte?asunto=${encodeURIComponent(asunto)}&plan=${encodeURIComponent(mensaje)}${loteId ? `&loteId=${loteId}` : ''}`

  return (
    <div className="grid gap-3 border border-borde bg-fondo/65 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold tracking-widest text-botanico uppercase">Adelanto o liquidación de cuotas en línea</p>
          <p className="text-xs text-tenue">
            Selecciona cuántas cuotas consecutivas deseas cubrir ahora o solicita ficha bancaria referenciada.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cantidad de cuotas a adelantar">
          {opciones.map((n) => (
            <Boton
              key={n}
              type="button"
              tamano="chico"
              aria-pressed={cantidad === n}
              variante={cantidad === n ? 'primario' : 'secundario'}
              onClick={() => setCantidad(n)}
            >
              {n === cuotasPendientes.length ? `Liquidar (${n})` : `${n} ${n === 1 ? 'cuota' : 'cuotas'}`}
            </Boton>
          ))}
        </div>
      </div>

      <dl className="grid gap-3 border-t border-borde pt-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-tenue">Total a cubrir ({seleccionadas.length} {seleccionadas.length === 1 ? 'cuota' : 'cuotas'})</dt>
          <dd className="cifra font-semibold text-texto">{formatearMxn(totalAdelantoCentavos)}</dd>
        </div>
        <div>
          <dt className="text-xs text-tenue">Saldo restante proyectado</dt>
          <dd className="cifra font-semibold text-exito">{formatearMxn(saldoProyectadoCentavos)}</dd>
        </div>
        <div>
          <dt className="text-xs text-tenue">Cubre hasta vencimiento</dt>
          <dd className="font-medium text-texto">{ultima ? `${ultima.etiqueta} (${ultima.fechaVencimiento})` : '—'}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde pt-3 text-xs">
        <Link href={hrefSoporte} className="font-semibold text-editorial underline-offset-4 hover:underline">
          Solicitar ficha de transferencia SPEI →
        </Link>
        <BotonPagoOnline
          etiqueta={`Pagar ${seleccionadas.length} ${seleccionadas.length === 1 ? 'cuota' : 'cuotas'} en línea (${formatearMxn(totalAdelantoCentavos)})`}
          campos={{ ventaId, cantidadCuotas: seleccionadas.length }}
          accion={iniciarPagoMultiplesCuotasAccion}
        />
      </div>
    </div>
  )
}
