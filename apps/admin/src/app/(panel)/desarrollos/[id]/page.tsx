import { puede } from '@ruiz/auth'
import { ETIQUETA_ESTADO_LOTE, formatearMxn } from '@ruiz/dominio'
import {
  listarAuditoriaDesarrollo,
  listarLotes,
  listarMediosPublicos,
  obtenerChecklistPublicacionDesarrollo,
  obtenerDesarrollo,
} from '@ruiz/operaciones'
import { Alerta, AreaTexto, Campo, EncabezadoSeccion, Entrada, Insignia, Seleccion, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import {
  cambiarEstadoDesarrolloAccion,
  crearLoteAccion,
  editarDesarrolloAccion,
  editarEditorialDesarrolloAccion,
  editarPoliticaDesarrolloAccion,
  editarSimuladorDesarrolloAccion,
  subirMapaAccion,
} from '@/acciones/catalogo'
import { actualizarMedioPublicoAccion, archivarMedioPublicoAccion, subirMedioPublicoAccion } from '@/acciones/configuracion'
import { CamposDesarrollo, CamposLote } from '@/componentes/campos-catalogo'
import { DiffAuditoria } from '@/componentes/diff-auditoria'
import { EditorListaPares } from '@/componentes/editor-lista-pares'
import { EditorPlanoVisual } from '@/componentes/editor-plano-visual'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { GuiaRapidaPagina } from '@/componentes/guia-rapida-pagina'
import { FormularioAjustePreciosMasivo, FormularioAutoVincularMapa } from '@/componentes/herramientas-desarrollo'
import { MapaDesarrolloAdmin } from '@/componentes/mapa-desarrollo-admin'
import { VinculadorFigurasMapa } from '@/componentes/vinculador-figuras-mapa'
import { contextoDe, requerirStaff } from '@/servidor/auth'
import { oNoEncontrado } from '@/servidor/paginas'

const TONO_LOTE = { disponible: 'exito', apartado: 'neutro', vendido: 'peligro', bloqueado: 'neutro', no_disponible: 'neutro' } as const
const TONO_ESTADO_DEV = { activo: 'exito', borrador: 'aviso', vendido: 'neutro', inactivo: 'neutro' } as const
const fechaHora = new Intl.DateTimeFormat('es-MX', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Mexico_City' })

type Pestana = 'resumen' | 'mapa' | 'editorial' | 'reglas' | 'auditoria'

export default async function PaginaDesarrollo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string; pagina?: string }>
}) {
  const { actor } = await requerirStaff()
  const { id } = await params
  const sp = await searchParams
  const ctx = await contextoDe(actor)

  const { mapa, ...desarrollo } = await oNoEncontrado(() => obtenerDesarrollo(ctx, id))
  const [lotes, checklist] = await Promise.all([
    oNoEncontrado(() => listarLotes(ctx, { desarrolloId: desarrollo.id })),
    obtenerChecklistPublicacionDesarrollo(ctx, desarrollo.id),
  ])

  const editaDesarrollo = puede(actor, 'editar_desarrollos')
  const editaLotes = puede(actor, 'editar_lotes')
  const editaContenido = puede(actor, 'gestionar_contenido_portal')
  const editaSistema = puede(actor, 'gestionar_configuracion_sistema')
  const veAuditoria = puede(actor, 'ver_auditoria_catalogo')

  const tabRaw = sp.tab ?? 'resumen'
  const tab: Pestana =
    tabRaw === 'mapa' || tabRaw === 'editorial' || tabRaw === 'reglas' || (tabRaw === 'auditoria' && veAuditoria)
      ? tabRaw
      : 'resumen'

  const [medios, auditoria] = await Promise.all([
    tab === 'editorial' ? listarMediosPublicos(ctx, { entidad: 'desarrollo', entidadId: desarrollo.id }) : Promise.resolve([]),
    tab === 'auditoria' && veAuditoria
      ? listarAuditoriaDesarrollo(ctx, { desarrolloId: desarrollo.id, pagina: sp.pagina ?? '1', porPagina: 30 })
      : Promise.resolve(null),
  ])

  const ligadas = new Set(lotes.map((l) => l.mapaPathId))
  const figurasLibres = mapa?.figuras.map((f) => f.id).filter((f) => !ligadas.has(f)) ?? []
  const manzanas = [...new Set(lotes.map((l) => l.manzana).filter(Boolean))].sort()
  const etiqueta = (l: (typeof lotes)[number]) =>
    `Lote ${l.clave} · ${ETIQUETA_ESTADO_LOTE[l.estado]} · ${l.superficieM2} m² · ${formatearMxn(l.precioCentavos)}`

  const pestanas: { id: Pestana; etiqueta: string; visible: boolean }[] = [
    { id: 'resumen', etiqueta: 'Resumen y lotes', visible: true },
    { id: 'mapa', etiqueta: 'Editor visual de plano', visible: true },
    { id: 'editorial', etiqueta: 'Editorial, simulador y galería', visible: editaContenido || editaDesarrollo },
    { id: 'reglas', etiqueta: 'Reglas, estado y precios', visible: editaDesarrollo || editaLotes || editaSistema },
    { id: 'auditoria', etiqueta: 'Auditoría e historial', visible: veAuditoria },
  ]

  const editorial = desarrollo.editorial
  const sim = desarrollo.simuladorConfig
  const pol = desarrollo.politicaOverride

  return (
    <div className="grid gap-6">
      <EncabezadoSeccion
        etiqueta={
          <Link href="/desarrollos" className="text-acento underline-offset-4 hover:underline">
            ← Desarrollos
          </Link>
        }
        titulo={
          <>
            {desarrollo.nombre} <span className="font-mono text-lg text-acento">{desarrollo.clave}</span>
          </>
        }
        subtitulo={
          <span className="cifra">
            {lotes.length} lotes · {lotes.filter((l) => l.estado === 'disponible').length} disponibles · apartado {formatearMxn(desarrollo.montoApartadoCentavos)} · enganche mínimo{' '}
            {formatearMxn(desarrollo.engancheMinimoCentavos)}
          </span>
        }
        acciones={
          <div className="flex flex-wrap items-center gap-2">
            {desarrollo.destacado ? <Insignia tono="marca">Destacado</Insignia> : null}
            <Insignia punto tono={TONO_ESTADO_DEV[desarrollo.estado]}>
              {desarrollo.estado}
            </Insignia>
          </div>
        }
      />

      {/* Navegación de pestañas 360° */}
      <nav aria-label="Secciones del desarrollo" className="liquid-glass-claro flex flex-wrap gap-1.5 rounded-2xl p-1.5">
        {pestanas
          .filter((p) => p.visible)
          .map((p) => (
            <Link
              key={p.id}
              href={`/desarrollos/${desarrollo.id}?tab=${p.id}`}
              className={`boton-animado rounded-xl border px-3.5 py-2 text-xs font-bold tracking-wide transition-all ${
                tab === p.id
                  ? 'border-acento/60 bg-gradient-to-r from-[#2b292f] to-[#453f38] text-acento shadow-xs'
                  : 'border-transparent bg-transparent text-texto hover:border-borde hover:bg-white/80'
              }`}
            >
              {p.etiqueta}
            </Link>
          ))}
      </nav>

      {/* Checklist de publicación siempre visible en resumen y reglas */}
      {tab === 'resumen' || tab === 'reglas' ? (
        <Tarjeta className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Checklist de publicación operativa</h2>
              <p className="text-xs text-tenue">
                Verifica que el desarrollo cuente con plano, inventario, galería, cuenta bancaria y plantilla de contrato antes de publicarlo.
              </p>
            </div>
            <Insignia punto tono={checklist.listoParaPublicar ? 'exito' : 'aviso'}>
              {checklist.listoParaPublicar ? 'Listo para operar' : `${checklist.pendientes.length} pendiente(s)`}
            </Insignia>
          </div>
          <div className="grid gap-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xs border border-borde bg-fondo/60 p-2.5">
              <p className="text-tenue">Plano interactivo</p>
              <p className="mt-0.5 font-semibold">
                {checklist.tieneMapa ? `${checklist.figurasMapa} figura(s)` : mapa?.fondo ? 'Fondo listo (traza lotes)' : 'Falta subir'}
              </p>
            </div>
            <div className="rounded-xs border border-borde bg-fondo/60 p-2.5">
              <p className="text-tenue">Lotes ligados</p>
              <p className="mt-0.5 font-semibold">
                {checklist.lotesConFigura} / {checklist.totalLotes}
              </p>
            </div>
            <div className="rounded-xs border border-borde bg-fondo/60 p-2.5">
              <p className="text-tenue">Fotografías</p>
              <p className="mt-0.5 font-semibold">{checklist.mediosActivos} subida(s)</p>
            </div>
            <div className="rounded-xs border border-borde bg-fondo/60 p-2.5">
              <p className="text-tenue">Editorial</p>
              <p className="mt-0.5 font-semibold">{checklist.tieneEditorialCompleta ? 'Completa' : 'Pendiente'}</p>
            </div>
            <div className="rounded-xs border border-borde bg-fondo/60 p-2.5">
              <p className="text-tenue">Cuentas bancarias</p>
              <p className="mt-0.5 font-semibold">{checklist.cuentasBancariasActivas} activa(s)</p>
            </div>
            <div className="rounded-xs border border-borde bg-fondo/60 p-2.5">
              <p className="text-tenue">Plantillas contrato</p>
              <p className="mt-0.5 font-semibold">{checklist.plantillasContratoActivas} activa(s)</p>
            </div>
          </div>
          {checklist.pendientes.length > 0 ? (
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-aviso">
              {checklist.pendientes.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
        </Tarjeta>
      ) : null}

      {/* PESTAÑA: RESUMEN (mantiene 100% compatibilidad con pruebas y flujos actuales) */}
      {tab === 'resumen' ? (
        <>
          {mapa ? (
            <Tarjeta>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Mapa</h2>
                {editaDesarrollo || editaLotes ? (
                  <Link
                    href={`/desarrollos/${desarrollo.id}?tab=mapa`}
                    className="inline-flex items-center rounded-control bg-oscuro px-3.5 py-1.5 text-xs font-semibold text-sobre-marca transition-colors hover:bg-marca"
                  >
                    Abrir editor visual de plano
                  </Link>
                ) : null}
              </div>
              <MapaDesarrolloAdmin
                mapa={mapa}
                titulo={`Mapa de ${desarrollo.nombre}`}
                puedeApartar={puede(actor, 'apartar_lote')}
                lotes={lotes
                  .filter((l) => l.mapaPathId)
                  .map((l) => ({
                    loteId: l.id,
                    figura: l.mapaPathId!,
                    estado: l.estado,
                    etiqueta: etiqueta(l),
                    href: `/lotes/${l.id}`,
                    clave: l.clave,
                    manzana: l.manzana,
                    tipo: l.tipo ?? undefined,
                    superficieM2: l.superficieM2,
                    precioCentavos: l.precioCentavos,
                    precioM2Centavos: l.precioM2Centavos,
                    apartadoCentavos: desarrollo.montoApartadoCentavos ?? undefined,
                    linderos: l.linderos ?? null,
                  }))}
              />
              <VinculadorFigurasMapa
                totalFiguras={mapa.figuras.length}
                lotesTotales={lotes.length}
                figurasLibres={figurasLibres}
                puedeEditarLotes={editaLotes}
              />
            </Tarjeta>
          ) : editaDesarrollo ? (
            <Tarjeta className="flex flex-wrap items-center justify-between gap-4 border-marca/40 bg-marca/5">
              <div className="space-y-1">
                <p className="text-xs font-bold tracking-wider text-marca uppercase">Paso siguiente recomendado</p>
                <h2 className="text-base font-semibold text-texto">Sube tu plano (imagen JPG/PNG/WebP, PDF o SVG) y traza lotes encima</h2>
                <p className="text-xs text-tenue">
                  Ya no necesitas Illustrator: sube el plano arquitectónico o PDF de AutoCAD y dibuja lotes o manzanas completas en cuadrícula directo dentro de RuizOS.
                </p>
              </div>
              <Link
                href={`/desarrollos/${desarrollo.id}?tab=mapa`}
                className="inline-flex items-center rounded-control bg-oscuro px-4 py-2.5 text-xs font-semibold text-sobre-marca transition-colors hover:bg-marca"
              >
                Abrir editor visual de plano
              </Link>
            </Tarjeta>
          ) : null}

          <Alerta tono="aviso">
            Los terrenos no se liberan automáticamente al vencer apartados, enganches o bloqueos: quedan marcados con{' '}
            <strong>saldo pendiente</strong> o bloqueo vencido, solo personal autorizado cancela ventas y únicamente un{' '}
            <strong>administrador</strong> puede quitar bloqueos o aprobar vigencias.
          </Alerta>

          <Tarjeta className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-borde bg-superficie-tenue/70 text-xs text-tenue uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Lote</th>
                  <th scope="col" className="px-4 py-3 font-medium">Tipo</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Superficie</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Precio / m²</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Precio</th>
                  <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {lotes.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-tenue">
                      Este desarrollo aún no tiene lotes.
                    </td>
                  </tr>
                ) : null}
                {lotes.map((l) => (
                  <tr key={l.id} className="border-b border-borde transition-colors hover:bg-fondo/60 last:border-0">
                    <td className="px-4 py-2.5">
                      <Link href={`/lotes/${l.id}`} className="font-medium text-marca underline-offset-4 hover:underline">
                        {l.clave}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">{l.tipo}</td>
                    <td className="cifra px-4 py-2.5 text-right">{l.superficieM2} m²</td>
                    <td className="cifra px-4 py-2.5 text-right">{formatearMxn(l.precioM2Centavos)}</td>
                    <td className="cifra px-4 py-2.5 text-right font-semibold">{formatearMxn(l.precioCentavos)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Insignia punto tono={TONO_LOTE[l.estado]}>
                          {ETIQUETA_ESTADO_LOTE[l.estado]}
                        </Insignia>
                        {l.saldoPendiente ? (
                          <Insignia tono={l.motivoSaldoPendiente && l.motivoSaldoPendiente !== 'saldo_pendiente' ? 'peligro' : 'aviso'}>
                            Saldo pendiente
                          </Insignia>
                        ) : null}
                        {l.bloqueoVencido ? <Insignia tono="peligro">Vigencia vencida</Insignia> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Tarjeta>

          {editaLotes ? (
            <Tarjeta>
              <details id="panel-agregar-lote">
                <summary className="cursor-pointer font-semibold">Agregar un lote</summary>
                <FormularioAccion accion={crearLoteAccion} textoBoton="Crear lote" limpiarAlTerminar className="mt-4 grid gap-4 sm:grid-cols-3">
                  <CamposLote desarrolloId={desarrollo.id} figuras={figurasLibres} />
                </FormularioAccion>
              </details>
            </Tarjeta>
          ) : null}

          {editaDesarrollo ? (
            <>
              <Tarjeta>
                <details>
                  <summary className="cursor-pointer font-semibold">{mapa ? 'Reemplazar el mapa' : 'Subir el mapa'}</summary>
                  <p className="mt-2 text-sm text-tenue">
                    Archivo SVG de hasta 2 MB. Del archivo solo se conservan las figuras y los textos; después se liga cada lote con su figura.
                  </p>
                  <FormularioAccion accion={subirMapaAccion} textoBoton="Guardar mapa" textoEnviando="Procesando…" className="mt-4 grid gap-4">
                    <input type="hidden" name="desarrolloId" value={desarrollo.id} />
                    <Campo etiqueta="Archivo SVG" htmlFor="archivo">
                      <Entrada id="archivo" name="archivo" type="file" accept=".svg,image/svg+xml" required className="py-1.5" />
                    </Campo>
                  </FormularioAccion>
                </details>
              </Tarjeta>
              <Tarjeta>
                <details>
                  <summary className="cursor-pointer font-semibold">Editar datos del desarrollo</summary>
                  <FormularioAccion accion={editarDesarrolloAccion} textoBoton="Guardar cambios" className="mt-4 grid gap-4 sm:grid-cols-3">
                    <CamposDesarrollo d={desarrollo} />
                  </FormularioAccion>
                </details>
              </Tarjeta>
            </>
          ) : null}
        </>
      ) : null}

      {/* PESTAÑA: EDITOR VISUAL DE PLANO (imagen JPG/PNG/WebP, PDF AutoCAD o SVG + trazado editable de lotes) */}
      {tab === 'mapa' ? (
        <div className="grid gap-6">
          <GuiaRapidaPagina guiaId="editor-plano" abiertaPorDefecto={!mapa || mapa.figuras.length === 0} />
          <EditorPlanoVisual
            desarrolloId={desarrollo.id}
            desarrolloNombre={desarrollo.nombre}
            mapaInicial={mapa}
            lotesIniciales={lotes.map((l) => ({
              id: l.id,
              clave: l.clave,
              manzana: l.manzana,
              numero: l.numero,
              tipo: l.tipo,
              superficieM2: l.superficieM2,
              precioM2Centavos: l.precioM2Centavos,
              precioCentavos: l.precioCentavos,
              estado: l.estado,
              mapaPathId: l.mapaPathId,
              linderos: l.linderos ?? null,
            }))}
            puedeEditarMapa={editaDesarrollo}
            puedeEditarLotes={editaLotes}
          />

          {editaLotes && mapa && mapa.figuras.length > 0 ? (
            <Tarjeta>
              <details>
                <summary className="cursor-pointer font-semibold">
                  Auto-vincular figuras del plano con lotes importados por CSV
                </summary>
                <p className="mt-2 mb-3 text-xs text-tenue">
                  Empareja automáticamente lotes sin figura con figuras libres cuando coinciden de forma inequívoca por clave o manzana-número (ej. <code>A-1</code> ↔ <code>A-1</code>).
                </p>
                <FormularioAutoVincularMapa desarrolloId={desarrollo.id} />
              </details>
            </Tarjeta>
          ) : null}
        </div>
      ) : null}

      {/* PESTAÑA: EDITORIAL, SIMULADOR Y GALERÍA */}
      {tab === 'editorial' ? (
        <div className="grid gap-6">
          {editaContenido ? (
            <Tarjeta>
              <h2 className="mb-1 font-semibold">Contenido editorial del portal</h2>
              <p className="mb-4 text-xs text-tenue">
                Personaliza textos, amenidades, pilares y orden de aparición de este desarrollo sin tocar código. Si dejas un campo vacío, se usa el respaldo editorial predeterminado.
              </p>
              <FormularioAccion accion={editarEditorialDesarrolloAccion} textoBoton="Guardar contenido editorial" className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="desarrolloId" value={desarrollo.id} />
                <Campo etiqueta="Etiqueta superior (eyebrow)" htmlFor="ed_etiqueta">
                  <Entrada id="ed_etiqueta" name="etiqueta" maxLength={80} defaultValue={editorial?.etiqueta ?? ''} placeholder="Ej. COMUNIDAD RESIDENCIAL PLANEADA" />
                </Campo>
                <Campo etiqueta="Zona / corredor" htmlFor="ed_zona">
                  <Entrada id="ed_zona" name="zona" maxLength={120} defaultValue={editorial?.zona ?? ''} placeholder="Ej. Tonalá, Jalisco" />
                </Campo>
                <div className="sm:col-span-2">
                  <Campo etiqueta="Eslogan / título de concepto" htmlFor="ed_eslogan">
                    <Entrada id="ed_eslogan" name="eslogan" maxLength={200} defaultValue={editorial?.eslogan ?? ''} />
                  </Campo>
                </div>
                <div className="sm:col-span-2">
                  <Campo etiqueta="Resumen editorial" htmlFor="ed_resumen">
                    <AreaTexto id="ed_resumen" name="resumen" rows={3} maxLength={1500} defaultValue={editorial?.resumen ?? ''} />
                  </Campo>
                </div>
                <div className="sm:col-span-2">
                  <Campo etiqueta="Párrafo de cierre comercial" htmlFor="ed_cierre">
                    <AreaTexto id="ed_cierre" name="resumenCierre" rows={2} maxLength={800} defaultValue={editorial?.resumenCierre ?? ''} />
                  </Campo>
                </div>
                <Campo etiqueta="Orden en catálogo" htmlFor="ed_orden">
                  <Entrada id="ed_orden" name="ordenCatalogo" type="number" min={0} max={9999} defaultValue={desarrollo.ordenCatalogo} />
                </Campo>
                <Campo etiqueta="Imagen hero de respaldo (/imagenes/...)" htmlFor="ed_img_fb" ayuda="Usada si aún no subes una imagen con rol 'hero' abajo.">
                  <Entrada id="ed_img_fb" name="imagenHeroFallback" maxLength={300} defaultValue={editorial?.imagenHeroFallback ?? ''} placeholder="/imagenes/producto-alberca.jpg" />
                </Campo>
                <Campo etiqueta="Horario de visitas" htmlFor="ed_horario">
                  <Entrada id="ed_horario" name="horarioVisitas" maxLength={120} defaultValue={editorial?.horarioVisitas ?? ''} placeholder="Lun-Sáb 9:00 a 18:00" />
                </Campo>
                <Campo etiqueta="WhatsApp comercial" htmlFor="ed_whatsapp">
                  <Entrada id="ed_whatsapp" name="whatsapp" maxLength={40} defaultValue={editorial?.whatsapp ?? ''} placeholder="33 3502 1654" />
                </Campo>
                <div className="sm:col-span-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-texto">
                    <input type="checkbox" name="destacado" value="si" defaultChecked={desarrollo.destacado} className="size-4 accent-marca" />
                    <span>Marcar como desarrollo destacado en portada</span>
                  </label>
                </div>
                <div className="sm:col-span-2">
                  <Campo etiqueta="Puntos destacados (uno por línea)" htmlFor="ed_destacados">
                    <AreaTexto
                      id="ed_destacados"
                      name="destacados"
                      rows={4}
                      defaultValue={(editorial?.destacados ?? []).join('\n')}
                      placeholder={'Acceso controlado 24/7\nVialidades adoquinadas\nFinanciamiento directo'}
                    />
                  </Campo>
                </div>
                <div className="sm:col-span-2">
                  <EditorListaPares
                    name="pilares"
                    titulo="Pilares del proyecto"
                    ayuda="Destaca las ventajas principales del desarrollo en su ficha pública."
                    etiquetaA="Título del pilar"
                    placeholderA="Ej. Certeza jurídica"
                    etiquetaB="Descripción"
                    placeholderB="Ej. Escrituración y respaldo directo."
                    inicial={(editorial?.pilares ?? []).map((p) => ({ a: p.titulo, b: p.detalle }))}
                    textoAgregar="+ Agregar pilar"
                    maxFilas={6}
                  />
                </div>
                <div className="sm:col-span-2">
                  <EditorListaPares
                    name="amenidades"
                    titulo="Amenidades del desarrollo"
                    ayuda="Lista de amenidades visibles en la página del proyecto (casa club, parques, acceso controlado…)."
                    etiquetaA="Nombre de amenidad"
                    placeholderA="Ej. Casa Club"
                    etiquetaB="Descripción"
                    placeholderB="Ej. Alberca, terraza y área de juegos."
                    etiquetaC="Imagen (opcional)"
                    placeholderC="/imagenes/casa-club.jpg"
                    inicial={(editorial?.amenidades ?? []).map((a) => ({ a: a.titulo, b: a.detalle, c: a.imagen ?? '' }))}
                    textoAgregar="+ Agregar amenidad"
                    maxFilas={12}
                  />
                </div>
              </FormularioAccion>
            </Tarjeta>
          ) : null}

          {editaDesarrollo ? (
            <Tarjeta>
              <h2 className="mb-1 font-semibold">Simulador de financiamiento por desarrollo</h2>
              <p className="mb-4 text-xs text-tenue">
                Controla los porcentajes de enganche y plazos disponibles en la calculadora pública para este fraccionamiento.
              </p>
              <FormularioAccion accion={editarSimuladorDesarrolloAccion} textoBoton="Guardar configuración del simulador" className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="desarrolloId" value={desarrollo.id} />
                <Campo etiqueta="Enganche mínimo (%)" htmlFor="sim_min">
                  <Entrada id="sim_min" name="engancheMinimoPct" type="number" min={0} max={90} defaultValue={sim?.engancheMinimoPct ?? 10} />
                </Campo>
                <Campo etiqueta="Enganche sugerido (%)" htmlFor="sim_def">
                  <Entrada id="sim_def" name="engancheDefaultPct" type="number" min={0} max={90} defaultValue={sim?.engancheDefaultPct ?? 15} />
                </Campo>
                <Campo etiqueta="Plazos en meses (separados por coma)" htmlFor="sim_plazos">
                  <Entrada id="sim_plazos" name="plazosMeses" defaultValue={(sim?.plazosMeses ?? [12, 24, 36, 48, 60, 72]).join(', ')} />
                </Campo>
                <Campo etiqueta="Plazo sugerido (meses)" htmlFor="sim_plazo_def">
                  <Entrada id="sim_plazo_def" name="plazoDefaultMeses" type="number" min={1} max={360} defaultValue={sim?.plazoDefaultMeses ?? 36} />
                </Campo>
                <Campo etiqueta="Descuento contado ilustrativo (% opcional)" htmlFor="sim_desc">
                  <Entrada id="sim_desc" name="descuentoContadoPct" type="number" min={0} max={50} defaultValue={sim?.descuentoContadoPct ?? ''} />
                </Campo>
                <Campo etiqueta="Nota comercial opcional" htmlFor="sim_nota">
                  <Entrada id="sim_nota" name="nota" maxLength={300} defaultValue={sim?.nota ?? ''} />
                </Campo>
                <div className="sm:col-span-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-tenue">
                    <input type="checkbox" name="usarDefaultGlobal" value="si" className="size-4 accent-marca" />
                    <span>Restablecer a valores por defecto del portal (ignora los campos anteriores)</span>
                  </label>
                </div>
              </FormularioAccion>
            </Tarjeta>
          ) : null}

          {editaContenido ? (
            <Tarjeta className="grid gap-5">
              <div>
                <h2 className="font-semibold">Galería e imágenes públicas ({medios.length})</h2>
                <p className="text-xs text-tenue">
                  Solo JPEG, PNG o WEBP (máximo 5 MB). Los metadatos EXIF/GPS se eliminan automáticamente al subir y se almacenan aislados de los expedientes privados.
                </p>
              </div>

              <FormularioAccion accion={subirMedioPublicoAccion} textoBoton="Subir imagen pública" textoEnviando="Saneando y subiendo…" limpiarAlTerminar className="grid gap-4 sm:grid-cols-3">
                <input type="hidden" name="entidad" value="desarrollo" />
                <input type="hidden" name="entidadId" value={desarrollo.id} />
                <Campo etiqueta="Imagen (JPEG, PNG o WEBP)" htmlFor="med_archivo">
                  <Entrada id="med_archivo" name="archivo" type="file" accept="image/jpeg,image/png,image/webp" required className="py-1.5" />
                </Campo>
                <Campo etiqueta="Rol en el portal" htmlFor="med_rol">
                  <Seleccion id="med_rol" name="rol" defaultValue="galeria">
                    <option value="hero">Hero principal (portada del desarrollo)</option>
                    <option value="galeria">Galería del desarrollo</option>
                    <option value="amenidad">Amenidad</option>
                  </Seleccion>
                </Campo>
                <Campo etiqueta="Orden" htmlFor="med_orden">
                  <Entrada id="med_orden" name="orden" type="number" min={0} max={9999} defaultValue={medios.length} />
                </Campo>
                <Campo etiqueta="Texto alternativo accesible (alt)" htmlFor="med_alt">
                  <Entrada id="med_alt" name="altText" required minLength={3} maxLength={200} placeholder="Ej. Vista aérea del acceso principal" />
                </Campo>
                <Campo etiqueta="Título visible (opcional)" htmlFor="med_titulo">
                  <Entrada id="med_titulo" name="titulo" maxLength={140} />
                </Campo>
                <Campo etiqueta="Subtítulo (opcional)" htmlFor="med_sub">
                  <Entrada id="med_sub" name="subtitulo" maxLength={240} />
                </Campo>
              </FormularioAccion>

              {medios.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {medios.map((m) => (
                    <div key={m.id} className="grid gap-3 rounded-control border border-borde bg-fondo/50 p-3">
                      <img src={m.url} alt={m.altText} className="h-36 w-full rounded-xs object-cover" />
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <Insignia tono="marca">{m.rol}</Insignia>
                        <span className="font-mono text-tenue">#{m.id} · orden {m.orden}</span>
                      </div>
                      <FormularioAccion accion={actualizarMedioPublicoAccion} textoBoton="Actualizar" variante="secundario" className="grid gap-2">
                        <input type="hidden" name="medioId" value={m.id} />
                        <div className="grid grid-cols-2 gap-2">
                          <Seleccion name="rol" defaultValue={m.rol} aria-label="Rol de imagen">
                            <option value="hero">Hero</option>
                            <option value="galeria">Galería</option>
                            <option value="amenidad">Amenidad</option>
                          </Seleccion>
                          <Entrada name="orden" type="number" min={0} defaultValue={m.orden} aria-label="Orden" />
                        </div>
                        <Entrada name="altText" required defaultValue={m.altText} placeholder="Texto alternativo" aria-label="Texto alternativo" />
                        <Entrada name="titulo" defaultValue={m.titulo ?? ''} placeholder="Título" aria-label="Título" />
                        <Entrada name="subtitulo" defaultValue={m.subtitulo ?? ''} placeholder="Subtítulo" aria-label="Subtítulo" />
                      </FormularioAccion>
                      <FormularioAccion accion={archivarMedioPublicoAccion} textoBoton="Archivar imagen" variante="secundario">
                        <input type="hidden" name="medioId" value={m.id} />
                      </FormularioAccion>
                    </div>
                  ))}
                </div>
              ) : null}
            </Tarjeta>
          ) : null}
        </div>
      ) : null}

      {/* PESTAÑA: REGLAS, ESTADO Y AJUSTE MASIVO */}
      {tab === 'reglas' ? (
        <div className="grid gap-6">
          {editaDesarrollo ? (
            <>
              <Tarjeta>
                <h2 className="mb-1 font-semibold">Cambiar estado de publicación (auditado)</h2>
                <p className="mb-4 text-xs text-tenue">
                  Los desarrollos en <strong>borrador</strong> o <strong>inactivo</strong> nunca aparecen en el catálogo público del portal.
                </p>
                <FormularioAccion accion={cambiarEstadoDesarrolloAccion} textoBoton="Aplicar cambio de estado" className="grid gap-4 sm:grid-cols-3">
                  <input type="hidden" name="desarrolloId" value={desarrollo.id} />
                  <Campo etiqueta="Nuevo estado" htmlFor="est_nuevo">
                    <Seleccion id="est_nuevo" name="estado" defaultValue={desarrollo.estado}>
                      <option value="borrador">Borrador (oculto)</option>
                      <option value="activo">Activo (publicado en portal)</option>
                      <option value="vendido">Vendido</option>
                      <option value="inactivo">Inactivo (oculto)</option>
                    </Seleccion>
                  </Campo>
                  <div className="sm:col-span-2">
                    <Campo etiqueta="Motivo (obligatorio)" htmlFor="est_motivo">
                      <Entrada id="est_motivo" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Lanzamiento comercial tras validación de planos y cuentas" />
                    </Campo>
                  </div>
                </FormularioAccion>
              </Tarjeta>

              <Tarjeta>
                <h2 className="mb-4 font-semibold">Datos comerciales y parámetros base</h2>
                <FormularioAccion accion={editarDesarrolloAccion} textoBoton="Guardar cambios" className="grid gap-4 sm:grid-cols-3">
                  <CamposDesarrollo d={desarrollo} />
                </FormularioAccion>
              </Tarjeta>
            </>
          ) : null}

          {editaLotes ? (
            <Tarjeta className="grid gap-3">
              <div>
                <h2 className="font-semibold">Ajuste masivo de precios (solo lotes disponibles)</h2>
                <p className="text-xs text-tenue">
                  Recalcula precio por m² y precio total únicamente en lotes <strong>disponibles</strong> sin venta activa. Lotes apartados, vendidos o bloqueados se mantienen intactos.
                </p>
              </div>
              <FormularioAjustePreciosMasivo desarrolloId={desarrollo.id} manzanas={manzanas} />
            </Tarjeta>
          ) : null}

          {editaSistema ? (
            <Tarjeta>
              <h2 className="mb-1 font-semibold">Política financiera específica del desarrollo (solo admin)</h2>
              <p className="mb-4 text-xs text-tenue">
                Opcional: sobrescribe la política global únicamente para ventas que se formalicen a partir de ahora en este desarrollo. Las ventas ya formalizadas conservan su snapshot original inmutable.
              </p>
              <FormularioAccion accion={editarPoliticaDesarrolloAccion} textoBoton="Guardar política del desarrollo" className="grid gap-4 sm:grid-cols-3">
                <input type="hidden" name="desarrolloId" value={desarrollo.id} />
                <Campo etiqueta="Días aviso 'por vencer'" htmlFor="pol_dv">
                  <Entrada id="pol_dv" name="diasPorVencer" type="number" min={1} max={60} defaultValue={pol?.diasPorVencer ?? ''} placeholder="Global (7)" />
                </Campo>
                <Campo etiqueta="Umbral devolución (% pagado)" htmlFor="pol_umb">
                  <Entrada id="pol_umb" name="devolucionUmbralPctSobrePrecio" type="number" min={1} max={99} defaultValue={pol?.devolucionUmbralPctSobrePrecio ?? ''} placeholder="Global (20)" />
                </Campo>
                <Campo etiqueta="Porcentaje a devolver (%)" htmlFor="pol_pct">
                  <Entrada id="pol_pct" name="devolucionPorcentajeSobrePrecio" type="number" min={0} max={100} defaultValue={pol?.devolucionPorcentajeSobrePrecio ?? ''} placeholder="Global (20)" />
                </Campo>
                <Campo etiqueta="Base de cálculo devolución" htmlFor="pol_base">
                  <Seleccion id="pol_base" name="devolucionBase" defaultValue={pol?.devolucionBase ?? ''}>
                    <option value="">Heredar global</option>
                    <option value="precio">Sobre precio pactado</option>
                    <option value="pagado">Sobre total pagado</option>
                  </Seleccion>
                </Campo>
                <Campo etiqueta="Máx. convenios en ventana" htmlFor="pol_maxc">
                  <Entrada id="pol_maxc" name="maxConveniosEnVentana" type="number" min={0} max={24} defaultValue={pol?.maxConveniosEnVentana ?? ''} placeholder="Global (3)" />
                </Campo>
                <Campo etiqueta="Ventana convenios (meses)" htmlFor="pol_vent">
                  <Entrada id="pol_vent" name="ventanaMesesMoviles" type="number" min={1} max={60} defaultValue={pol?.ventanaMesesMoviles ?? ''} placeholder="Global (12)" />
                </Campo>
                <div className="sm:col-span-3">
                  <Campo etiqueta="Motivo del cambio (obligatorio)" htmlFor="pol_motivo">
                    <Entrada id="pol_motivo" name="motivo" required minLength={5} maxLength={240} placeholder="Ej. Condiciones especiales de preventa" />
                  </Campo>
                </div>
                <div className="sm:col-span-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-tenue">
                    <input type="checkbox" name="heredarGlobal" value="si" className="size-4 accent-marca" />
                    <span>Eliminar política específica y volver a heredar la política global</span>
                  </label>
                </div>
              </FormularioAccion>
            </Tarjeta>
          ) : null}
        </div>
      ) : null}

      {/* PESTAÑA: AUDITORÍA E HISTORIAL DEL DESARROLLO */}
      {tab === 'auditoria' && auditoria ? (
        <Tarjeta className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Historial auditable de {auditoria.desarrolloNombre}</h2>
              <p className="text-xs text-tenue">
                {auditoria.total} evento(s) registrados en bitácora inmutable (desarrollo, mapas SVG, medios públicos y lotes).
              </p>
            </div>
            <span className="font-mono text-xs text-tenue">
              Página {auditoria.pagina} de {auditoria.totalPaginas}
            </span>
          </div>

          {auditoria.eventos.length === 0 ? (
            <p className="text-sm text-tenue">No hay eventos registrados aún.</p>
          ) : (
            <div className="grid gap-3">
              {auditoria.eventos.map((ev) => (
                <div key={ev.id} className="grid gap-2 rounded-control border border-borde p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Insignia tono="marca">{ev.accion}</Insignia>
                      <span className="font-mono font-semibold text-texto">{ev.etiquetaEntidad}</span>
                      <span className="text-tenue">
                        por {ev.actorNombre ?? ev.tipoActor} {ev.actorEmail ? `(${ev.actorEmail})` : ''}
                      </span>
                    </div>
                    <span className="cifra text-tenue">
                      {fechaHora.format(ev.ocurridoAt)} {ev.ip ? `· ${ev.ip}` : ''}
                    </span>
                  </div>
                  {ev.cambios.length > 0 ? <DiffAuditoria cambios={ev.cambios} /> : null}
                  {ev.detalle ? (
                    <pre className="overflow-x-auto rounded-xs border border-borde bg-fondo p-2 text-[11px] leading-snug">
                      {JSON.stringify(ev.detalle, null, 2)}
                    </pre>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {auditoria.totalPaginas > 1 ? (
            <div className="flex items-center justify-between border-t border-borde pt-3 text-xs">
              {auditoria.pagina > 1 ? (
                <Link href={`/desarrollos/${desarrollo.id}?tab=auditoria&pagina=${auditoria.pagina - 1}`} className="text-marca underline-offset-4 hover:underline">
                  ← Anterior
                </Link>
              ) : (
                <span className="text-tenue">← Anterior</span>
              )}
              {auditoria.pagina < auditoria.totalPaginas ? (
                <Link href={`/desarrollos/${desarrollo.id}?tab=auditoria&pagina=${auditoria.pagina + 1}`} className="text-marca underline-offset-4 hover:underline">
                  Siguiente →
                </Link>
              ) : (
                <span className="text-tenue">Siguiente →</span>
              )}
            </div>
          ) : null}
        </Tarjeta>
      ) : null}
    </div>
  )
}
