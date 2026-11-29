import type { Metadata } from 'next'
import { formatearMxn } from '@ruiz/dominio'
import { obtenerResumenPortal } from '@ruiz/operaciones'
import {
  Alerta,
  BarraProgreso,
  IconoContrato,
  IconoEscudo,
  IconoFlecha,
  IconoPagos,
  IconoSoporte,
  Insignia,
  SelloSeguridad,
  Tarjeta,
} from '@ruiz/ui'
import Link from 'next/link'
import { contextoDe, requerirCliente } from '@/servidor/auth'
import { autoConciliarCobrosPendientesPortal } from '@/servidor/verificacion-cobro'

export const metadata: Metadata = {
  title: 'Resumen patrimonial',
  robots: { index: false, follow: false },
}

const ETIQUETA_VENTA = {
  apartada: 'Apartada',
  en_enganche: 'En enganche',
  activa: 'Activa',
  liquidada: 'Liquidada',
  cancelada: 'Cancelada',
} as const

export default async function PaginaHomePortal() {
  const { actor, nombre } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const aviso = await autoConciliarCobrosPendientesPortal(ctx)
  const resumen = await obtenerResumenPortal(ctx)

  return (
    <main className="mx-auto grid max-w-6xl gap-7 px-4 py-10 sm:px-6">
      <div className="animar-entrada pleca-arquitectonica flex flex-wrap items-center justify-between gap-4 border border-oscuro-suave bg-oscuro p-6 text-sobre-marca sm:p-7">
        <div>
          <p className="inline-flex items-center gap-2 text-xs font-bold tracking-wider text-acento uppercase">
            <span className="pulso-anillo size-2 rounded-full bg-acento text-acento" aria-hidden="true" />
            Resumen patrimonial
          </p>
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight uppercase">Hola, {nombre}</h1>
          <p className="mt-1 text-sm text-sobre-marca/80">Fecha de consulta (México): {resumen.fechaMexico}</p>
        </div>
        <SelloSeguridad texto="Portal cifrado y verificado" className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca" />
      </div>

      {aviso ? <Alerta tono={aviso.tono}>{aviso.mensaje}</Alerta> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tarjeta interactiva className="animar-entrada escalon-1">
          <p className="text-xs font-medium text-tenue uppercase">Lotes vigentes</p>
          <p className="cifra mt-1.5 text-2xl font-semibold">{resumen.lotesVigentes}</p>
          <p className="mt-1 text-xs text-tenue">Operaciones activas a tu nombre</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-2">
          <p className="text-xs font-medium text-tenue uppercase">Exigible al día de hoy</p>
          <p className="cifra mt-1.5 text-2xl font-semibold text-marca-fuerte">{formatearMxn(resumen.exigibleHoyCentavos)}</p>
          <p className="mt-1 text-xs text-tenue">Importe disponible para pago inmediato</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-3">
          <p className="text-xs font-medium text-tenue uppercase">Saldo total restante</p>
          <p className="cifra mt-1.5 text-2xl font-semibold">{formatearMxn(resumen.saldoTotalCentavos)}</p>
          <p className="mt-1 text-xs text-tenue">Por cubrir hasta liquidación</p>
        </Tarjeta>
        <Tarjeta interactiva className="animar-entrada escalon-4">
          <p className="text-xs font-medium text-tenue uppercase">Cuotas vencidas</p>
          <div className="mt-2">
            <Insignia punto tono={resumen.cuotasVencidas > 0 ? 'peligro' : 'exito'}>
              <span className="cifra text-base font-semibold">{resumen.cuotasVencidas}</span>
            </Insignia>
          </div>
          <p className="mt-2 text-xs text-tenue">{resumen.cuotasVencidas > 0 ? 'Requiere atención' : 'Tu cuenta está al corriente'}</p>
        </Tarjeta>
      </div>

      {resumen.lotes.length > 0 ? (
        <Tarjeta className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold tracking-wider text-botanico uppercase">Propiedades a tu nombre</p>
              <h2 className="text-base font-bold">Avance patrimonial en tiempo real</h2>
            </div>
            <Link href="/mis-lotes" className="text-xs font-semibold text-editorial underline-offset-4 hover:text-marca-fuerte hover:underline">
              Ver todos los contratos y pagos →
            </Link>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {resumen.lotes.map((l) => {
              const porcentajePagado = l.precioCentavos > 0 ? (l.resumen.capitalCubiertoPrecioCentavos * 100) / l.precioCentavos : 0
              const contratoLote = resumen.contratos.find((c) => c.ventaId === l.ventaId)
              return (
                <div key={l.ventaId} className="tarjeta-interactiva grid gap-3 rounded-control border border-borde bg-superficie-tenue/55 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-texto">
                        {l.desarrolloNombre} · Lote {l.loteClave}
                      </p>
                      <p className="text-xs text-tenue">
                        Mz. {l.manzana} · Lote {l.numero} · <span className="cifra">{l.superficieM2} m²</span>
                        {l.tipoLote ? ` · ${l.tipoLote}` : ''}
                      </p>
                    </div>
                    <Insignia tono={l.estadoVenta === 'liquidada' || l.estadoVenta === 'activa' ? 'exito' : 'neutro'} punto>
                      {ETIQUETA_VENTA[l.estadoVenta]}
                    </Insignia>
                  </div>
                  <BarraProgreso
                    porcentaje={porcentajePagado}
                    etiqueta="Capital cubierto"
                    detalle={`${formatearMxn(l.resumen.capitalCubiertoPrecioCentavos)} de ${formatearMxn(l.precioCentavos)}`}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borde pt-2 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      <Link href="/mis-pagos" className="font-semibold text-editorial underline-offset-4 hover:underline">
                        Ver cuotas y pagos →
                      </Link>
                      {contratoLote ? (
                        <a href={`/api/contratos/${contratoLote.contratoId}/pdf`} className="font-semibold text-botanico underline-offset-4 hover:underline">
                          Descargar contrato PDF
                        </a>
                      ) : null}
                    </div>
                    <a href={`/api/estado-cuenta/${l.ventaId}/pdf`} className="font-semibold text-editorial underline-offset-4 hover:underline">
                      Estado de cuenta PDF
                    </a>
                  </div>
                </div>
              )
            })}
          </div>
        </Tarjeta>
      ) : null}

      <section aria-labelledby="titulo-funciones-portal" className="animar-entrada escalon-5 grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-borde pb-3">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-botanico uppercase">Accesos principales</p>
            <h2 id="titulo-funciones-portal" className="mt-0.5 text-lg font-bold tracking-tight text-texto uppercase">
              Menú de funciones de tu portal patrimonial
            </h2>
          </div>
          <p className="text-xs text-tenue">Todo tu seguimiento contractual y de pagos en cuatro secciones claras.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="tarjeta-funcion flex flex-col justify-between gap-4 border border-borde bg-superficie p-5 sombra-tarjeta">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="bg-oscuro px-2 py-0.5 text-[10px] font-bold tracking-wider text-acento uppercase">
                  01 · Expedientes
                </span>
                <span className="inline-flex size-9 items-center justify-center bg-marca-suave text-marca-fuerte">
                  <IconoContrato className="size-4.5" />
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-texto">Lotes y contratos digitales</h3>
                <p className="mt-1 text-xs leading-relaxed text-tenue">
                  Avance de liquidación, descarga de contratos PDF e historial completo por parcela.
                </p>
              </div>
            </div>
            <Link
              href="/mis-lotes"
              className="inline-flex items-center justify-between border-t border-borde pt-3 text-xs font-semibold text-editorial hover:text-marca-fuerte"
            >
              <span>Ver expedientes</span>
              <IconoFlecha className="tarjeta-funcion-indicador size-3.5" />
            </Link>
          </div>

          <div className="tarjeta-funcion flex flex-col justify-between gap-4 border border-borde bg-superficie p-5 sombra-tarjeta">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="bg-oscuro px-2 py-0.5 text-[10px] font-bold tracking-wider text-acento uppercase">
                  02 · Tesorería Quentli
                </span>
                <span className="inline-flex size-9 items-center justify-center bg-marca-suave text-marca-fuerte">
                  <IconoPagos className="size-4.5" />
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-texto">Calendario y pagos en línea</h3>
                <p className="mt-1 text-xs leading-relaxed text-tenue">
                  Cuotas exigibles al centavo, pago seguro con pasarela Quentli y recibos PDF foliados.
                </p>
              </div>
            </div>
            <Link
              href="/mis-pagos"
              className="inline-flex items-center justify-between border-t border-borde pt-3 text-xs font-semibold text-editorial hover:text-marca-fuerte"
            >
              <span>Abrir calendario y cobros</span>
              <IconoFlecha className="tarjeta-funcion-indicador size-3.5" />
            </Link>
          </div>

          <div className="tarjeta-funcion flex flex-col justify-between gap-4 border border-borde bg-superficie p-5 sombra-tarjeta">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="bg-oscuro px-2 py-0.5 text-[10px] font-bold tracking-wider text-acento uppercase">
                  03 · Resguardo KYC
                </span>
                <span className="inline-flex size-9 items-center justify-center bg-marca-suave text-marca-fuerte">
                  <IconoEscudo className="size-4.5" />
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-texto">Mi perfil y bóveda segura</h3>
                <p className="mt-1 text-xs leading-relaxed text-tenue">
                  Contacto actualizado, beneficiarios, documentación digital y rotación de contraseña.
                </p>
              </div>
            </div>
            <Link
              href="/mi-perfil"
              className="inline-flex items-center justify-between border-t border-borde pt-3 text-xs font-semibold text-editorial hover:text-marca-fuerte"
            >
              <span>Gestionar perfil y bóveda</span>
              <IconoFlecha className="tarjeta-funcion-indicador size-3.5" />
            </Link>
          </div>

          <div className="tarjeta-funcion flex flex-col justify-between gap-4 border border-borde bg-superficie p-5 sombra-tarjeta">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="bg-oscuro px-2 py-0.5 text-[10px] font-bold tracking-wider text-acento uppercase">
                  04 · Asistencia
                </span>
                <span className="inline-flex size-9 items-center justify-center bg-marca-suave text-marca-fuerte">
                  <IconoSoporte className="size-4.5" />
                </span>
              </div>
              <div>
                <h3 className="font-semibold text-texto">Atención y solicitudes</h3>
                <p className="mt-1 text-xs leading-relaxed text-tenue">
                  Aclaraciones de pago, dudas sobre tu plan o seguimiento directo con tu asesor.
                </p>
              </div>
            </div>
            <Link
              href="/soporte"
              className="inline-flex items-center justify-between border-t border-borde pt-3 text-xs font-semibold text-editorial hover:text-marca-fuerte"
            >
              <span>Abrir atención directa</span>
              <IconoFlecha className="tarjeta-funcion-indicador size-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}
