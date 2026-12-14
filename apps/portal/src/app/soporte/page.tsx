import type { Metadata } from 'next'
import { formatearMxn } from '@ruiz/dominio'
import {
  infra,
  listarBloquesPublicos,
  listarDesarrollosPublicos,
  listarMisLotesPortal,
  listarMisTicketsSoporte,
  obtenerConfiguracionPublica,
  obtenerLotePublicoDisponible,
} from '@ruiz/operaciones'
import { IconoFlecha, IconoSoporte, IconoUbicacion, Insignia, RevelarScroll, Seleccion, SelloSeguridad, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { crearTicketPortalAccion, responderTicketPortalAccion } from '@/acciones/portal'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { FormularioContactoRi } from '@/componentes/formulario-contacto-ri'
import { resolverImagenesSitio } from '@/lib/imagenes-webri'
import { actorCliente, contextoDe } from '@/servidor/auth'

export const metadata: Metadata = {
  title: 'Contacto y atención a clientes',
  description:
    'Contacto comercial, atención personalizada, asesoría patrimonial en Jalisco y seguimiento de tickets para clientes de Ruiz Inmobiliaria.',
}

const TONO_ESTADO = { abierto: 'aviso', en_revision: 'marca', resuelto: 'exito', cerrado: 'neutro' } as const
const ETIQUETA_ESTADO = { abierto: 'Abierto', en_revision: 'En revisión', resuelto: 'Resuelto', cerrado: 'Cerrado' } as const
const fechaHora = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' })

function urlWhatsappContacto(whatsapp?: string): string {
  const limpio = (whatsapp ?? '').trim()
  if (/^https:\/\//i.test(limpio)) return limpio
  const digitos = limpio.replace(/\D/g, '')
  if (digitos.length === 10) return `https://api.whatsapp.com/send?phone=521${digitos}`
  if (digitos.length >= 11) return `https://api.whatsapp.com/send?phone=${digitos}`
  return 'https://api.whatsapp.com/send?phone=5213329543360'
}

export default async function PaginaSoporte({
  searchParams,
}: {
  searchParams: Promise<{ asunto?: string; plan?: string; loteId?: string }>
}) {
  const { db } = infra()
  const [desarrollos, cfg, sesion, bloquesImagenes, sp] = await Promise.all([
    listarDesarrollosPublicos(db, new Date()).catch(() => []),
    obtenerConfiguracionPublica(db),
    actorCliente(),
    listarBloquesPublicos(db, 'hero_slide').catch(() => []),
    searchParams,
  ])
  const imgs = resolverImagenesSitio(bloquesImagenes)
  const asuntoInicial = (sp.asunto ?? '').slice(0, 160)
  const planInicial = (sp.plan ?? '').slice(0, 1800)
  const loteIdInicial = /^\d+$/.test(sp.loteId ?? '') ? sp.loteId! : ''
  const primerDesarrollo = desarrollos[0]
  const clienteAutenticado = sesion.estado === 'ok'

  if (!clienteAutenticado) {
    const mapsUrl =
      cfg.contacto.mapsUrl ??
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cfg.contacto.domicilio)}`

    return (
      <main className="w-full bg-fondo">
        {/* 1. Hero dorado "CONTACTO / ATENCIÓN A CLIENTES" fiel a webRi */}
        <section className="relative h-[82vh] min-h-[600px] max-h-[810px] w-full overflow-hidden bg-oscuro">
          <img
            src={imgs['hero-contacto'].src}
            alt=""
            aria-hidden="true"
            className="animar-hero-bg-ri absolute inset-0 size-full object-cover"
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-oscuro/40 mix-blend-multiply" />
          <div aria-hidden="true" className="ri-hero-contacto-velo pointer-events-none absolute inset-0" />

          {/* Flecha izquierda de regreso a Cert RI */}
          <div className="animar-hero-fade-ri ri-delay-600 pointer-events-none absolute inset-0 z-20 mx-auto hidden max-w-[1440px] items-center justify-start px-12 md:flex lg:px-20">
            <Link
              href="/cert-ri"
              aria-label="Página anterior: Cert RI"
              className="pointer-events-auto rounded-full p-3 text-sobre-marca transition-transform duration-300 hover:-translate-x-1 hover:text-acento"
            >
              <svg viewBox="0 0 24 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true" className="h-12 w-6">
                <path d="M20 4L4 24l16 20" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          </div>

          <div className="relative z-10 mx-auto flex size-full max-w-[1440px] flex-col items-center justify-center px-5 pt-16 text-center">
            <h1 className="animar-hero-ri text-5xl leading-none font-bold text-acento sm:text-6xl md:text-8xl lg:text-[116px]">
              CONTACTO
            </h1>
            <p className="animar-hero-ri ri-delay-250 mt-3 text-xl font-semibold text-sobre-marca sm:text-2xl md:text-4xl lg:text-5xl">
              ATENCIÓN A CLIENTES
            </p>
          </div>
        </section>

        {/* 2. Formulario webRi + Fotografía lateral */}
        <section className="mx-auto grid w-full max-w-[1440px] items-start gap-12 px-5 py-14 md:px-12 md:py-20 lg:grid-cols-2 lg:gap-16 lg:px-20">
          <RevelarScroll direccion="arriba" className="flex flex-col gap-6 md:gap-8">
            <h2 className="ri-h3-strong">
              <span className="font-medium text-marca-fuerte">Una buena inversión </span>
              <span className="text-oscuro">comienza con </span>
              <span className="font-medium text-marca-fuerte">una buena conversación.</span>
            </h2>

            <p className="ri-body-lg">
              Estamos aquí para <strong className="font-semibold">orientarte</strong> con claridad y visión.
              <br />
              <br />
              Cuéntanos un poco sobre ti y un asesor se pondrá en contacto contigo para{' '}
              <strong className="font-semibold">brindarte orientación</strong> precisa.
            </p>

            <FormularioContactoRi
              asuntoInicial={asuntoInicial}
              planInicial={planInicial}
              loteIdInicial={loteIdInicial}
            />
          </RevelarScroll>

          <RevelarScroll direccion="arriba" retardo={100} className="flex w-full items-center justify-center">
            <img
              src={imgs['contacto-conversacion'].src}
              alt={imgs['contacto-conversacion'].alt}
              loading="lazy"
              className="aspect-square w-full max-w-[580px] rounded-3xl object-cover shadow-lg"
            />
          </RevelarScroll>
        </section>

        {/* 3. Tres tarjetas clicables de contacto + Horario */}
        <section className="w-full border-t border-borde bg-papel">
          <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-12 px-5 py-16 md:px-12 md:py-20 lg:px-20">
            <div className="grid w-full grid-cols-1 gap-8 md:grid-cols-3">
              <a
                href={urlWhatsappContacto(cfg.contacto.whatsapp)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Escribir por WhatsApp al ${cfg.contacto.telefonoPrincipal} (se abre en una pestaña nueva)`}
                className="group flex flex-col items-center gap-5 rounded-2xl border border-borde bg-superficie p-8 text-center transition-all duration-300 hover:-translate-y-1 hover:border-acento hover:shadow-lg"
              >
                <span className="inline-flex size-18 items-center justify-center rounded-2xl bg-marca-suave text-marca-fuerte transition-transform duration-300 group-hover:scale-110">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="size-10">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <p className="cifra text-2xl font-medium text-oscuro decoration-acento decoration-2 underline-offset-4 group-hover:underline">
                  {cfg.contacto.telefonoPrincipal}
                </p>
              </a>

              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Ver ${cfg.contacto.domicilio} en Google Maps (se abre en una pestaña nueva)`}
                className="group flex flex-col items-center gap-5 rounded-2xl border border-borde bg-superficie p-8 text-center transition-all duration-300 hover:-translate-y-1 hover:border-acento hover:shadow-lg"
              >
                <span className="inline-flex size-18 items-center justify-center rounded-2xl bg-marca-suave text-marca-fuerte transition-transform duration-300 group-hover:scale-110">
                  <IconoUbicacion className="size-10" />
                </span>
                <p className="text-lg leading-snug font-medium text-oscuro decoration-acento decoration-2 underline-offset-4 group-hover:underline md:text-xl">
                  {cfg.contacto.domicilio}
                </p>
              </a>

              <a
                href={`mailto:${cfg.contacto.correoSoporte}`}
                aria-label={`Escribir a ${cfg.contacto.correoSoporte}`}
                className="group flex flex-col items-center gap-5 rounded-2xl border border-borde bg-superficie p-8 text-center transition-all duration-300 hover:-translate-y-1 hover:border-acento hover:shadow-lg"
              >
                <span className="inline-flex size-18 items-center justify-center rounded-2xl bg-marca-suave text-marca-fuerte transition-transform duration-300 group-hover:scale-110">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true" className="size-10">
                    <rect width="20" height="16" x="2" y="4" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <p className="break-all text-lg font-medium text-oscuro decoration-acento decoration-2 underline-offset-4 group-hover:underline md:text-xl">
                  {cfg.contacto.correoSoporte}
                </p>
              </a>
            </div>

            <div className="text-center text-oscuro">
              <p className="text-2xl font-normal sm:text-4xl lg:text-5xl">Horario de atención:</p>
              <p className="mt-2 text-lg font-medium text-tenue sm:text-2xl lg:text-3xl">
                {cfg.contacto.horarioAtencion}
              </p>
            </div>
          </div>
        </section>
      </main>
    )
  }

  // Vista autenticada de cliente: tickets ligados a su expediente (armonizada al estilo PortalShell)
  const ctx = await contextoDe(sesion.actor)
  const [misTickets, misLotes] = await Promise.all([listarMisTicketsSoporte(ctx), listarMisLotesPortal(ctx)])
  let loteExtraDisponible: { loteId: number; clave: string; desarrolloNombre: string } | null = null
  if (loteIdInicial && !misLotes.some((l) => String(l.loteId) === loteIdInicial)) {
    loteExtraDisponible = await obtenerLotePublicoDisponible(infra().db, loteIdInicial, new Date())
  }

  return (
    <main className="min-h-[75vh] w-full bg-papel py-10">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-8 rounded-2xl border border-oscuro-suave bg-oscuro p-6 text-sobre-marca shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <SelloSeguridad
                texto={`${cfg.identidad.razonSocial} · Atención patrimonial`}
                className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca"
              />
              <h1 className="text-2xl font-bold tracking-tight uppercase sm:text-3xl">
                Soporte y seguimiento de tickets
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-sobre-marca/85">
                Abre tickets vinculados a tus lotes, revisa respuestas de nuestro equipo y da seguimiento en tiempo real.
              </p>
            </div>
            <Link href="/home" className="btn-ri-dorado px-5 py-2.5 text-xs tracking-wider uppercase">
              <span>Volver a mi resumen</span>
              <IconoFlecha className="size-3.5" />
            </Link>
          </div>
        </div>

        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <div className="space-y-5">
            <div className="overflow-hidden rounded-2xl border border-borde bg-superficie sombra-tarjeta">
              <img
                src={imgs['contacto-conversacion'].src}
                alt="Atención personalizada Ruiz Inmobiliaria"
                className="aspect-[16/10] w-full object-cover"
              />
              <div className="grid gap-3 p-5 text-sm">
                <div className="flex items-start gap-2.5 text-texto">
                  <IconoUbicacion className="mt-0.5 size-4 shrink-0 text-marca-fuerte" />
                  <span>{cfg.contacto.domicilio}</span>
                </div>
                <div className="flex items-center gap-2.5 text-texto">
                  <IconoSoporte className="size-4 shrink-0 text-marca-fuerte" />
                  <span>Teléfono directo: {cfg.contacto.telefonoPrincipal}</span>
                </div>
                <p className="text-xs text-tenue">{cfg.contacto.horarioAtencion}</p>
                {primerDesarrollo ? (
                  <div className="border-t border-borde pt-3 text-xs text-tenue">
                    Desde {primerDesarrollo.nombre}: apartados desde{' '}
                    <strong className="cifra text-texto">{formatearMxn(primerDesarrollo.montoApartadoCentavos)}</strong>.{' '}
                    <Link
                      href="/desarrollos"
                      className="inline-flex items-center gap-1 font-semibold text-marca-fuerte underline-offset-4 hover:underline"
                    >
                      Ver proyectos <IconoFlecha className="size-3" />
                    </Link>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <Tarjeta className="rounded-2xl p-6 sm:p-8">
            <h2 className="mb-1 text-lg font-semibold text-oscuro">Abrir ticket de seguimiento</h2>
            <p className="mb-5 text-xs text-tenue">
              Tu solicitud quedará ligada a tu expediente y podrás consultar respuestas debajo.
            </p>
            <FormularioAccion accion={crearTicketPortalAccion} textoBoton="Crear ticket" textoEnviando="Enviando…" limpiarAlTerminar>
              <div className="grid gap-1.5">
                <label htmlFor="tk_lote" className="text-sm font-medium">
                  Lote relacionado (opcional)
                </label>
                <Seleccion id="tk_lote" name="loteId" defaultValue={loteIdInicial}>
                  <option value="">Consulta general</option>
                  {misLotes.map((l) => (
                    <option key={l.ventaId} value={String(l.loteId)}>
                      {l.desarrolloNombre} · {l.loteClave}
                    </option>
                  ))}
                  {loteExtraDisponible ? (
                    <option value={String(loteExtraDisponible.loteId)}>
                      {loteExtraDisponible.desarrolloNombre} · {loteExtraDisponible.clave} (disponible para cotizar/apartar)
                    </option>
                  ) : null}
                </Seleccion>
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="tk_categoria" className="text-sm font-medium">
                  Categoría
                </label>
                <Seleccion id="tk_categoria" name="categoria" defaultValue={loteIdInicial ? 'lote' : 'pagos'}>
                  <option value="pagos">Pagos y estado de cuenta</option>
                  <option value="escrituracion">Contrato y escrituración</option>
                  <option value="lote">Información de lote / plano</option>
                  <option value="portal">Acceso al portal</option>
                  <option value="otro">Otro asunto</option>
                </Seleccion>
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="tk_asunto" className="text-sm font-medium">
                  Asunto
                </label>
                <input
                  id="tk_asunto"
                  name="asunto"
                  minLength={3}
                  maxLength={160}
                  defaultValue={asuntoInicial}
                  required
                  className="h-10 w-full rounded-xl border border-borde-control bg-superficie px-3 text-sm text-texto transition-colors focus:border-acento focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
                />
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="tk_mensaje" className="text-sm font-medium">
                  Detalle de tu solicitud
                </label>
                <textarea
                  id="tk_mensaje"
                  name="mensaje"
                  rows={4}
                  minLength={10}
                  maxLength={2000}
                  defaultValue={planInicial}
                  required
                  className="w-full rounded-xl border border-borde-control bg-superficie px-3 py-2 text-sm text-texto transition-colors focus:border-acento focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
                />
              </div>
            </FormularioAccion>
          </Tarjeta>
        </div>

        <section className="mt-10 grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold text-oscuro">Mis tickets de seguimiento ({misTickets.length})</h2>
            <p className="text-xs text-tenue">Historial sincronizado con atención a clientes</p>
          </div>
          {misTickets.length === 0 ? (
            <Tarjeta className="rounded-2xl">
              <p className="text-sm text-tenue">Aún no tienes tickets registrados. Usa el formulario superior para abrir uno.</p>
            </Tarjeta>
          ) : (
            <div className="grid gap-4">
              {misTickets.map((tk) => (
                <Tarjeta key={tk.id} className="grid gap-4 rounded-2xl">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-borde pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-tenue">Ticket #{tk.id}</span>
                        <h3 className="font-semibold text-texto">{tk.asunto}</h3>
                      </div>
                      <p className="mt-0.5 text-xs text-tenue">
                        Categoría: <span className="capitalize">{tk.categoria}</span>
                        {tk.loteClave ? ` · ${tk.desarrolloNombre ?? ''} · Lote ${tk.loteClave}` : ''} · Actualizado{' '}
                        {fechaHora.format(tk.updatedAt)}
                      </p>
                    </div>
                    <Insignia tono={TONO_ESTADO[tk.estado]} punto>
                      {ETIQUETA_ESTADO[tk.estado]}
                    </Insignia>
                  </div>

                  <div className="grid gap-2.5">
                    {tk.mensajes.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl border p-3 text-sm ${
                          m.autorTipo === 'staff' ? 'border-acento/40 bg-marca-suave/60' : 'border-borde bg-papel/80'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2 text-xs text-tenue">
                          <strong className="text-texto">{m.autorNombre}</strong>
                          <span>{fechaHora.format(m.createdAt)}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-texto">{m.cuerpo}</p>
                      </div>
                    ))}
                  </div>

                  {tk.estado !== 'cerrado' ? (
                    <FormularioAccion accion={responderTicketPortalAccion} textoBoton="Responder" variante="secundario" className="grid gap-2" limpiarAlTerminar>
                      <input type="hidden" name="ticketId" value={tk.id} />
                      <textarea
                        name="mensaje"
                        rows={2}
                        minLength={2}
                        maxLength={2000}
                        required
                        aria-label={`Seguimiento o respuesta para el ticket #${tk.id}`}
                        placeholder="Escribe un seguimiento o respuesta…"
                        className="w-full rounded-xl border border-borde-control bg-superficie px-3 py-2 text-sm text-texto focus:border-acento focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-marca-fuerte"
                      />
                    </FormularioAccion>
                  ) : null}
                </Tarjeta>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
