import { puede } from '@ruiz/auth'
import { hoyMx } from '@ruiz/dominio'
import {
  infra,
  listarBloquesAdmin,
  listarHistorialConfiguracion,
  listarMediosPublicos,
  listarNoticiasAdmin,
  listarVersionesAvisoPrivacidad,
  obtenerAvisoPrivacidadVigente,
  obtenerConfiguracionAdmin,
} from '@ruiz/operaciones'
import { Alerta, AreaTexto, Campo, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  alternarBloquePortalAccion,
  archivarMedioPublicoAccion,
  cambiarEstadoNoticiaAccion,
  guardarBloquePortalAccion,
  guardarConfigContactoAccion,
  guardarConfigCorreosAccion,
  guardarConfigFinanciamientoAccion,
  guardarConfigIdentidadAccion,
  guardarConfigNosotrosAccion,
  guardarConfigPoliticaFinancieraAccion,
  guardarConfigPortadaAccion,
  guardarNoticiaPortalAccion,
  publicarAvisoPrivacidadAccion,
  restaurarConfigAccion,
  subirMedioPublicoAccion,
} from '@/acciones/configuracion'
import { DiffAuditoria } from '@/componentes/diff-auditoria'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { SLOTS_IMAGENES_ADMIN } from '@/lib/slots-sitio'
import { contextoDe, requerirStaff } from '@/servidor/auth'

type PestanaConfig =
  | 'identidad'
  | 'portada'
  | 'imagenes'
  | 'noticias'
  | 'bloques'
  | 'medios'
  | 'privacidad'
  | 'correos'
  | 'politicas'
  | 'historial'

const fechaHora = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Mexico_City' })

export default async function PaginaConfiguracion({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const { actor } = await requerirStaff()
  const puedeSistema = puede(actor, 'gestionar_configuracion_sistema')
  const puedeContenido = puede(actor, 'gestionar_contenido_portal')
  if (!puedeSistema && !puedeContenido) notFound()

  const sp = await searchParams
  const ctx = await contextoDe(actor)
  const { config } = await obtenerConfiguracionAdmin(ctx)

  const pestanas: { id: PestanaConfig; etiqueta: string; visible: boolean }[] = [
    { id: 'identidad', etiqueta: 'Identidad y contacto', visible: puedeSistema },
    { id: 'portada', etiqueta: 'Portada, Nosotros y Financiamiento', visible: puedeContenido },
    { id: 'imagenes', etiqueta: 'Imágenes del sitio', visible: puedeContenido },
    { id: 'noticias', etiqueta: 'Noticias', visible: puedeContenido },
    { id: 'bloques', etiqueta: 'Banners, FAQs y Etapas', visible: puedeContenido },
    { id: 'medios', etiqueta: 'Biblioteca de medios', visible: puedeContenido },
    { id: 'privacidad', etiqueta: 'Aviso de privacidad', visible: puedeSistema },
    { id: 'correos', etiqueta: 'Plantillas de correo', visible: puedeSistema },
    { id: 'politicas', etiqueta: 'Políticas financieras', visible: puedeSistema },
    { id: 'historial', etiqueta: 'Historial y rollback', visible: puedeSistema },
  ]

  const visibles = pestanas.filter((p) => p.visible)
  const tabSolicitada = sp.tab as PestanaConfig | undefined
  const tab: PestanaConfig = visibles.some((v) => v.id === tabSolicitada) ? tabSolicitada! : visibles[0]!.id

  const [noticias, bloques, mediosSitio, avisoVigente, versionesAviso, historial] = await Promise.all([
    tab === 'noticias' ? listarNoticiasAdmin(ctx) : Promise.resolve([]),
    tab === 'bloques' || tab === 'imagenes' ? listarBloquesAdmin(ctx) : Promise.resolve([]),
    tab === 'medios' || tab === 'identidad' || tab === 'noticias' || tab === 'bloques' || tab === 'imagenes'
      ? listarMediosPublicos(ctx)
      : Promise.resolve([]),
    tab === 'privacidad' ? obtenerAvisoPrivacidadVigente(ctx.db, infra().env.AVISO_PRIVACIDAD_VERSION) : Promise.resolve(null),
    tab === 'privacidad' ? listarVersionesAvisoPrivacidad(ctx) : Promise.resolve([]),
    tab === 'historial' ? listarHistorialConfiguracion(ctx, { limite: 60 }) : Promise.resolve([]),
  ])

  const hoy = hoyMx(ctx.ahora)

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta="Gobierno y personalización"
        titulo="Configuración del sistema y CMS del portal"
        subtitulo="Personaliza identidad, contacto, contenido editorial, medios públicos, avisos legales y políticas comerciales con validación estricta, RBAC y bitácora inmutable."
      />

      <nav aria-label="Secciones de configuración" className="flex flex-wrap gap-1.5 border-b border-borde pb-2">
        {visibles.map((p) => (
          <Link
            key={p.id}
            href={`/configuracion?tab=${p.id}`}
            className={`rounded-xl border px-3.5 py-2 text-xs font-semibold tracking-wider uppercase transition-colors ${
              tab === p.id ? 'border-oscuro bg-oscuro text-acento shadow-xs' : 'border-borde bg-superficie text-texto hover:border-acento'
            }`}
          >
            {p.etiqueta}
          </Link>
        ))}
      </nav>

      {/* 1. IDENTIDAD Y CONTACTO */}
      {tab === 'identidad' && puedeSistema ? (
        <div className="grid gap-6">
          <Tarjeta>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold">Identidad institucional</h2>
              <Insignia tono="neutro">v{config.versiones.identidad}</Insignia>
            </div>
            <p className="mb-4 text-xs text-tenue">
              Se refleja automáticamente en el portal público, pie de página, PDFs (estados de cuenta, recibos, cotizaciones) y plantillas de contrato por defecto.
            </p>
            <FormularioAccion accion={guardarConfigIdentidadAccion} textoBoton="Guardar identidad" className="grid gap-4 sm:grid-cols-2">
              <Campo etiqueta="Nombre comercial" htmlFor="id_nombre">
                <Entrada id="id_nombre" name="nombreComercial" required defaultValue={config.identidad.nombreComercial} />
              </Campo>
              <Campo etiqueta="Razón social" htmlFor="id_razon">
                <Entrada id="id_razon" name="razonSocial" required defaultValue={config.identidad.razonSocial} />
              </Campo>
              <div className="sm:col-span-2">
                <Campo etiqueta="Eslogan" htmlFor="id_eslogan">
                  <Entrada id="id_eslogan" name="eslogan" required defaultValue={config.identidad.eslogan} />
                </Campo>
              </div>
              <div className="sm:col-span-2">
                <Campo etiqueta="Descripción corta" htmlFor="id_desc">
                  <AreaTexto id="id_desc" name="descripcionCorta" rows={2} required defaultValue={config.identidad.descripcionCorta} />
                </Campo>
              </div>
              <Campo etiqueta="Logo subido en Biblioteca de medios (opcional)" htmlFor="id_logo_medio">
                <Seleccion id="id_logo_medio" name="logoMedioId" defaultValue={config.identidad.logoMedioId ? String(config.identidad.logoMedioId) : ''}>
                  <option value="">Usar logotipo predeterminado</option>
                  {mediosSitio
                    .filter((m) => m.entidad === 'sitio')
                    .map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        #{m.id} · {m.titulo ?? m.nombreOriginal}
                      </option>
                    ))}
                </Seleccion>
              </Campo>
              <Campo etiqueta="Ruta logotipo fallback" htmlFor="id_logo_fb">
                <Entrada id="id_logo_fb" name="logoFallback" required defaultValue={config.identidad.logoFallback} />
              </Campo>
              <div className="sm:col-span-2">
                <Campo etiqueta="Motivo del cambio (obligatorio)" htmlFor="id_motivo">
                  <Entrada id="id_motivo" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Actualización de nombre comercial / imagen" />
                </Campo>
              </div>
            </FormularioAccion>
          </Tarjeta>

          <Tarjeta>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold">Datos de contacto y oficina</h2>
              <Insignia tono="neutro">v{config.versiones.contacto}</Insignia>
            </div>
            <FormularioAccion accion={guardarConfigContactoAccion} textoBoton="Guardar contacto" className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Campo etiqueta="Domicilio completo" htmlFor="ct_dom">
                  <Entrada id="ct_dom" name="domicilio" required defaultValue={config.contacto.domicilio} />
                </Campo>
              </div>
              <Campo etiqueta="Ciudad y estado" htmlFor="ct_ciudad">
                <Entrada id="ct_ciudad" name="ciudadEstado" required defaultValue={config.contacto.ciudadEstado} />
              </Campo>
              <Campo etiqueta="Horario de atención" htmlFor="ct_horario">
                <Entrada id="ct_horario" name="horarioAtencion" required defaultValue={config.contacto.horarioAtencion} />
              </Campo>
              <Campo etiqueta="Teléfono principal" htmlFor="ct_tel">
                <Entrada id="ct_tel" name="telefonoPrincipal" required defaultValue={config.contacto.telefonoPrincipal} />
              </Campo>
              <Campo etiqueta="WhatsApp comercial" htmlFor="ct_wa">
                <Entrada id="ct_wa" name="whatsapp" required defaultValue={config.contacto.whatsapp} />
              </Campo>
              <Campo etiqueta="Correo de ventas" htmlFor="ct_email_v">
                <Entrada id="ct_email_v" name="correoVentas" type="email" required defaultValue={config.contacto.correoVentas} />
              </Campo>
              <Campo etiqueta="Correo de soporte" htmlFor="ct_email_s">
                <Entrada id="ct_email_s" name="correoSoporte" type="email" required defaultValue={config.contacto.correoSoporte} />
              </Campo>
              <Campo etiqueta="Correo ARCO / Privacidad" htmlFor="ct_email_a">
                <Entrada id="ct_email_a" name="correoArco" type="email" required defaultValue={config.contacto.correoArco} />
              </Campo>
              <Campo etiqueta="Enlace Google Maps (https opcional)" htmlFor="ct_maps">
                <Entrada id="ct_maps" name="mapsUrl" type="url" defaultValue={config.contacto.mapsUrl ?? ''} />
              </Campo>
              <div className="sm:col-span-2">
                <Campo etiqueta="Redes sociales (formato: Nombre | https://..., una por línea)" htmlFor="ct_redes">
                  <AreaTexto
                    id="ct_redes"
                    name="redesSociales"
                    rows={3}
                    defaultValue={config.contacto.redesSociales.map((r) => `${r.nombre} | ${r.url}`).join('\n')}
                  />
                </Campo>
              </div>
              <div className="sm:col-span-2">
                <Campo etiqueta="Motivo del cambio (obligatorio)" htmlFor="ct_motivo">
                  <Entrada id="ct_motivo" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Cambio de teléfono y horario de atención" />
                </Campo>
              </div>
            </FormularioAccion>
          </Tarjeta>
        </div>
      ) : null}

      {/* 2. PORTADA, NOSOTROS Y FINANCIAMIENTO */}
      {tab === 'portada' && puedeContenido ? (
        <div className="grid gap-6">
          <Tarjeta>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold">Portada del portal</h2>
              <Insignia tono="neutro">v{config.versiones.portada}</Insignia>
            </div>
            <FormularioAccion accion={guardarConfigPortadaAccion} textoBoton="Guardar portada" className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Campo etiqueta="Titular principal (Hero)" htmlFor="po_titulo">
                  <Entrada id="po_titulo" name="tituloHero" required defaultValue={config.portada.tituloHero} />
                </Campo>
              </div>
              <div className="sm:col-span-2">
                <Campo etiqueta="Subtítulo del Hero" htmlFor="po_sub">
                  <AreaTexto id="po_sub" name="subtituloHero" rows={2} required defaultValue={config.portada.subtituloHero} />
                </Campo>
              </div>
              <Campo etiqueta="CTA principal (texto)" htmlFor="po_cta1">
                <Entrada id="po_cta1" name="ctaPrincipalTexto" required defaultValue={config.portada.ctaPrincipalTexto} />
              </Campo>
              <Campo etiqueta="CTA principal (ruta /... o https://...)" htmlFor="po_cta1u">
                <Entrada id="po_cta1u" name="ctaPrincipalUrl" required defaultValue={config.portada.ctaPrincipalUrl} />
              </Campo>
              <Campo etiqueta="CTA secundario (texto)" htmlFor="po_cta2">
                <Entrada id="po_cta2" name="ctaSecundarioTexto" required defaultValue={config.portada.ctaSecundarioTexto} />
              </Campo>
              <Campo etiqueta="CTA secundario (ruta)" htmlFor="po_cta2u">
                <Entrada id="po_cta2u" name="ctaSecundarioUrl" required defaultValue={config.portada.ctaSecundarioUrl} />
              </Campo>
              <div className="flex flex-wrap gap-6 sm:col-span-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" name="mostrarBanners" value="si" defaultChecked={config.portada.mostrarBanners} className="size-4 accent-marca" />
                  <span>Mostrar carrusel de banners</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" name="mostrarNoticias" value="si" defaultChecked={config.portada.mostrarNoticias} className="size-4 accent-marca" />
                  <span>Mostrar bloque de noticias</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" name="mostrarEtapasConsolidadas" value="si" defaultChecked={config.portada.mostrarEtapasConsolidadas} className="size-4 accent-marca" />
                  <span>Mostrar etapas consolidadas</span>
                </label>
              </div>
              <div className="sm:col-span-2">
                <Campo etiqueta="Motivo del cambio (obligatorio)" htmlFor="po_motivo">
                  <Entrada id="po_motivo" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Campaña comercial de temporada" />
                </Campo>
              </div>
            </FormularioAccion>
          </Tarjeta>

          <Tarjeta>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold">Página «Nosotros»</h2>
              <Insignia tono="neutro">v{config.versiones.nosotros}</Insignia>
            </div>
            <FormularioAccion accion={guardarConfigNosotrosAccion} textoBoton="Guardar Nosotros" className="grid gap-4">
              <Campo etiqueta="Título institucional" htmlFor="no_tit">
                <Entrada id="no_tit" name="titulo" required defaultValue={config.nosotros.titulo} />
              </Campo>
              <Campo etiqueta="Introducción" htmlFor="no_intro">
                <AreaTexto id="no_intro" name="intro" rows={3} required defaultValue={config.nosotros.intro} />
              </Campo>
              <div className="grid gap-4 sm:grid-cols-2">
                <Campo etiqueta="Misión" htmlFor="no_mis">
                  <AreaTexto id="no_mis" name="mision" rows={3} required defaultValue={config.nosotros.mision} />
                </Campo>
                <Campo etiqueta="Visión" htmlFor="no_vis">
                  <AreaTexto id="no_vis" name="vision" rows={3} required defaultValue={config.nosotros.vision} />
                </Campo>
              </div>
              <Campo etiqueta="Valores (uno por línea)" htmlFor="no_val">
                <AreaTexto id="no_val" name="valores" rows={4} required defaultValue={config.nosotros.valores.join('\n')} />
              </Campo>
              <Campo etiqueta="Indicadores destacados (formato: Valor | Etiqueta, uno por línea)" htmlFor="no_est">
                <AreaTexto
                  id="no_est"
                  name="estadisticas"
                  rows={4}
                  defaultValue={config.nosotros.estadisticas.map((e) => `${e.valor} | ${e.etiqueta}`).join('\n')}
                />
              </Campo>
              <Campo etiqueta="Motivo del cambio (obligatorio)" htmlFor="no_mot">
                <Entrada id="no_mot" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Actualización institucional" />
              </Campo>
            </FormularioAccion>
          </Tarjeta>

          <Tarjeta>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold">Página «Financiamiento»</h2>
              <Insignia tono="neutro">v{config.versiones.financiamiento}</Insignia>
            </div>
            <FormularioAccion accion={guardarConfigFinanciamientoAccion} textoBoton="Guardar Financiamiento" className="grid gap-4">
              <Campo etiqueta="Título" htmlFor="fi_tit">
                <Entrada id="fi_tit" name="titulo" required defaultValue={config.financiamiento.titulo} />
              </Campo>
              <Campo etiqueta="Subtítulo" htmlFor="fi_sub">
                <AreaTexto id="fi_sub" name="subtitulo" rows={2} required defaultValue={config.financiamiento.subtitulo} />
              </Campo>
              <Campo etiqueta="Nota legal del simulador" htmlFor="fi_nota">
                <AreaTexto id="fi_nota" name="notaLegal" rows={2} required defaultValue={config.financiamiento.notaLegal} />
              </Campo>
              <Campo etiqueta="Requisitos (uno por línea)" htmlFor="fi_req">
                <AreaTexto id="fi_req" name="requisitos" rows={4} required defaultValue={config.financiamiento.requisitos.join('\n')} />
              </Campo>
              <Campo etiqueta="Pasos del proceso (formato: Título | Detalle, uno por línea)" htmlFor="fi_pasos">
                <AreaTexto
                  id="fi_pasos"
                  name="pasos"
                  rows={4}
                  required
                  defaultValue={config.financiamiento.pasos.map((p) => `${p.titulo} | ${p.detalle}`).join('\n')}
                />
              </Campo>
              <Campo etiqueta="Motivo del cambio (obligatorio)" htmlFor="fi_mot">
                <Entrada id="fi_mot" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Ajuste de requisitos de financiamiento" />
              </Campo>
            </FormularioAccion>
          </Tarjeta>
        </div>
      ) : null}

      {/* 3. NOTICIAS DEL PORTAL */}
      {tab === 'noticias' && puedeContenido ? (
        <div className="grid gap-6">
          <Tarjeta>
            <h2 className="mb-1 font-semibold">Publicar o redactar noticia</h2>
            <p className="mb-4 text-xs text-tenue">
              Cuando existan noticias publicadas en base de datos, el portal las mostrará automáticamente en <code>/noticias</code> y portada.
            </p>
            <FormularioAccion accion={guardarNoticiaPortalAccion} textoBoton="Guardar noticia" limpiarAlTerminar className="grid gap-4 sm:grid-cols-2">
              <Campo etiqueta="Slug único (minúsculas y guiones)" htmlFor="not_slug">
                <Entrada id="not_slug" name="slug" required placeholder="avance-obra-etapa-2" />
              </Campo>
              <Campo etiqueta="Categoría" htmlFor="not_cat">
                <Seleccion id="not_cat" name="categoria" defaultValue="Avance de obra">
                  <option value="Avance de obra">Avance de obra</option>
                  <option value="Urbanismo">Urbanismo</option>
                  <option value="Certeza jurídica">Certeza jurídica</option>
                  <option value="Plusvalía">Plusvalía</option>
                </Seleccion>
              </Campo>
              <Campo etiqueta="Medio / fuente" htmlFor="not_med">
                <Entrada id="not_med" name="medio" required defaultValue="Comunicado Ruiz Inmobiliaria" />
              </Campo>
              <Campo etiqueta="Fecha de publicación" htmlFor="not_fecha">
                <Entrada id="not_fecha" name="fechaPublicacion" type="date" required defaultValue={hoy} />
              </Campo>
              <div className="sm:col-span-2">
                <Campo etiqueta="Título" htmlFor="not_tit">
                  <Entrada id="not_tit" name="titulo" required minLength={4} maxLength={180} />
                </Campo>
              </div>
              <div className="sm:col-span-2">
                <Campo etiqueta="Resumen breve" htmlFor="not_res">
                  <AreaTexto id="not_res" name="resumen" rows={2} required minLength={10} maxLength={500} />
                </Campo>
              </div>
              <div className="sm:col-span-2">
                <Campo etiqueta="Contenido (un párrafo por línea)" htmlFor="not_cont">
                  <AreaTexto id="not_cont" name="contenido" rows={5} required />
                </Campo>
              </div>
              <Campo etiqueta="Imagen desde biblioteca (opcional)" htmlFor="not_medio_id">
                <Seleccion id="not_medio_id" name="medioId" defaultValue="">
                  <option value="">Usar imagen fallback</option>
                  {mediosSitio.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      #{m.id} ({m.entidad}) · {m.titulo ?? m.nombreOriginal}
                    </option>
                  ))}
                </Seleccion>
              </Campo>
              <Campo etiqueta="Imagen fallback (/imagenes/...)" htmlFor="not_img_fb">
                <Entrada id="not_img_fb" name="imagenFallback" defaultValue="/imagenes/noticia-urbanismo-jalisco.jpg" />
              </Campo>
              <Campo etiqueta="Estado inicial" htmlFor="not_est">
                <Seleccion id="not_est" name="estado" defaultValue="publicada">
                  <option value="borrador">Borrador</option>
                  <option value="publicada">Publicada</option>
                  <option value="archivada">Archivada</option>
                </Seleccion>
              </Campo>
              <div className="flex items-end pb-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" name="destacada" value="si" className="size-4 accent-marca" />
                  <span>Destacar al principio</span>
                </label>
              </div>
            </FormularioAccion>
          </Tarjeta>

          <Tarjeta className="grid gap-3">
            <h2 className="font-semibold">Noticias registradas ({noticias.length})</h2>
            {noticias.length === 0 ? (
              <p className="text-sm text-tenue">Aún no hay noticias personalizadas (el portal usa las notas editoriales base).</p>
            ) : (
              <div className="grid gap-3">
                {noticias.map((n) => (
                  <div key={n.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-borde p-3 text-sm">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{n.titulo}</span>
                        <Insignia tono={n.estado === 'publicada' ? 'exito' : 'neutro'}>{n.estado}</Insignia>
                        {n.destacada ? <Insignia tono="marca">Destacada</Insignia> : null}
                      </div>
                      <p className="text-xs text-tenue">
                        {n.fechaPublicacion} · {n.categoria} · /{n.slug}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {n.estado !== 'publicada' ? (
                        <FormularioAccion accion={cambiarEstadoNoticiaAccion} textoBoton="Publicar" variante="secundario">
                          <input type="hidden" name="id" value={n.id} />
                          <input type="hidden" name="estado" value="publicada" />
                        </FormularioAccion>
                      ) : null}
                      {n.estado !== 'archivada' ? (
                        <FormularioAccion accion={cambiarEstadoNoticiaAccion} textoBoton="Archivar" variante="secundario">
                          <input type="hidden" name="id" value={n.id} />
                          <input type="hidden" name="estado" value="archivada" />
                        </FormularioAccion>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Tarjeta>
        </div>
      ) : null}

      {/* 4. BLOQUES ESTRUCTURADOS (BANNERS, FAQS, ETAPAS) */}
      {tab === 'bloques' && puedeContenido ? (
        <div className="grid gap-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Tarjeta>
              <h2 className="mb-3 font-semibold">Nuevo Banner promocional</h2>
              <FormularioAccion accion={guardarBloquePortalAccion} textoBoton="Guardar banner" limpiarAlTerminar className="grid gap-3">
                <input type="hidden" name="tipo" value="banner" />
                <Campo etiqueta="Clave única" htmlFor="bn_clave">
                  <Entrada id="bn_clave" name="clave" required placeholder="promo-fin-anio" />
                </Campo>
                <Campo etiqueta="Etiqueta superior" htmlFor="bn_etq">
                  <Entrada id="bn_etq" name="etiqueta" required placeholder="PROMOCIÓN VIGENTE" />
                </Campo>
                <Campo etiqueta="Título" htmlFor="bn_tit">
                  <Entrada id="bn_tit" name="titulo" required />
                </Campo>
                <Campo etiqueta="Detalle" htmlFor="bn_det">
                  <AreaTexto id="bn_det" name="detalle" rows={2} required />
                </Campo>
                <div className="grid grid-cols-2 gap-3">
                  <Campo etiqueta="Texto botón" htmlFor="bn_cta">
                    <Entrada id="bn_cta" name="ctaTexto" required defaultValue="Explorar desarrollos" />
                  </Campo>
                  <Campo etiqueta="Enlace (/... o https://)" htmlFor="bn_href">
                    <Entrada id="bn_href" name="ctaHref" required defaultValue="/desarrollos" />
                  </Campo>
                </div>
                <Campo etiqueta="Imagen fallback (/imagenes/...)" htmlFor="bn_img">
                  <Entrada id="bn_img" name="imagenFallback" defaultValue="/imagenes/banner-inversion-patrimonio.jpg" />
                </Campo>
              </FormularioAccion>
            </Tarjeta>

            <Tarjeta>
              <h2 className="mb-3 font-semibold">Nueva Pregunta Frecuente (FAQ)</h2>
              <FormularioAccion accion={guardarBloquePortalAccion} textoBoton="Guardar FAQ" limpiarAlTerminar className="grid gap-3">
                <input type="hidden" name="tipo" value="faq" />
                <div className="grid grid-cols-2 gap-3">
                  <Campo etiqueta="Clave única" htmlFor="fq_clave">
                    <Entrada id="fq_clave" name="clave" required placeholder="faq-apartado" />
                  </Campo>
                  <Campo etiqueta="Orden" htmlFor="fq_ord">
                    <Entrada id="fq_ord" name="orden" type="number" min={0} defaultValue={0} />
                  </Campo>
                </div>
                <Campo etiqueta="Pregunta" htmlFor="fq_preg">
                  <Entrada id="fq_preg" name="pregunta" required />
                </Campo>
                <Campo etiqueta="Respuesta" htmlFor="fq_resp">
                  <AreaTexto id="fq_resp" name="respuesta" rows={4} required />
                </Campo>
              </FormularioAccion>
            </Tarjeta>
          </div>

          <Tarjeta className="grid gap-3">
            <h2 className="font-semibold">Bloques registrados ({bloques.length})</h2>
            {bloques.length === 0 ? (
              <p className="text-sm text-tenue">Sin bloques personalizados (el portal muestra banners y preguntas frecuentes base).</p>
            ) : (
              <div className="grid gap-2.5 text-sm">
                {bloques.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-borde p-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Insignia tono="marca">{b.tipo}</Insignia>
                        <span className="font-mono font-semibold">{b.clave}</span>
                        <Insignia tono={b.activo ? 'exito' : 'neutro'}>{b.activo ? 'Activo' : 'Archivado'}</Insignia>
                      </div>
                      <p className="mt-1 text-xs text-tenue">
                        {String(b.datos.titulo ?? b.datos.pregunta ?? b.datos.nombre ?? '')}
                      </p>
                    </div>
                    <FormularioAccion accion={alternarBloquePortalAccion} textoBoton={b.activo ? 'Archivar' : 'Activar'} variante="secundario">
                      <input type="hidden" name="id" value={b.id} />
                      <input type="hidden" name="activo" value={b.activo ? 'no' : 'si'} />
                    </FormularioAccion>
                  </div>
                ))}
              </div>
            )}
          </Tarjeta>
        </div>
      ) : null}

      {/* 5. BIBLIOTECA DE MEDIOS PÚBLICOS */}
      {tab === 'imagenes' && puedeContenido ? (
        <div className="grid gap-6">
          <Alerta tono="aviso">
            Cambia cualquier fotografía del sitio público (portadas, galería de Proyectos, Alianzas, Conoce RI, Cert RI y Contacto) eligiendo una imagen subida en <strong>Biblioteca de medios</strong>. Si deseas cambiar las fotos de un desarrollo específico, entra a <strong>Desarrollos → Editorial</strong>.
          </Alerta>

          <Tarjeta>
            <h2 className="mb-1 font-semibold">Subir foto rápida para el sitio</h2>
            <p className="mb-4 text-xs text-tenue">
              Sube una imagen JPEG, PNG o WEBP (máx. 5 MB, limpia EXIF automáticamente) y luego asígnala a cualquier ranura de abajo.
            </p>
            <FormularioAccion accion={subirMedioPublicoAccion} textoBoton="Subir imagen" textoEnviando="Saneando…" limpiarAlTerminar className="grid gap-4 sm:grid-cols-3">
              <input type="hidden" name="entidad" value="sitio" />
              <input type="hidden" name="rol" value="hero" />
              <input type="hidden" name="orden" value="0" />
              <Campo etiqueta="Archivo" htmlFor="img_rapida_arch">
                <Entrada id="img_rapida_arch" name="archivo" type="file" accept="image/jpeg,image/png,image/webp" required className="py-1.5" />
              </Campo>
              <Campo etiqueta="Título identificador" htmlFor="img_rapida_tit">
                <Entrada id="img_rapida_tit" name="titulo" placeholder="Ej. Portada nueva 2027" maxLength={140} />
              </Campo>
              <Campo etiqueta="Texto alternativo (alt)" htmlFor="img_rapida_alt">
                <Entrada id="img_rapida_alt" name="altText" required minLength={3} maxLength={200} placeholder="Descripción breve de la foto" />
              </Campo>
            </FormularioAccion>
          </Tarjeta>

          <Tarjeta className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Ranuras fotográficas del sitio público ({SLOTS_IMAGENES_ADMIN.length})</h2>
              <span className="text-xs text-tenue">Las ranuras sin sobrescribir muestran la foto original aprobada de webRi.</span>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {SLOTS_IMAGENES_ADMIN.map((slot, idx) => {
                const existente = bloques.find((b) => b.tipo === 'hero_slide' && b.clave === slot.clave)
                const personalizada = Boolean(existente && existente.activo && existente.medioId)
                const medioActivo = personalizada ? mediosSitio.find((m) => m.id === existente?.medioId) : null

                return (
                  <div key={slot.clave} className="grid gap-3 rounded-tarjeta border border-borde bg-papel/50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Insignia tono="marca">{slot.pagina}</Insignia>
                          <Insignia tono={personalizada ? 'exito' : 'neutro'}>
                            {personalizada ? `Personalizada (#${existente?.medioId})` : 'Original webRi'}
                          </Insignia>
                        </div>
                        <h3 className="mt-1.5 text-sm font-semibold text-texto">{slot.titulo}</h3>
                        <p className="font-mono text-xs text-tenue">{slot.clave}</p>
                      </div>
                      {medioActivo ? (
                        <img src={medioActivo.url} alt={medioActivo.altText} className="h-14 w-22 rounded-control border border-borde object-cover" />
                      ) : null}
                    </div>

                    <FormularioAccion accion={guardarBloquePortalAccion} textoBoton="Guardar foto" className="grid gap-2.5">
                      {existente ? <input type="hidden" name="id" value={existente.id} /> : null}
                      <input type="hidden" name="tipo" value="hero_slide" />
                      <input type="hidden" name="clave" value={slot.clave} />
                      <input type="hidden" name="orden" value={idx} />
                      <input type="hidden" name="activo" value="si" />
                      <input type="hidden" name="subtitulo" value={`Ranura ${slot.pagina} · ${slot.clave}`} />

                      <Campo etiqueta="Elegir imagen de Biblioteca de medios" htmlFor={`slot_med_${slot.clave}`}>
                        <Seleccion
                          id={`slot_med_${slot.clave}`}
                          name="medioId"
                          required
                          defaultValue={existente?.medioId ? String(existente.medioId) : ''}
                        >
                          <option value="">Selecciona una imagen subida…</option>
                          {mediosSitio.map((m) => (
                            <option key={m.id} value={String(m.id)}>
                              #{m.id} · {m.titulo ?? m.nombreOriginal} ({m.entidad})
                            </option>
                          ))}
                        </Seleccion>
                      </Campo>

                      <Campo etiqueta="Texto alternativo (alt)" htmlFor={`slot_alt_${slot.clave}`}>
                        <Entrada
                          id={`slot_alt_${slot.clave}`}
                          name="titulo"
                          required
                          minLength={3}
                          maxLength={180}
                          defaultValue={
                            typeof existente?.datos.titulo === 'string' && existente.datos.titulo.trim()
                              ? existente.datos.titulo
                              : slot.altDefault
                          }
                        />
                      </Campo>
                    </FormularioAccion>

                    {personalizada && existente ? (
                      <FormularioAccion accion={alternarBloquePortalAccion} textoBoton="Restaurar original webRi" variante="secundario">
                        <input type="hidden" name="id" value={existente.id} />
                        <input type="hidden" name="activo" value="no" />
                      </FormularioAccion>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </Tarjeta>
        </div>
      ) : null}

      {tab === 'medios' && puedeContenido ? (
        <div className="grid gap-6">
          <Tarjeta>
            <h2 className="mb-1 font-semibold">Subir imagen a la biblioteca pública</h2>
            <p className="mb-4 text-xs text-tenue">
              JPEG, PNG o WEBP hasta 5 MB. Elimina EXIF/GPS automáticamente, verifica magic bytes y firma SHA-256 sin tocar la tabla privada de expedientes.
            </p>
            <FormularioAccion accion={subirMedioPublicoAccion} textoBoton="Subir imagen" textoEnviando="Saneando…" limpiarAlTerminar className="grid gap-4 sm:grid-cols-3">
              <Campo etiqueta="Sección" htmlFor="lib_ent">
                <Seleccion id="lib_ent" name="entidad" defaultValue="sitio">
                  <option value="sitio">Sitio / Logotipos</option>
                  <option value="banner">Banner promocional</option>
                  <option value="noticia">Noticia</option>
                  <option value="etapa">Etapa consolidada</option>
                  <option value="tipologia">Tipología</option>
                </Seleccion>
              </Campo>
              <Campo etiqueta="Rol" htmlFor="lib_rol">
                <Seleccion id="lib_rol" name="rol" defaultValue="portada">
                  <option value="portada">Portada</option>
                  <option value="logo">Logotipo</option>
                  <option value="galeria">Galería</option>
                  <option value="hero">Hero</option>
                </Seleccion>
              </Campo>
              <Campo etiqueta="Archivo" htmlFor="lib_arch">
                <Entrada id="lib_arch" name="archivo" type="file" accept="image/jpeg,image/png,image/webp" required className="py-1.5" />
              </Campo>
              <Campo etiqueta="Texto alternativo (alt)" htmlFor="lib_alt">
                <Entrada id="lib_alt" name="altText" required minLength={3} maxLength={200} />
              </Campo>
              <Campo etiqueta="Título" htmlFor="lib_tit">
                <Entrada id="lib_tit" name="titulo" maxLength={140} />
              </Campo>
              <Campo etiqueta="Orden" htmlFor="lib_ord">
                <Entrada id="lib_ord" name="orden" type="number" min={0} defaultValue={0} />
              </Campo>
            </FormularioAccion>
          </Tarjeta>

          <Tarjeta>
            <h2 className="mb-3 font-semibold">Imágenes públicas activas ({mediosSitio.length})</h2>
            {mediosSitio.length === 0 ? (
              <p className="text-sm text-tenue">Aún no se han subido imágenes a la biblioteca pública.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {mediosSitio.map((m) => (
                  <div key={m.id} className="grid gap-2 rounded-control border border-borde p-3 text-xs">
                    <img src={m.url} alt={m.altText} className="h-32 w-full rounded-xs object-cover" />
                    <div className="flex items-center justify-between">
                      <Insignia tono="marca">{m.entidad} · {m.rol}</Insignia>
                      <span className="font-mono text-tenue">#{m.id}</span>
                    </div>
                    <p className="font-medium text-texto">{m.titulo ?? m.nombreOriginal}</p>
                    <p className="font-mono text-[11px] text-tenue">{m.url}</p>
                    <FormularioAccion accion={archivarMedioPublicoAccion} textoBoton="Archivar" variante="secundario">
                      <input type="hidden" name="medioId" value={m.id} />
                    </FormularioAccion>
                  </div>
                ))}
              </div>
            )}
          </Tarjeta>
        </div>
      ) : null}

      {/* 6. AVISO DE PRIVACIDAD VERSIONADO */}
      {tab === 'privacidad' && puedeSistema && avisoVigente ? (
        <div className="grid gap-6">
          <Alerta tono="aviso">
            Cada versión del Aviso de Privacidad es <strong>inmutable en PostgreSQL</strong> (protegida por trigger). Publicar una nueva versión conserva el historial legal intacto y solicita automáticamente el nuevo consentimiento a los clientes del portal.
          </Alerta>

          <Tarjeta>
            <h2 className="mb-1 font-semibold">Publicar nueva versión del Aviso de Privacidad</h2>
            <p className="mb-4 text-xs text-tenue">
              Versión vigente actual: <strong>{avisoVigente.version}</strong>.
            </p>
            <FormularioAccion accion={publicarAvisoPrivacidadAccion} textoBoton="Publicar versión inmutable" className="grid gap-4 sm:grid-cols-2">
              <Campo etiqueta="Código de nueva versión" htmlFor="av_ver">
                <Entrada id="av_ver" name="version" required placeholder="Ej. JU-FO-001 REV 2" />
              </Campo>
              <Campo etiqueta="Correo ARCO" htmlFor="av_correo">
                <Entrada id="av_correo" name="correoArco" type="email" required defaultValue={avisoVigente.correoArco} />
              </Campo>
              <Campo etiqueta="Responsable" htmlFor="av_resp">
                <Entrada id="av_resp" name="responsable" required defaultValue={avisoVigente.responsable} />
              </Campo>
              <Campo etiqueta="Domicilio legal" htmlFor="av_dom">
                <Entrada id="av_dom" name="domicilio" required defaultValue={avisoVigente.domicilio} />
              </Campo>
              <div className="sm:col-span-2">
                <Campo etiqueta="Finalidades primarias (una por línea)" htmlFor="av_fp">
                  <AreaTexto id="av_fp" name="finalidadesPrimarias" rows={5} required defaultValue={avisoVigente.finalidadesPrimarias.join('\n')} />
                </Campo>
              </div>
              <div className="sm:col-span-2">
                <Campo etiqueta="Finalidades secundarias (una por línea)" htmlFor="av_fs">
                  <AreaTexto id="av_fs" name="finalidadesSecundarias" rows={3} defaultValue={avisoVigente.finalidadesSecundarias.join('\n')} />
                </Campo>
              </div>
              <div className="sm:col-span-2">
                <Campo etiqueta="Transferencias y encargados (una por línea)" htmlFor="av_tr">
                  <AreaTexto id="av_tr" name="transferencias" rows={3} defaultValue={avisoVigente.transferencias.join('\n')} />
                </Campo>
              </div>
              <div className="sm:col-span-2">
                <Campo etiqueta="Motivo legal de la actualización (obligatorio)" htmlFor="av_mot">
                  <Entrada id="av_mot" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Actualización de domicilio fiscal y finalidades" />
                </Campo>
              </div>
            </FormularioAccion>
          </Tarjeta>

          <Tarjeta className="grid gap-3">
            <h2 className="font-semibold">Versiones históricas publicadas ({versionesAviso.length})</h2>
            {versionesAviso.length === 0 ? (
              <p className="text-sm text-tenue">
                Usando versión base de código/entorno (<strong>{avisoVigente.version}</strong>). Publica una nueva versión arriba para comenzar el historial en base de datos.
              </p>
            ) : (
              <div className="grid gap-2 text-xs">
                {versionesAviso.map((v) => (
                  <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-borde p-3">
                    <div>
                      <span className="font-semibold text-texto">{v.version}</span> · {v.responsable} · {v.correoArco}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-tenue">{fechaHora.format(v.publicadoAt)}</span>
                      <Insignia tono={v.vigente ? 'exito' : 'neutro'}>{v.vigente ? 'Vigente' : 'Histórica'}</Insignia>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Tarjeta>
        </div>
      ) : null}

      {/* 7. PLANTILLAS DE CORREO */}
      {tab === 'correos' && puedeSistema ? (
        <Tarjeta>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Plantillas de correo transaccional</h2>
            <Insignia tono="neutro">v{config.versiones.correos}</Insignia>
          </div>
          <p className="mb-4 text-xs text-tenue">
            Variables seguras permitidas en texto plano: <code>{'{{cliente_nombre}}'}</code>, <code>{'{{pago_folio}}'}</code>, <code>{'{{desarrollo_nombre}}'}</code>, <code>{'{{lote_clave}}'}</code>, <code>{'{{monto_mxn}}'}</code>, <code>{'{{forma_pago}}'}</code>, <code>{'{{fecha_pago}}'}</code>, <code>{'{{empresa_nombre}}'}</code>, <code>{'{{enlace_activacion}}'}</code>.
          </p>
          <FormularioAccion accion={guardarConfigCorreosAccion} textoBoton="Guardar plantillas de correo" className="grid gap-4">
            <Campo etiqueta="Asunto confirmación de pago" htmlFor="co_ap">
              <Entrada id="co_ap" name="asuntoConfirmacionPago" required defaultValue={config.correos.asuntoConfirmacionPago} />
            </Campo>
            <Campo etiqueta="Cuerpo confirmación de pago" htmlFor="co_cp">
              <AreaTexto id="co_cp" name="cuerpoConfirmacionPago" rows={7} required defaultValue={config.correos.cuerpoConfirmacionPago} />
            </Campo>
            <Campo etiqueta="Asunto invitación al portal" htmlFor="co_ai">
              <Entrada id="co_ai" name="asuntoInvitacionPortal" required defaultValue={config.correos.asuntoInvitacionPortal} />
            </Campo>
            <Campo etiqueta="Cuerpo invitación al portal" htmlFor="co_ci">
              <AreaTexto id="co_ci" name="cuerpoInvitacionPortal" rows={5} required defaultValue={config.correos.cuerpoInvitacionPortal} />
            </Campo>
            <Campo etiqueta="Firma del equipo" htmlFor="co_firma">
              <Entrada id="co_firma" name="firmaEquipo" required defaultValue={config.correos.firmaEquipo} />
            </Campo>
            <Campo etiqueta="Motivo del cambio (obligatorio)" htmlFor="co_mot">
              <Entrada id="co_mot" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Ajuste de redacción institucional" />
            </Campo>
          </FormularioAccion>
        </Tarjeta>
      ) : null}

      {/* 8. POLÍTICAS FINANCIERAS GLOBALES */}
      {tab === 'politicas' && puedeSistema ? (
        <div className="grid gap-6">
          <Alerta tono="aviso">
            Los cambios aquí se congelan automáticamente en <code>ventas.politica_snapshot</code> al formalizar nuevas ventas. <strong>Nunca alteran retroactivamente</strong> ventas ya formalizadas ni convenios previos.
          </Alerta>
          <Tarjeta>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold">Política financiera global</h2>
              <Insignia tono="neutro">v{config.versiones.politica_financiera}</Insignia>
            </div>
            <FormularioAccion accion={guardarConfigPoliticaFinancieraAccion} textoBoton="Guardar política financiera" className="grid gap-4 sm:grid-cols-3">
              <Campo etiqueta="Etiqueta de versión" htmlFor="pf_ver">
                <Entrada id="pf_ver" name="version" required defaultValue={config.politica_financiera.version} />
              </Campo>
              <Campo etiqueta="Días de aviso 'por vencer'" htmlFor="pf_dv">
                <Entrada id="pf_dv" name="diasPorVencer" type="number" min={1} max={60} required defaultValue={config.politica_financiera.diasPorVencer} />
              </Campo>
              <Campo etiqueta="Etiqueta regla devolución" htmlFor="pf_dver">
                <Entrada id="pf_dver" name="devolucionVersion" required defaultValue={config.politica_financiera.devolucion.version} />
              </Campo>
              <Campo etiqueta="Umbral pagado devolución (%)" htmlFor="pf_umb">
                <Entrada id="pf_umb" name="umbralPctSobrePrecio" type="number" min={1} max={99} required defaultValue={config.politica_financiera.devolucion.umbralPctSobrePrecio} />
              </Campo>
              <Campo etiqueta="Porcentaje a devolver (%)" htmlFor="pf_pct">
                <Entrada id="pf_pct" name="porcentajeDevolucionSobrePrecio" type="number" min={0} max={100} required defaultValue={config.politica_financiera.devolucion.porcentajeDevolucionSobrePrecio} />
              </Campo>
              <Campo etiqueta="Base de cálculo" htmlFor="pf_base">
                <Seleccion id="pf_base" name="base" defaultValue={config.politica_financiera.devolucion.base}>
                  <option value="precio">Sobre precio pactado</option>
                  <option value="pagado">Sobre total pagado</option>
                </Seleccion>
              </Campo>
              <Campo etiqueta="Máx. convenios en ventana" htmlFor="pf_maxc">
                <Entrada id="pf_maxc" name="maxConveniosEnVentana" type="number" min={0} max={24} required defaultValue={config.politica_financiera.convenios.maxConveniosEnVentana} />
              </Campo>
              <Campo etiqueta="Ventana móvil convenios (meses)" htmlFor="pf_vent">
                <Entrada id="pf_vent" name="ventanaMesesMoviles" type="number" min={1} max={60} required defaultValue={config.politica_financiera.convenios.ventanaMesesMoviles} />
              </Campo>
              <div className="flex items-end pb-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    name="contarCancelados"
                    value="si"
                    defaultChecked={config.politica_financiera.convenios.contarCancelados}
                    className="size-4 accent-marca"
                  />
                  <span>Contar convenios cancelados en el límite</span>
                </label>
              </div>
              <div className="sm:col-span-3">
                <Campo etiqueta="Motivo del cambio (obligatorio)" htmlFor="pf_mot">
                  <Entrada id="pf_mot" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Acuerdo de dirección comercial para nuevas ventas" />
                </Campo>
              </div>
            </FormularioAccion>
          </Tarjeta>
        </div>
      ) : null}

      {/* 9. HISTORIAL Y ROLLBACK */}
      {tab === 'historial' && puedeSistema ? (
        <Tarjeta className="grid gap-4">
          <div>
            <h2 className="font-semibold">Historial de cambios y restauración rápida</h2>
            <p className="text-xs text-tenue">
              Cada cambio a <code>configuracion_sistema</code> queda en bitácora inmutable y puede restaurarse creando una nueva versión auditada.
            </p>
          </div>
          {historial.length === 0 ? (
            <p className="text-sm text-tenue">Aún no se han guardado cambios en configuración.</p>
          ) : (
            <div className="grid gap-3">
              {historial.map((h) => (
                <div key={h.auditLogId} className="grid gap-2 rounded-control border border-borde p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Insignia tono="marca">{h.clave ?? 'config'}</Insignia>
                      {h.version !== null ? <Insignia tono="neutro">v{h.version}</Insignia> : null}
                      <span className="font-mono">{h.accion}</span>
                      <span className="text-tenue">por {h.actorNombre ?? 'admin'}</span>
                    </div>
                    <span className="cifra text-tenue">{fechaHora.format(h.ocurridoAt)}</span>
                  </div>
                  {h.motivo ? <p className="text-texto">Motivo: {h.motivo}</p> : null}
                  {h.cambios.length > 0 ? <DiffAuditoria cambios={h.cambios} /> : null}
                  {h.tieneSnapshotRestaurable ? (
                    <div className="pt-1">
                      <FormularioAccion accion={restaurarConfigAccion} textoBoton={`Restaurar registro #${h.auditLogId}`} variante="secundario">
                        <input type="hidden" name="auditLogId" value={h.auditLogId} />
                        <input type="hidden" name="origen" value="despues" />
                        <input type="hidden" name="motivo" value={`Restauración a estado del registro #${h.auditLogId}`} />
                      </FormularioAccion>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Tarjeta>
      ) : null}
    </div>
  )
}
