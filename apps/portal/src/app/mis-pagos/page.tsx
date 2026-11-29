import type { Metadata } from 'next'
import { formatearMxn } from '@ruiz/dominio'
import { ETIQUETA_FORMA_PAGO, listarMisPagosPortal } from '@ruiz/operaciones'
import { Alerta, BarraProgreso, Insignia, SelloSeguridad, Tarjeta } from '@ruiz/ui'
import { iniciarPagoCuotaAccion, verificarCobroPortalAccion } from '@/acciones/portal'
import { BotonPagoOnline } from '@/componentes/boton-pago-online'
import { CalculadoraAdelantoCuotas } from '@/componentes/calculadora-adelanto-cuotas'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirCliente } from '@/servidor/auth'
import { autoConciliarCobrosPendientesPortal, verificarCobroDesdeQuery } from '@/servidor/verificacion-cobro'

export const metadata: Metadata = {
  title: 'Mis pagos',
  robots: { index: false, follow: false },
}

const fechaLarga = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' })
const formatearFecha = (f: string) => fechaLarga.format(new Date(`${f}T00:00:00Z`))

const ETIQUETA_TIPO = { apartado: 'Apartado', enganche: 'Enganche', mensualidad: 'Mensualidad', convenio: 'Convenio' } as const
const ETIQUETA_ESTADO_CUOTA = { pagada: 'Pagada', parcial: 'Parcial', vencida: 'Vencida', por_vencer: 'Por vencer', pendiente: 'Pendiente' } as const
const ETIQUETA_CONCEPTO_APP = {
  apartado: 'Apartado',
  enganche: 'Enganche',
  capital: 'Capital',
  recargo: 'Recargo',
  cargo_extra: 'Cargo extra',
  servicios: 'Servicios',
} as const

export default async function PaginaMisPagos({ searchParams }: { searchParams: Promise<{ cobro?: string }> }) {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const { cobro } = await searchParams
  const aviso = (await verificarCobroDesdeQuery(ctx, cobro)) ?? (await autoConciliarCobrosPendientesPortal(ctx))

  const { fechaMexico, cuentas } = await listarMisPagosPortal(ctx)
  const cuentasFormalizadas = cuentas.filter((c) => c.venta.formalizadaAt !== null && c.venta.estado !== 'cancelada')
  const totalCuotasFormalizadas = cuentasFormalizadas.reduce((acc, c) => acc + c.saldos.length, 0)
  const cuotasPagadasFormalizadas = cuentasFormalizadas.reduce((acc, c) => acc + c.saldos.filter((s) => s.estado === 'pagada').length, 0)
  const saldoGlobalOperacion = cuentas.reduce(
    (acc, c) => acc + (c.venta.estado === 'cancelada' ? 0 : c.resumen.saldoTotalOperacionCentavos),
    0,
  )

  return (
    <main className="mx-auto grid max-w-5xl gap-6 px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-oscuro-suave bg-oscuro p-6 text-sobre-marca">
        <div>
          <p className="text-xs font-bold tracking-widest text-acento uppercase">Control financiero al centavo</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight uppercase">Mis pagos y calendario de cuotas</h1>
          <p className="mt-1 text-sm text-sobre-marca/80">Saldos actualizados al {formatearFecha(fechaMexico)} (hora de México).</p>
        </div>
        <SelloSeguridad texto="Estados de cuenta al centavo" className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca" />
      </div>

      {aviso ? <Alerta tono={aviso.tono}>{aviso.mensaje}</Alerta> : null}

      {cuentas.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
            <p className="text-xs font-medium text-tenue uppercase">Cuentas patrimoniales</p>
            <p className="cifra mt-1.5 text-2xl font-bold text-texto">{cuentas.length}</p>
          </Tarjeta>
          <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
            <p className="text-xs font-medium text-tenue uppercase">Cuotas cubiertas</p>
            {totalCuotasFormalizadas > 0 ? (
              <p className="cifra mt-1.5 text-2xl font-bold text-exito">
                {cuotasPagadasFormalizadas} de {totalCuotasFormalizadas}
              </p>
            ) : (
              <p className="mt-1.5 text-sm font-semibold text-tenue">Plan por formalizar</p>
            )}
          </Tarjeta>
          <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
            <p className="text-xs font-medium text-tenue uppercase">Saldo global por liquidar</p>
            <p className="cifra mt-1.5 text-2xl font-bold text-marca-fuerte">{formatearMxn(saldoGlobalOperacion)}</p>
          </Tarjeta>
        </div>
      ) : null}

      {cuentas.length === 0 ? (
        <Tarjeta className="text-sm text-tenue">No tienes ventas registradas todavía.</Tarjeta>
      ) : (
        cuentas.map((cuenta) => {
          const cerrada = cuenta.venta.estado === 'cancelada' || cuenta.venta.estado === 'liquidada'
          const formalizada = cuenta.venta.formalizadaAt !== null
          const primeraPendienteId = cuenta.saldos.find((s) => s.pendienteTotalCentavos > 0)?.cuotaId
          const totalCuotas = cuenta.saldos.length
          const cuotasPagadas = cuenta.saldos.filter((s) => s.estado === 'pagada').length
          const pctCuotas = totalCuotas > 0 ? (cuotasPagadas * 100) / totalCuotas : 0
          const saldoVisibleCentavos = cuenta.venta.estado === 'cancelada' ? 0 : cuenta.resumen.saldoTotalOperacionCentavos
          const cuotaPorId = new Map(cuenta.saldos.map((s) => [s.cuotaId, s]))

          return (
            <div key={cuenta.venta.id} className="grid gap-4">
              <Tarjeta className="overflow-x-auto p-0">
                <div className="grid gap-3 border-b border-borde px-4 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-semibold">
                      {cuenta.desarrollo.nombre} · Lote {cuenta.lote.clave} (Venta #{cuenta.venta.id})
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <span className="cifra font-semibold">Saldo restante: {formatearMxn(saldoVisibleCentavos)}</span>
                      <a
                        href={`/api/estado-cuenta/${cuenta.venta.id}/pdf`}
                        className="font-semibold text-editorial underline-offset-4 hover:text-marca-fuerte hover:underline"
                      >
                        Descargar estado de cuenta PDF
                      </a>
                    </div>
                  </div>
                  {formalizada && totalCuotas > 0 ? (
                    <BarraProgreso
                      porcentaje={pctCuotas}
                      etiqueta="Cuotas cubiertas"
                      detalle={`${cuotasPagadas} de ${totalCuotas}`}
                    />
                  ) : !cerrada ? (
                    <p className="text-xs text-tenue">
                      Plan de mensualidades pendiente de formalización
                      {cuenta.resumen.saldoPendientePorFormalizarCentavos > 0
                        ? ` · Saldo por formalizar: ${formatearMxn(cuenta.resumen.saldoPendientePorFormalizarCentavos)}`
                        : ''}
                    </p>
                  ) : null}
                  {!cerrada && cuenta.cobrosPendientes.length > 0 ? (
                    <div className="grid gap-2 rounded-control border border-aviso/40 bg-aviso/10 p-3 text-xs">
                      <p className="font-semibold text-texto">Cobros en línea pendientes en Quentli</p>
                      {cuenta.cobrosPendientes.map((cp) => (
                        <div key={cp.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-aviso/20 pt-2 first:border-0 first:pt-0">
                          <span>
                            Cobro #{cp.id} ({cp.cuotaId === null ? 'Varias cuotas' : cp.tipo}) ·{' '}
                            <strong className="cifra">{formatearMxn(cp.montoCentavos)}</strong>
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            {cp.urlPago ? (
                              <a
                                href={cp.urlPago}
                                className="inline-flex items-center border border-oscuro bg-oscuro px-2.5 py-1 font-semibold text-sobre-marca hover:bg-oscuro-suave"
                              >
                                Continuar pago
                              </a>
                            ) : null}
                            <FormularioAccion
                              accion={verificarCobroPortalAccion}
                              textoBoton="Ya pagué · Verificar"
                              textoEnviando="Verificando…"
                              variante="secundario"
                              className="flex flex-wrap items-center gap-2"
                            >
                              <input type="hidden" name="cobroId" value={cp.id} />
                            </FormularioAccion>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {!cerrada ? (
                    <CalculadoraAdelantoCuotas
                      ventaId={cuenta.venta.id}
                      loteId={cuenta.lote.id}
                      desarrolloNombre={cuenta.desarrollo.nombre}
                      loteClave={cuenta.lote.clave}
                      saldoTotalRestanteCentavos={cuenta.resumen.saldoTotalRestanteCentavos}
                      cuotasPendientes={cuenta.saldos
                        .filter((s) => s.pendienteTotalCentavos > 0)
                        .map((s) => ({
                          cuotaId: s.cuotaId,
                          etiqueta: `${ETIQUETA_TIPO[s.tipo]}${s.tipo === 'mensualidad' || s.tipo === 'convenio' ? ` ${s.numero}` : ''}`,
                          fechaVencimiento: formatearFecha(s.fechaVencimiento),
                          pendienteTotalCentavos: s.pendienteTotalCentavos,
                        }))}
                    />
                  ) : null}
                </div>
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Calendario de cuotas por contrato</caption>
                  <thead className="border-b border-borde bg-superficie-tenue/60 text-xs text-tenue uppercase">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-medium">Concepto</th>
                      <th scope="col" className="px-4 py-3 font-medium">Vence</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">Capital</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">Cargos</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">Recargo</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">Pendiente</th>
                      <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">Pago</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cuenta.saldos.map((s) => (
                      <tr key={s.cuotaId} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                        <td className="px-4 py-2.5">
                          {ETIQUETA_TIPO[s.tipo]}
                          {s.tipo === 'mensualidad' || s.tipo === 'convenio' ? ` ${s.numero}` : ''}
                        </td>
                        <td className="px-4 py-2.5">{formatearFecha(s.fechaVencimiento)}</td>
                        <td className="cifra px-4 py-2.5 text-right">{formatearMxn(s.capitalOriginalCentavos)}</td>
                        <td className="cifra px-4 py-2.5 text-right">{s.cargosPendientesCentavos > 0 ? formatearMxn(s.cargosPendientesCentavos) : '—'}</td>
                        <td className="cifra px-4 py-2.5 text-right text-peligro">{s.recargoPendienteCentavos > 0 ? formatearMxn(s.recargoPendienteCentavos) : '—'}</td>
                        <td className="cifra px-4 py-2.5 text-right font-semibold">{formatearMxn(s.pendienteTotalCentavos)}</td>
                        <td className="px-4 py-2.5">
                          <Insignia tono={s.estado === 'pagada' ? 'exito' : s.estado === 'vencida' ? 'peligro' : 'neutro'}>{ETIQUETA_ESTADO_CUOTA[s.estado]}</Insignia>
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {!cerrada && s.pendienteTotalCentavos > 0 ? (
                            s.cuotaId === primeraPendienteId ? (
                              <BotonPagoOnline etiqueta="Pagar en línea" campos={{ cuotaId: s.cuotaId }} accion={iniciarPagoCuotaAccion} />
                            ) : (
                              <span className="text-xs text-tenue">Pendiente</span>
                            )
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Tarjeta>

              {cuenta.pagos.length > 0 ? (
                <Tarjeta className="overflow-x-auto p-0">
                  <table className="w-full text-left text-sm">
                    <caption className="px-4 pt-4 text-left font-semibold">Comprobantes de pago</caption>
                    <thead className="border-b border-borde bg-superficie-tenue/60 text-xs text-tenue uppercase">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-medium">Folio</th>
                        <th scope="col" className="px-4 py-3 font-medium">Fecha</th>
                        <th scope="col" className="px-4 py-3 font-medium">Forma</th>
                        <th scope="col" className="px-4 py-3 font-medium">Aplicado a</th>
                        <th scope="col" className="px-4 py-3 text-right font-medium">Monto</th>
                        <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                        <th scope="col" className="px-4 py-3 text-right font-medium">Recibo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cuenta.pagos.map((p) => (
                        <tr key={p.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                          <td className="px-4 py-2.5 font-mono">#{p.id}</td>
                          <td className="px-4 py-2.5">{formatearFecha(p.fechaPago)}</td>
                          <td className="px-4 py-2.5">{ETIQUETA_FORMA_PAGO[p.formaPago]}</td>
                          <td className="px-4 py-2.5 text-xs text-tenue">
                            {p.aplicaciones.length > 0 ? (
                              <ul className="grid gap-0.5">
                                {p.aplicaciones.map((app) => {
                                  const cuota = app.cuotaId ? cuotaPorId.get(app.cuotaId) : undefined
                                  const prefijoCuota = cuota
                                    ? `${ETIQUETA_TIPO[cuota.tipo]}${cuota.tipo === 'mensualidad' || cuota.tipo === 'convenio' ? ` ${cuota.numero}` : ''} · `
                                    : ''
                                  return (
                                    <li key={app.id}>
                                      {prefijoCuota}
                                      {ETIQUETA_CONCEPTO_APP[app.concepto]}:{' '}
                                      <span className="cifra font-medium text-texto">{formatearMxn(app.montoCentavos)}</span>
                                    </li>
                                  )
                                })}
                              </ul>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="cifra px-4 py-2.5 text-right font-semibold">{formatearMxn(p.montoCentavos)}</td>
                          <td className="px-4 py-2.5">
                            <Insignia tono={p.estado === 'vigente' ? 'exito' : 'peligro'}>
                              {p.estado === 'vigente' ? 'Vigente' : 'Cancelado'}
                            </Insignia>
                            {p.estado === 'cancelado' && p.canceladoMotivo ? (
                              <p className="mt-1 text-xs text-peligro">{p.canceladoMotivo}</p>
                            ) : null}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <a href={`/api/recibos/${p.id}`} className="font-semibold text-editorial underline-offset-4 hover:text-marca-fuerte hover:underline">
                              {p.estado === 'cancelado' ? 'Descargar PDF (cancelado)' : 'Descargar PDF'}
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Tarjeta>
              ) : null}
            </div>
          )
        })
      )}
    </main>
  )
}
