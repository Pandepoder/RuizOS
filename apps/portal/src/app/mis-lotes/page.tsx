import type { Metadata } from 'next'
import { formatearMxn } from '@ruiz/dominio'
import { listarMisContratosPortal, listarMisLotesPortal } from '@ruiz/operaciones'
import { Alerta, BarraProgreso, CuentaRegresiva, Insignia, LineaTiempoPasos, type PasoLineaTiempo, SelloSeguridad, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { iniciarPagoCuotaAccion, verificarCobroPortalAccion } from '@/acciones/portal'
import { BotonPagoOnline } from '@/componentes/boton-pago-online'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirCliente } from '@/servidor/auth'
import { autoConciliarCobrosPendientesPortal, verificarCobroDesdeQuery } from '@/servidor/verificacion-cobro'

export const metadata: Metadata = {
  title: 'Mis lotes',
  robots: { index: false, follow: false },
}

const ETIQUETA_VENTA = {
  apartada: 'Apartada',
  en_enganche: 'En enganche',
  activa: 'Activa',
  liquidada: 'Liquidada',
  cancelada: 'Cancelada',
} as const

function pasosDeVentaPortal(estado: keyof typeof ETIQUETA_VENTA): PasoLineaTiempo[] {
  if (estado === 'cancelada') {
    return [
      { clave: 'apartado', etiqueta: 'Apartado', estado: 'completado' },
      { clave: 'enganche', etiqueta: 'Enganche', estado: 'cancelado' },
      { clave: 'activa', etiqueta: 'Contrato activo', estado: 'cancelado' },
      { clave: 'liquidada', etiqueta: 'Liquidada', estado: 'cancelado' },
    ]
  }
  return [
    { clave: 'apartado', etiqueta: 'Apartado', estado: estado === 'apartada' ? 'actual' : 'completado' },
    {
      clave: 'enganche',
      etiqueta: 'Enganche',
      estado: estado === 'en_enganche' ? 'actual' : estado === 'activa' || estado === 'liquidada' ? 'completado' : 'pendiente',
    },
    {
      clave: 'activa',
      etiqueta: 'Contrato activo',
      estado: estado === 'activa' ? 'actual' : estado === 'liquidada' ? 'completado' : 'pendiente',
    },
    {
      clave: 'liquidada',
      etiqueta: 'Liquidada',
      estado: estado === 'liquidada' ? 'completado' : 'pendiente',
    },
  ]
}

export default async function PaginaMisLotes({ searchParams }: { searchParams: Promise<{ cobro?: string }> }) {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const { cobro } = await searchParams
  const aviso = (await verificarCobroDesdeQuery(ctx, cobro)) ?? (await autoConciliarCobrosPendientesPortal(ctx))

  const [lotes, contratos] = await Promise.all([
    listarMisLotesPortal(ctx),
    listarMisContratosPortal(ctx),
  ])

  return (
    <main className="mx-auto grid max-w-5xl gap-6 px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-oscuro-suave bg-oscuro p-6 text-sobre-marca">
        <div>
          <p className="text-xs font-bold tracking-widest text-acento uppercase">Expediente patrimonial</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight uppercase">Mis lotes</h1>
          <p className="mt-1 text-sm text-sobre-marca/80">Resumen de tus operaciones, contratos y próximos pagos.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SelloSeguridad texto="Cobro cifrado con Quentli" className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca" />
          <Link href="/" className="text-xs font-bold tracking-wider text-acento uppercase underline-offset-4 hover:underline">
            Explorar desarrollos disponibles →
          </Link>
        </div>
      </div>

      {aviso ? <Alerta tono={aviso.tono}>{aviso.mensaje}</Alerta> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta interactiva className="animar-entrada escalon-1 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Operaciones a tu nombre</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-texto">{lotes.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Contratos emitidos</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-botanico">{contratos.length}</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3 rounded-none">
          <p className="text-xs font-medium text-tenue uppercase">Con saldo por cubrir</p>
          <p className="cifra mt-1.5 text-2xl font-bold text-marca-fuerte">
            {lotes.filter((l) => l.resumen.saldoTotalOperacionCentavos > 0 && l.estadoVenta !== 'cancelada').length}
          </p>
        </Tarjeta>
      </div>

      <section id="mis-contratos" className="scroll-mt-24">
        <Tarjeta className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde pb-3">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-botanico uppercase">Documentación legal</p>
              <h2 className="text-base font-bold text-texto">Mis contratos digitales ({contratos.length})</h2>
            </div>
            <p className="text-xs text-tenue">Descarga en cualquier momento tu contrato oficial en PDF con los datos y colindancias de tu lote.</p>
          </div>
          {contratos.length === 0 ? (
            <p className="text-sm text-tenue">
              Aún no hay contratos emitidos en tu cuenta. En cuanto tu operación quede formalizada, tu contrato PDF aparecerá aquí listo para descargar.
            </p>
          ) : (
            <ul className="divide-y divide-borde text-sm">
              {contratos.map((c) => (
                <li key={c.contratoId} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-semibold text-texto">
                      Contrato #{c.contratoId} · {c.desarrolloNombre} · Lote {c.loteClave}
                    </p>
                    <p className="text-xs text-tenue">
                      Venta #{c.ventaId} · Plantilla v{c.plantillaVersion} · Estado: {c.estado === 'firmado' ? 'Firmado' : 'Emitido (PDF disponible)'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/api/contratos/${c.contratoId}/pdf`}
                      className="boton-animado inline-flex items-center gap-1.5 border border-oscuro bg-oscuro px-3.5 py-1.5 text-xs font-semibold text-sobre-marca hover:bg-oscuro-suave"
                    >
                      Descargar contrato PDF (v{c.plantillaVersion})
                    </a>
                    {c.firmadoDocumentoId ? (
                      <a
                        href={`/api/mis-documentos/${c.firmadoDocumentoId}`}
                        className="boton-animado inline-flex items-center border border-exito/40 bg-exito/10 px-3 py-1.5 text-xs font-semibold text-exito"
                      >
                        Copia firmada
                      </a>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
      </section>

      {lotes.length === 0 ? (
        <Tarjeta className="text-sm text-tenue">
          Aún no tienes lotes registrados en tu cuenta. Explora nuestros{' '}
          <Link href="/" className="text-marca underline-offset-4 hover:underline">
            desarrollos disponibles
          </Link>{' '}
          para apartar uno en línea.
        </Tarjeta>
      ) : (
        <div className="grid gap-5">
          {lotes.map((l) => {
            const pend = l.primeraCuotaPendiente
            const contratosVenta = contratos.filter((c) => c.ventaId === l.ventaId)
            const porcentajePagado = l.precioCentavos > 0 ? (l.resumen.capitalCubiertoPrecioCentavos * 100) / l.precioCentavos : 0
            return (
              <Tarjeta key={l.ventaId} className="grid gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">
                      {l.desarrolloNombre} · Lote {l.loteClave}
                    </h2>
                    <p className="text-sm text-tenue">
                      Manzana {l.manzana} · Lote {l.numero} · <span className="cifra">{l.superficieM2} m²</span> · Venta #{l.ventaId}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {l.estadoVenta === 'apartada' && !l.formalizada ? (
                      <CuentaRegresiva fechaLimiteIso={l.apartadoVenceAt.toISOString()} />
                    ) : null}
                    <Insignia
                      punto
                      tono={l.estadoVenta === 'cancelada' ? 'peligro' : l.estadoVenta === 'liquidada' || l.estadoVenta === 'activa' ? 'exito' : 'neutro'}
                    >
                      {ETIQUETA_VENTA[l.estadoVenta]}
                    </Insignia>
                  </div>
                </div>

                <LineaTiempoPasos pasos={pasosDeVentaPortal(l.estadoVenta)} />

                {l.estadoVenta !== 'cancelada' && l.estadoVenta !== 'liquidada' ? (
                  <p className="text-xs text-tenue">
                    Estado patrimonial: <strong>Saldo pendiente</strong>. Los terrenos apartados o con saldo pendiente no se liberan automáticamente al vencer un plazo; cualquier prórroga o ajuste se gestiona directamente con administración.
                  </p>
                ) : null}

                <BarraProgreso
                  porcentaje={porcentajePagado}
                  etiqueta="Capital cubierto"
                  detalle={`${formatearMxn(l.resumen.capitalCubiertoPrecioCentavos)} de ${formatearMxn(l.precioCentavos)}`}
                />

                <dl className="grid gap-3 rounded-control border border-borde bg-superficie-tenue/55 p-3.5 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-tenue">Precio pactado</dt>
                    <dd className="cifra font-semibold">{formatearMxn(l.precioCentavos)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-tenue">Total pagado</dt>
                    <dd className="cifra font-semibold text-exito">{formatearMxn(l.resumen.totalPagadoVigenteCentavos)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-tenue">Exigible hoy</dt>
                    <dd
                      className={`cifra font-semibold ${
                        l.resumen.saldoVencidoHoyCentavos > 0
                          ? 'text-peligro'
                          : l.resumen.saldoExigibleHoyCentavos > 0
                            ? 'text-marca-fuerte'
                            : ''
                      }`}
                    >
                      {formatearMxn(l.resumen.saldoExigibleHoyCentavos)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-tenue">Saldo restante</dt>
                    <dd className="cifra font-semibold">
                      {formatearMxn(l.estadoVenta === 'cancelada' ? 0 : l.resumen.saldoTotalOperacionCentavos)}
                    </dd>
                    {l.resumen.saldoPendientePorFormalizarCentavos > 0 ? (
                      <p className="mt-0.5 text-[11px] text-tenue">
                        Incluye {formatearMxn(l.resumen.saldoPendientePorFormalizarCentavos)} por formalizar
                      </p>
                    ) : null}
                  </div>
                </dl>

                {l.cobroPendienteId && l.estadoVenta !== 'cancelada' && l.estadoVenta !== 'liquidada' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-aviso/40 bg-aviso/10 px-3.5 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-texto">
                        Cobro en línea pendiente #{l.cobroPendienteId}
                        {l.cobroPendienteMontoCentavos ? ` · ${formatearMxn(l.cobroPendienteMontoCentavos)}` : ''}
                      </p>
                      <p className="text-tenue">Si ya realizaste el pago en Quentli, pulsa verificar para reflejarlo de inmediato.</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {l.cobroPendienteUrl ? (
                        <a
                          href={l.cobroPendienteUrl}
                          className="inline-flex items-center border border-oscuro bg-oscuro px-3 py-1.5 text-xs font-semibold text-sobre-marca hover:bg-oscuro-suave"
                        >
                          Continuar pago en Quentli
                        </a>
                      ) : null}
                      <FormularioAccion
                        accion={verificarCobroPortalAccion}
                        textoBoton="Ya pagué · Verificar"
                        textoEnviando="Verificando…"
                        variante="secundario"
                        className="flex flex-wrap items-center gap-2"
                      >
                        <input type="hidden" name="cobroId" value={l.cobroPendienteId} />
                      </FormularioAccion>
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-3 rounded-control border border-borde bg-superficie p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde pb-2">
                    <span className="font-bold tracking-wider text-botanico uppercase">Datos del lote y condiciones del contrato</span>
                    <span className="text-tenue">
                      {[l.desarrolloUbicacion, l.tipoLote, `Precio/m² ${formatearMxn(l.precioM2Centavos)}`].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-4">
                    <div>
                      <span className="text-tenue">Apartado:</span>{' '}
                      <strong className="cifra text-texto">{formatearMxn(l.apartadoCentavos)}</strong>
                    </div>
                    <div>
                      <span className="text-tenue">Enganche pactado:</span>{' '}
                      <strong className="cifra text-texto">{l.engancheCentavos !== null ? formatearMxn(l.engancheCentavos) : 'Pendiente'}</strong>
                    </div>
                    <div>
                      <span className="text-tenue">Plazo:</span>{' '}
                      <strong className="cifra text-texto">{l.plazoMeses ? `${l.plazoMeses} mensualidades` : 'Por definir al formalizar'}</strong>
                    </div>
                    <div>
                      <span className="text-tenue">Fecha contrato:</span>{' '}
                      <strong className="cifra text-texto">{l.fechaContrato ?? 'En trámite de formalización'}</strong>
                    </div>
                  </div>
                  {l.linderos ? (
                    <div className="grid gap-1.5 border-t border-borde pt-2 sm:grid-cols-2">
                      {(['norte', 'sur', 'oriente', 'poniente'] as const).map((punto) => {
                        const lim = l.linderos?.[punto]
                        if (!lim?.metros && !lim?.colinda) return null
                        return (
                          <p key={punto} className="text-tenue">
                            <span className="font-semibold text-texto uppercase">{punto}:</span>{' '}
                            {[lim.metros ? `${lim.metros} m` : null, lim.colinda].filter(Boolean).join(' · ')}
                          </p>
                        )
                      })}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde pt-3">
                  <div className="flex flex-wrap items-center gap-4 text-sm">
                    <Link href="/mis-pagos" className="font-semibold text-editorial underline-offset-4 hover:text-marca-fuerte hover:underline">
                      Ver cuotas y recibos
                    </Link>
                    <a
                      href={`/api/estado-cuenta/${l.ventaId}/pdf`}
                      className="font-semibold text-editorial underline-offset-4 hover:text-marca-fuerte hover:underline"
                    >
                      Estado de cuenta PDF
                    </a>
                    {contratosVenta.length > 0 ? (
                      contratosVenta.map((c) => (
                        <span key={c.contratoId} className="inline-flex flex-wrap items-center gap-3">
                          <a
                            href={`/api/contratos/${c.contratoId}/pdf`}
                            className="inline-flex items-center border border-botanico/40 bg-botanico/10 px-3 py-1 text-xs font-semibold text-botanico hover:bg-botanico/15"
                          >
                            Descargar contrato PDF (v{c.plantillaVersion})
                          </a>
                          {c.firmadoDocumentoId ? (
                            <a href={`/api/mis-documentos/${c.firmadoDocumentoId}`} className="font-semibold text-exito underline-offset-4 hover:underline">
                              Contrato firmado
                            </a>
                          ) : null}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-tenue">Contrato disponible al formalizar enganche</span>
                    )}
                  </div>
                  {pend && l.estadoVenta !== 'cancelada' && l.estadoVenta !== 'liquidada' ? (
                    <BotonPagoOnline
                      etiqueta={`Pagar ${pend.tipo === 'apartado' ? 'apartado' : pend.tipo === 'enganche' ? 'enganche' : 'cuota'} (${formatearMxn(pend.montoCentavos)})`}
                      campos={{ cuotaId: pend.cuotaId }}
                      accion={iniciarPagoCuotaAccion}
                    />
                  ) : null}
                </div>
              </Tarjeta>
            )
          })}
        </div>
      )}
    </main>
  )
}
