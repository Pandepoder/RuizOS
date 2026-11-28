import { puede } from '@ruiz/auth'
import { esFechaISO, formatearMxn } from '@ruiz/dominio'
import {
  ETIQUETA_FORMA_PAGO,
  listarCobrosRevision,
  listarCuotasPendientesYVencidas,
  listarDesarrollos,
  listarDevoluciones,
  listarPagosReporte,
  obtenerAnaliticaCobranza,
} from '@ruiz/operaciones'
import { Alerta, AnilloOcupacion, Boton, Campo, EncabezadoSeccion, Entrada, GraficaBarras, GraficaColumnasSvg, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { resolverCobroRevisionAccion } from '@/acciones/pagos'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { formatearFecha } from '../ventas/etiquetas'

const TONO_CUOTA = { vencida: 'peligro', parcial: 'aviso', pendiente: 'neutro', pagada: 'exito' } as const

export default async function PaginaPagos({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; desde?: string; hasta?: string; desarrolloId?: string; soloVencidas?: string }>
}) {
  const { actor } = await requerirStaff()
  if (!puede(actor, 'ver_pagos')) notFound()
  const ctx = await contextoDe(actor)
  const sp = await searchParams

  const tab = sp.tab === 'cartera' ? 'cartera' : sp.tab === 'revision' ? 'revision' : 'pagos'
  const desde = sp.desde && esFechaISO(sp.desde) ? sp.desde : ''
  const hasta = sp.hasta && esFechaISO(sp.hasta) ? sp.hasta : ''
  const desarrolloId = sp.desarrolloId && /^\d+$/.test(sp.desarrolloId) ? sp.desarrolloId : ''
  const soloVencidas = sp.soloVencidas === '1'
  const filtroBase = {
    desde: desde || undefined,
    hasta: hasta || undefined,
    desarrolloId: desarrolloId || undefined,
  }

  const [desarrollos, pagos, analitica, cartera, revision, devoluciones] = await Promise.all([
    listarDesarrollos(ctx),
    listarPagosReporte(ctx, filtroBase),
    obtenerAnaliticaCobranza(ctx, filtroBase),
    listarCuotasPendientesYVencidas(ctx, { ...filtroBase, soloVencidas }),
    listarCobrosRevision(ctx),
    listarDevoluciones(ctx),
  ])

  const qs = new URLSearchParams()
  if (desde) qs.set('desde', desde)
  if (hasta) qs.set('hasta', hasta)
  if (desarrolloId) qs.set('desarrolloId', desarrolloId)
  const sufijoQs = qs.toString() ? `&${qs.toString()}` : ''
  const urlCsvPagos = `/api/reportes/pagos?tipo=pagos${sufijoQs}`
  const urlCsvCartera = `/api/reportes/pagos?tipo=cartera${sufijoQs}`

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Tesorería y conciliación"
        titulo="Pagos, cobranza y cartera"
        subtitulo="Analítica por cuenta y periodo, control de mensualidades vencidas y conciliación."
        acciones={
          puede(actor, 'exportar_datos') ? (
            <div className="flex flex-wrap gap-2">
              <a
                href={urlCsvPagos}
                className="boton-animado rounded-none border border-acento/60 bg-oscuro-suave px-3 py-1.5 text-xs font-semibold tracking-wider text-acento uppercase hover:bg-acento hover:text-oscuro"
              >
                Exportar pagos CSV
              </a>
              <a
                href={urlCsvCartera}
                className="boton-animado rounded-none border border-sobre-marca/30 bg-oscuro-suave px-3 py-1.5 text-xs font-semibold tracking-wider text-sobre-marca uppercase hover:bg-sobre-marca hover:text-oscuro"
              >
                Exportar cartera CSV
              </a>
            </div>
          ) : null
        }
      />

      {revision.length > 0 ? (
        <Alerta tono="aviso">
          <strong>Cobros de pasarela en revisión ({revision.length}):</strong>{' '}
          {revision.map((c) => `Cobro #${c.id} (Venta #${c.ventaId}: ${c.motivoRevision ?? c.estado})`).join(' · ')}{' '}
          <Link href={`/pagos?tab=revision${sufijoQs}`} className="font-semibold underline underline-offset-4">
            Gestionar cobros en revisión →
          </Link>
        </Alerta>
      ) : null}

      {/* Filtros por periodo y desarrollo */}
      <Tarjeta>
        <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[11rem_11rem_1fr_auto_auto]" role="search">
          <input type="hidden" name="tab" value={tab} />
          <Campo etiqueta="Desde" htmlFor="rep-desde">
            <Entrada id="rep-desde" name="desde" type="date" defaultValue={desde} />
          </Campo>
          <Campo etiqueta="Hasta" htmlFor="rep-hasta">
            <Entrada id="rep-hasta" name="hasta" type="date" defaultValue={hasta} />
          </Campo>
          <Campo etiqueta="Desarrollo" htmlFor="rep-desarrollo">
            <Seleccion id="rep-desarrollo" name="desarrolloId" defaultValue={desarrolloId}>
              <option value="">Todos los desarrollos</option>
              {desarrollos.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {d.nombre} ({d.clave})
                </option>
              ))}
            </Seleccion>
          </Campo>
          <label className="flex h-10 items-center gap-2 rounded-control border border-borde bg-superficie px-3 text-xs font-medium text-texto">
            <input type="checkbox" name="soloVencidas" value="1" defaultChecked={soloVencidas} className="size-4 accent-marca" />
            Solo vencidas
          </label>
          <div className="flex gap-2">
            <Boton type="submit" variante="secundario">
              Aplicar
            </Boton>
            {desde || hasta || desarrolloId || soloVencidas ? (
              <Link href={`/pagos?tab=${tab}`} className="inline-flex h-10 items-center rounded-control border border-borde px-3 text-xs font-medium text-tenue hover:text-texto">
                Limpiar
              </Link>
            ) : null}
          </div>
        </form>
      </Tarjeta>

      {/* Gráficas CSP-safe en SVG puro */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta className="lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Recaudación diaria del periodo</h2>
              <p className="text-xs text-tenue">
                {analitica.resumen.totalPagos} pagos vigentes · Total{' '}
                <strong className="cifra text-texto">{formatearMxn(analitica.resumen.montoTotalCentavos)}</strong>
              </p>
            </div>
            <Insignia tono="exito">{cartera.countVencidas} cuotas vencidas</Insignia>
          </div>
          <GraficaColumnasSvg
            titulo="Caja vs Pasarela Quentli"
            columnas={analitica.serieDiaria.map((d) => ({
              etiqueta: d.fecha.slice(5),
              valorPrincipal: d.cajaCentavos,
              valorSecundario: d.pasarelaCentavos,
              detalle: `${d.fecha} · Caja ${formatearMxn(d.cajaCentavos)} · Pasarela ${formatearMxn(d.pasarelaCentavos)} (${d.pagos} pagos)`,
            }))}
          />
        </Tarjeta>

        <Tarjeta className="grid content-between gap-4">
          <div>
            <h2 className="font-semibold">Canal y cuentas receptoras</h2>
            <p className="mt-0.5 text-xs text-tenue">Distribución por origen y bancos</p>
          </div>
          <AnilloOcupacion
            totalTexto={String(analitica.resumen.totalPagos)}
            subtitulo="pagos"
            segmentos={[
              {
                etiqueta: `Caja (${formatearMxn(analitica.resumen.cajaCentavos)})`,
                valor: Math.round(analitica.resumen.cajaCentavos / 100),
                claseRelleno: 'stroke-marca',
                clasePunto: 'bg-marca',
              },
              {
                etiqueta: `Pasarela (${formatearMxn(analitica.resumen.pasarelaCentavos)})`,
                valor: Math.round(analitica.resumen.pasarelaCentavos / 100),
                claseRelleno: 'stroke-acento',
                clasePunto: 'bg-acento',
              },
            ]}
          />
          {analitica.porCuenta.length > 0 ? (
            <GraficaBarras
              items={analitica.porCuenta.slice(0, 4).map((c) => ({
                etiqueta: `${c.cuentaNombre} · ${c.banco}`,
                valorCentavos: c.montoCentavos,
                textoValor: formatearMxn(c.montoCentavos),
                claseBarra: 'fill-marca',
              }))}
            />
          ) : null}
        </Tarjeta>
      </div>

      {/* Pestañas Pagos recibidos vs Cartera pendiente vs Revisión pasarela */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-borde pb-2">
        <nav aria-label="Vistas de cobranza" className="flex flex-wrap gap-2">
          <Link
            href={`/pagos?tab=pagos${sufijoQs}`}
            aria-current={tab === 'pagos' ? 'page' : undefined}
            className={`rounded-control px-3.5 py-1.5 text-sm font-medium transition ${
              tab === 'pagos' ? 'bg-oscuro text-sobre-marca' : 'bg-superficie text-texto border border-borde hover:bg-superficie-tenue'
            }`}
          >
            Pagos recibidos ({pagos.length})
          </Link>
          <Link
            href={`/pagos?tab=cartera${sufijoQs}`}
            aria-current={tab === 'cartera' ? 'page' : undefined}
            className={`rounded-control px-3.5 py-1.5 text-sm font-medium transition ${
              tab === 'cartera' ? 'bg-oscuro text-sobre-marca' : 'bg-superficie text-texto border border-borde hover:bg-superficie-tenue'
            }`}
          >
            Cartera pendiente y vencida ({cartera.cuotas.length})
          </Link>
          <Link
            href={`/pagos?tab=revision${sufijoQs}`}
            aria-current={tab === 'revision' ? 'page' : undefined}
            className={`rounded-control px-3.5 py-1.5 text-sm font-medium transition ${
              tab === 'revision' ? 'bg-oscuro text-sobre-marca' : 'bg-superficie text-texto border border-borde hover:bg-superficie-tenue'
            }`}
          >
            Revisión pasarela ({revision.length})
          </Link>
        </nav>
        <p className="text-xs text-tenue">
          Vencido exigible hoy: <strong className="cifra text-peligro">{formatearMxn(cartera.totalVencidoCentavos)}</strong> · Por cobrar total:{' '}
          <strong className="cifra text-texto">{formatearMxn(cartera.totalPendienteCentavos)}</strong>
        </p>
      </div>

      {tab === 'pagos' ? (
        <Tarjeta className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Pagos recientes ({pagos.length})</caption>
            <thead className="border-b border-borde bg-superficie-tenue/60 text-xs text-tenue uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Folio</th>
                <th scope="col" className="px-4 py-3 font-medium">Fecha</th>
                <th scope="col" className="px-4 py-3 font-medium">Cliente</th>
                <th scope="col" className="px-4 py-3 font-medium">Lote</th>
                <th scope="col" className="px-4 py-3 font-medium">Forma / cuenta</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Monto</th>
                <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Recibo</th>
              </tr>
            </thead>
            <tbody>
              {pagos.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-tenue">
                    Sin pagos registrados para los filtros seleccionados.
                  </td>
                </tr>
              ) : null}
              {pagos.map((p) => (
                <tr key={p.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                  <td className="px-4 py-2 font-mono">#{p.id}</td>
                  <td className="px-4 py-2">{formatearFecha(p.fechaPago)}</td>
                  <td className="px-4 py-2">
                    <Link href={`/clientes/${p.clienteId}`} className="text-marca underline-offset-4 hover:underline">
                      {p.clienteNombre}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    <Link href={`/ventas/${p.ventaId}`} className="text-marca underline-offset-4 hover:underline">
                      {p.desarrolloNombre} · {p.loteClave}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    {ETIQUETA_FORMA_PAGO[p.formaPago]} · <span className="text-xs text-tenue">{p.cuentaBancariaNombre ?? p.origen}</span>
                  </td>
                  <td className="cifra px-4 py-2 text-right font-semibold">{formatearMxn(p.montoCentavos)}</td>
                  <td className="px-4 py-2">
                    <Insignia tono={p.estado === 'vigente' ? 'exito' : 'peligro'}>{p.estado}</Insignia>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <a href={`/api/pagos/${p.id}/recibo`} className="text-marca underline-offset-4 hover:underline">
                      PDF
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      ) : tab === 'cartera' ? (
        <Tarjeta className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Mensualidades y cuotas con saldo pendiente ({cartera.cuotas.length})</caption>
            <thead className="border-b border-borde bg-superficie-tenue/60 text-xs text-tenue uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Vencimiento</th>
                <th scope="col" className="px-4 py-3 font-medium">Cliente</th>
                <th scope="col" className="px-4 py-3 font-medium">Lote / Venta</th>
                <th scope="col" className="px-4 py-3 font-medium">Concepto</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Capital</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Recargo</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Pendiente</th>
                <th scope="col" className="px-4 py-3 font-medium">Estatus</th>
              </tr>
            </thead>
            <tbody>
              {cartera.cuotas.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-tenue">
                    Sin cuotas pendientes o vencidas bajo este filtro.
                  </td>
                </tr>
              ) : null}
              {cartera.cuotas.map((c) => (
                <tr key={c.cuotaId} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                  <td className="cifra px-4 py-2">{formatearFecha(c.fechaVencimiento)}</td>
                  <td className="px-4 py-2">
                    <Link href={`/clientes/${c.clienteId}`} className="text-marca underline-offset-4 hover:underline">
                      {c.clienteNombre}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    <Link href={`/ventas/${c.ventaId}`} className="text-marca underline-offset-4 hover:underline">
                      {c.desarrolloNombre} · {c.loteClave}
                    </Link>
                  </td>
                  <td className="px-4 py-2 capitalize">
                    {c.tipo} #{c.numero}
                  </td>
                  <td className="cifra px-4 py-2 text-right">{formatearMxn(c.capitalPendienteCentavos + c.cargosPendientesCentavos)}</td>
                  <td className="cifra px-4 py-2 text-right text-peligro">{c.recargoPendienteCentavos > 0 ? formatearMxn(c.recargoPendienteCentavos) : '—'}</td>
                  <td className="cifra px-4 py-2 text-right font-semibold">{formatearMxn(c.pendienteTotalCentavos)}</td>
                  <td className="px-4 py-2">
                    <Insignia tono={TONO_CUOTA[c.estado as keyof typeof TONO_CUOTA] ?? 'neutro'} punto>
                      {c.estado}
                    </Insignia>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      ) : (
        <Tarjeta className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Cobros de pasarela en revisión o por reembolsar ({revision.length})</caption>
            <thead className="border-b border-borde bg-superficie-tenue/60 text-xs text-tenue uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Cobro</th>
                <th scope="col" className="px-4 py-3 font-medium">Venta / Lote</th>
                <th scope="col" className="px-4 py-3 font-medium">Cliente</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Monto</th>
                <th scope="col" className="px-4 py-3 font-medium">Objeto Quentli</th>
                <th scope="col" className="px-4 py-3 font-medium">Estado / motivo</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Resolución</th>
              </tr>
            </thead>
            <tbody>
              {revision.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-tenue">
                    No hay cobros pendientes de revisión ni reembolso en Quentli.
                  </td>
                </tr>
              ) : null}
              {revision.map((c) => (
                <tr key={c.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                  <td className="px-4 py-2 font-mono">
                    #{c.id} <span className="text-xs text-tenue capitalize">({c.tipo})</span>
                  </td>
                  <td className="px-4 py-2">
                    <Link href={`/ventas/${c.ventaId}`} className="text-marca underline-offset-4 hover:underline">
                      Venta #{c.ventaId} · {c.loteClave}
                    </Link>
                  </td>
                  <td className="px-4 py-2">
                    <Link href={`/clientes/${c.clienteId}`} className="text-marca underline-offset-4 hover:underline">
                      {c.clienteNombre}
                    </Link>
                  </td>
                  <td className="cifra px-4 py-2 text-right font-semibold">{formatearMxn(c.montoCentavos)}</td>
                  <td className="px-4 py-2 font-mono text-xs text-tenue">{c.pasarelaObjetoId ?? '—'}</td>
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <Insignia tono={c.estado === 'en_revision' ? 'peligro' : 'aviso'}>{c.estado}</Insignia>
                      {c.revisarReembolso ? <Insignia tono="peligro">Revisar reembolso</Insignia> : null}
                    </div>
                    {c.motivoRevision ? <p className="mt-1 max-w-xs text-xs text-tenue">{c.motivoRevision}</p> : null}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {puede(actor, 'cancelar_pago') ? (
                      <details className="text-left">
                        <summary className="cursor-pointer font-medium text-marca">Resolver</summary>
                        <FormularioAccion accion={resolverCobroRevisionAccion} textoBoton="Aplicar resolución" className="mt-2 grid min-w-56 gap-2">
                          <input type="hidden" name="cobroId" value={c.id} />
                          <Campo etiqueta="Resolución" htmlFor={`res_${c.id}`}>
                            <Seleccion id={`res_${c.id}`} name="resolucion" defaultValue={c.revisarReembolso ? 'marcar_reembolsado' : 'cerrar_revision'}>
                              <option value="marcar_reembolsado">Marcar como reembolsado</option>
                              <option value="cancelar_sin_reembolso">Cancelar sin reembolso</option>
                              <option value="cerrar_revision">Cerrar revisión</option>
                            </Seleccion>
                          </Campo>
                          <Entrada
                            name="nota"
                            aria-label={`Nota de resolución para cobro #${c.id}`}
                            placeholder="Referencia de reembolso o dictamen"
                            minLength={5}
                            maxLength={500}
                            required
                          />
                        </FormularioAccion>
                      </details>
                    ) : (
                      <span className="text-xs text-tenue">Solo con permiso cancelar_pago</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      )}

      {devoluciones.length > 0 ? (
        <Tarjeta className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">Devoluciones ({devoluciones.length})</caption>
            <thead className="border-b border-borde bg-superficie-tenue/60 text-xs text-tenue uppercase">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Venta</th>
                <th scope="col" className="px-4 py-3 font-medium">Regla</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Monto total</th>
                <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody>
              {devoluciones.map((d) => (
                <tr key={d.id} className="border-b border-borde last:border-0">
                  <td className="px-4 py-2">
                    <Link href={`/ventas/${d.ventaId}`} className="text-marca underline-offset-4 hover:underline">
                      Venta #{d.ventaId}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{d.reglaAplicada}</td>
                  <td className="px-4 py-2 text-right font-semibold tabular-nums">{formatearMxn(d.montoTotalCentavos)}</td>
                  <td className="px-4 py-2">
                    <Insignia tono={d.estado === 'pagada' ? 'exito' : 'neutro'}>{d.estado}</Insignia>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Tarjeta>
      ) : null}
    </div>
  )
}
