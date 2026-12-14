/**
 * @module @ruiz/operaciones/configuracion/sistema
 * Configuración global tipada y auditada (`configuracion_sistema`) para identidad institucional,
 * contacto, portada, nosotros, financiamiento, plantillas de correo y política financiera global,
 * con historial de cambios y restauración gobernada por RBAC.
 */

import { ErrorDePermiso, autorizar, puede } from '@ruiz/auth'
import { type Db, esquema } from '@ruiz/db'
import { ErrorDeNegocio, POLITICA_FINANCIERA_VIGENTE } from '@ruiz/dominio'
import { and, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { type CambioAudit, calcularCambiosAudit } from '../catalogo/auditoria'
import { id, opcional, rutaImagenSegura, texto, textoLargo, urlPublicaSegura } from '../catalogo/esquemas'
import { urlMedioPublico } from '../catalogo/medios'
import { type Contexto, idDelActor } from '../contexto'
import { enTransaccion, registrarBitacora } from '../transaccion'

const { auditLog, configuracionSistema, desarrollos, mediosPublicos, usuarios } = esquema

export const CLAVES_CONFIG_SISTEMA = [
  'identidad',
  'contacto',
  'portada',
  'nosotros',
  'financiamiento',
  'correos',
  'politica_financiera',
] as const

export type ClaveConfigSistema = (typeof CLAVES_CONFIG_SISTEMA)[number]

const CLAVES_EDITORIALES = new Set<ClaveConfigSistema>(['portada', 'nosotros', 'financiamiento'])

export const EsquemaConfigIdentidad = z.strictObject({
  nombreComercial: texto(120).min(2),
  razonSocial: texto(180).min(2),
  eslogan: texto(200).min(2),
  descripcionCorta: textoLargo(400).min(5),
  logoMedioId: opcional(id).default(null),
  logoFallback: rutaImagenSegura.default('/imagenes/logo-ruiz.png'),
})

export const EsquemaConfigContacto = z.strictObject({
  domicilio: texto(260).min(5),
  ciudadEstado: texto(120).min(2),
  telefonoPrincipal: texto(40).min(6),
  whatsapp: texto(40).min(6),
  correoVentas: z.email().max(120),
  correoSoporte: z.email().max(120),
  correoArco: z.email().max(120),
  horarioAtencion: texto(180).min(4),
  mapsUrl: opcional(z.url({ protocol: /^https$/ }).max(500)).default(null),
  redesSociales: z
    .array(
      z.strictObject({
        nombre: texto(50).min(2),
        url: urlPublicaSegura,
      }),
    )
    .max(8)
    .default([]),
})

export const EsquemaConfigPortada = z.strictObject({
  tituloHero: texto(180).min(4),
  subtituloHero: textoLargo(400).min(8),
  ctaPrincipalTexto: texto(60).min(2),
  ctaPrincipalUrl: urlPublicaSegura,
  ctaSecundarioTexto: texto(60).min(2),
  ctaSecundarioUrl: urlPublicaSegura,
  mostrarBanners: z.boolean().default(true),
  mostrarNoticias: z.boolean().default(true),
  mostrarEtapasConsolidadas: z.boolean().default(true),
})

export const EsquemaConfigNosotros = z.strictObject({
  titulo: texto(180).min(4),
  intro: textoLargo(1000).min(10),
  mision: textoLargo(600).min(10),
  vision: textoLargo(600).min(10),
  valores: z.array(texto(120).min(2)).min(1).max(10),
  estadisticas: z
    .array(
      z.strictObject({
        etiqueta: texto(80).min(2),
        valor: texto(40).min(1),
      }),
    )
    .max(8),
})

export const EsquemaConfigFinanciamiento = z.strictObject({
  titulo: texto(180).min(4),
  subtitulo: textoLargo(500).min(8),
  notaLegal: textoLargo(500).min(8),
  requisitos: z.array(texto(180).min(3)).min(1).max(12),
  pasos: z
    .array(
      z.strictObject({
        titulo: texto(100).min(2),
        detalle: textoLargo(320).min(5),
      }),
    )
    .min(1)
    .max(8),
})

export const EsquemaConfigCorreos = z.strictObject({
  asuntoConfirmacionPago: texto(160).min(5),
  cuerpoConfirmacionPago: textoLargo(2000).min(15),
  asuntoInvitacionPortal: texto(160).min(5),
  cuerpoInvitacionPortal: textoLargo(2000).min(15),
  firmaEquipo: texto(120).min(2),
})

export const EsquemaConfigPoliticaFinanciera = z.strictObject({
  version: texto(40).min(2),
  diasPorVencer: z.coerce.number().int().min(1).max(60),
  devolucion: z.strictObject({
    version: texto(80).min(2),
    umbralPctSobrePrecio: z.coerce.number().int().min(1).max(99),
    porcentajeDevolucionSobrePrecio: z.coerce.number().int().min(0).max(100),
    base: z.enum(['precio', 'pagado']),
    devolverApartadoVencido: z.boolean(),
    devolverEngancheVencido: z.boolean(),
  }),
  convenios: z.strictObject({
    maxConveniosEnVentana: z.coerce.number().int().min(0).max(24),
    ventanaMesesMoviles: z.coerce.number().int().min(1).max(60),
    contarCancelados: z.boolean(),
  }),
})

export type ConfigIdentidad = z.infer<typeof EsquemaConfigIdentidad>
export type ConfigContacto = z.infer<typeof EsquemaConfigContacto>
export type ConfigPortada = z.infer<typeof EsquemaConfigPortada>
export type ConfigNosotros = z.infer<typeof EsquemaConfigNosotros>
export type ConfigFinanciamiento = z.infer<typeof EsquemaConfigFinanciamiento>
export type ConfigCorreos = z.infer<typeof EsquemaConfigCorreos>
export type ConfigPoliticaFinanciera = z.infer<typeof EsquemaConfigPoliticaFinanciera>

export interface ConfiguracionPublica {
  identidad: ConfigIdentidad & { logoUrl: string }
  contacto: ConfigContacto
  portada: ConfigPortada
  nosotros: ConfigNosotros
  financiamiento: ConfigFinanciamiento
}

export interface ConfiguracionCompleta extends ConfiguracionPublica {
  correos: ConfigCorreos
  politica_financiera: ConfigPoliticaFinanciera
  versiones: Record<ClaveConfigSistema, number>
}

export const CONFIG_IDENTIDAD_DEFAULT: ConfigIdentidad = {
  nombreComercial: 'Ruiz Inmobiliaria',
  razonSocial: 'OTRU ASOCIADOS S.A. DE C.V.',
  eslogan: 'Terrenos y viviendas para tu patrimonio',
  descripcionCorta:
    'Desarrollos inmobiliarios con financiamiento directo, transparencia documental y certeza jurídica.',
  logoMedioId: null,
  logoFallback: '/imagenes/logo-ruiz.png',
}

export const CONFIG_CONTACTO_DEFAULT: ConfigContacto = {
  domicilio: 'Loma Seca Nte. 8109, Loma Dorada Delegación A, 45402 Tonalá, Jal.',
  ciudadEstado: 'Tonalá, Jalisco',
  telefonoPrincipal: '(33) 2954 3360',
  whatsapp: '33 2954 3360',
  correoVentas: 'support.ri@ruizinmobiliaria.com',
  correoSoporte: 'support.ri@ruizinmobiliaria.com',
  correoArco: 'privacidad@ruizinmobiliaria.com',
  horarioAtencion: 'Lunes a viernes, de 9:00 a.m. a 6:30 p.m.',
  mapsUrl:
    'https://www.google.com/maps/search/?api=1&query=Loma+Seca+Nte.+8109%2C+Loma+Dorada+Delegaci%C3%B3n+A%2C+45402+Tonal%C3%A1%2C+Jal.',
  redesSociales: [
    { nombre: 'Facebook', url: 'https://www.facebook.com/RIruizinmobiliaria' },
    { nombre: 'Instagram', url: 'https://www.instagram.com/ruiz.inmobiliariamx/' },
    { nombre: 'YouTube', url: 'https://www.youtube.com/@RuizInmobiliariaMX' },
  ],
}

export const CONFIG_PORTADA_DEFAULT: ConfigPortada = {
  tituloHero: 'Tu patrimonio comienza con certeza jurídica',
  subtituloHero:
    'Terrenos y vivienda con financiamiento directo, pagos claros y seguimiento en línea desde tu Portal de Clientes.',
  ctaPrincipalTexto: 'Explorar desarrollos',
  ctaPrincipalUrl: '/desarrollos',
  ctaSecundarioTexto: 'Simular financiamiento',
  ctaSecundarioUrl: '/financiamiento',
  mostrarBanners: true,
  mostrarNoticias: true,
  mostrarEtapasConsolidadas: true,
}

export const CONFIG_NOSOTROS_DEFAULT: ConfigNosotros = {
  titulo: 'Conoce RI · Sobre Nosotros',
  intro:
    'La historia de Ruiz Inmobiliaria une más de 50 años de tradición familiar de trabajo honesto con un equipo profesional enfocado en construir patrimonio real en Jalisco.',
  mision: 'Ser el aliado en el cumplimiento del sueño vital de nuestros clientes.',
  vision:
    'Ser la primera opción en desarrollo inmobiliario de México, logrando que RI sea sinónimo de confianza en el servicio.',
  valores: ['Lealtad', 'Calidez', 'Honestidad', 'Constancia', 'Humildad'],
  estadisticas: [
    { etiqueta: 'Clientes que confían en nosotros', valor: '2500' },
    { etiqueta: 'Proyectos activos', valor: '10' },
    { etiqueta: 'Desarrollos con participación', valor: '15+' },
    { etiqueta: 'Atención en línea', valor: 'Portal 24/7' },
  ],
}

export const CONFIG_FINANCIAMIENTO_DEFAULT: ConfigFinanciamiento = {
  titulo: 'Financiamiento directo a tu medida',
  subtitulo:
    'Sin revisión de buró de crédito, con mensualidades claras, enganche accesible y control total de tus pagos desde el Portal de Clientes.',
  notaLegal:
    'Los montos mostrados en el simulador son ilustrativos y están sujetos a disponibilidad del lote y formalización de contrato.',
  requisitos: [
    'Identificación oficial vigente (INE o pasaporte).',
    'Comprobante de domicilio reciente.',
    'CURP y datos de contacto actualizados.',
    'Apartado inicial y enganche acorde al desarrollo elegido.',
  ],
  pasos: [
    { titulo: '1. Elige tu lote en el plano interactivo', detalle: 'Consulta disponibilidad real, medidas y precio por m².' },
    { titulo: '2. Aparta en línea o con tu asesor', detalle: 'Bloquea tu lote mientras formalizamos tu plan de pagos.' },
    { titulo: '3. Formaliza tu contrato y enganche', detalle: 'Recibe acceso inmediato a tu Portal de Clientes.' },
    { titulo: '4. Da seguimiento a cada mensualidad', detalle: 'Descarga recibos, estado de cuenta PDF y paga en línea.' },
  ],
}

export const CONFIG_CORREOS_DEFAULT: ConfigCorreos = {
  asuntoConfirmacionPago: '[Recibo de Pago #{{pago_folio}}] {{empresa_nombre}}',
  cuerpoConfirmacionPago: [
    'Hola {{cliente_nombre}},',
    '',
    'Registramos exitosamente tu pago #{{pago_folio}}:',
    'Desarrollo: {{desarrollo_nombre}} · Lote {{lote_clave}}',
    'Monto aplicado: {{monto_mxn}}',
    'Forma de pago: {{forma_pago}}',
    'Fecha de pago: {{fecha_pago}}',
    '',
    'Puedes consultar tu estado de cuenta y descargar tu recibo PDF desde tu Portal de Clientes.',
  ].join('\n'),
  asuntoInvitacionPortal: 'Invitación al Portal de Clientes · {{empresa_nombre}}',
  cuerpoInvitacionPortal: [
    'Hola {{cliente_nombre}},',
    '',
    'Tu acceso al Portal de Clientes de {{empresa_nombre}} está listo.',
    'Activa tu contraseña aquí: {{enlace_activacion}}',
  ].join('\n'),
  firmaEquipo: 'Equipo Ruiz Inmobiliaria',
}

export const CONFIG_POLITICA_FINANCIERA_DEFAULT: ConfigPoliticaFinanciera = {
  version: POLITICA_FINANCIERA_VIGENTE.version,
  diasPorVencer: POLITICA_FINANCIERA_VIGENTE.diasPorVencer,
  devolucion: { ...POLITICA_FINANCIERA_VIGENTE.devolucion },
  convenios: { ...POLITICA_FINANCIERA_VIGENTE.convenios },
}

const ESQUEMA_POR_CLAVE: Record<ClaveConfigSistema, z.ZodType> = {
  identidad: EsquemaConfigIdentidad,
  contacto: EsquemaConfigContacto,
  portada: EsquemaConfigPortada,
  nosotros: EsquemaConfigNosotros,
  financiamiento: EsquemaConfigFinanciamiento,
  correos: EsquemaConfigCorreos,
  politica_financiera: EsquemaConfigPoliticaFinanciera,
}

/**
 * Reemplaza únicamente marcadores literales `{{variable}}` de una lista explícita de variables.
 * Nunca evalúa código ni interpreta HTML.
 */
export function renderizarPlantillaTexto(plantilla: string, variables: Record<string, string>): string {
  return plantilla.replace(/\{\{([a-z0-9_]+)\}\}/gi, (_match, key: string) => variables[key] ?? '')
}

function parsearSeguro<T>(esquemaZod: z.ZodType<T>, crudo: unknown, fallback: T): T {
  if (!crudo || typeof crudo !== 'object') return fallback
  const r = esquemaZod.safeParse(crudo)
  return r.success ? r.data : fallback
}

async function resolverLogoUrl(db: Db, identidad: ConfigIdentidad): Promise<string> {
  if (!identidad.logoMedioId) return identidad.logoFallback
  const [m] = await db
    .select({ id: mediosPublicos.id })
    .from(mediosPublicos)
    .where(and(eq(mediosPublicos.id, identidad.logoMedioId), eq(mediosPublicos.estado, 'activo')))
  return m ? urlMedioPublico(m.id) : identidad.logoFallback
}

/** Carga todas las secciones de configuración combinando la base con los valores por defecto tipados. */
export async function obtenerConfiguracionCompletaDb(db: Db): Promise<ConfiguracionCompleta> {
  const filas = await db.select().from(configuracionSistema)
  const mapa = new Map(filas.map((f) => [f.clave, f]))

  const identidad = parsearSeguro(EsquemaConfigIdentidad, mapa.get('identidad')?.datos, CONFIG_IDENTIDAD_DEFAULT)
  const logoUrl = await resolverLogoUrl(db, identidad)
  const contacto = parsearSeguro(EsquemaConfigContacto, mapa.get('contacto')?.datos, CONFIG_CONTACTO_DEFAULT)
  const portada = parsearSeguro(EsquemaConfigPortada, mapa.get('portada')?.datos, CONFIG_PORTADA_DEFAULT)
  const nosotros = parsearSeguro(EsquemaConfigNosotros, mapa.get('nosotros')?.datos, CONFIG_NOSOTROS_DEFAULT)
  const financiamiento = parsearSeguro(EsquemaConfigFinanciamiento, mapa.get('financiamiento')?.datos, CONFIG_FINANCIAMIENTO_DEFAULT)
  const correos = parsearSeguro(EsquemaConfigCorreos, mapa.get('correos')?.datos, CONFIG_CORREOS_DEFAULT)
  const politica_financiera = parsearSeguro(
    EsquemaConfigPoliticaFinanciera,
    mapa.get('politica_financiera')?.datos,
    CONFIG_POLITICA_FINANCIERA_DEFAULT,
  )

  return {
    identidad: { ...identidad, logoUrl },
    contacto,
    portada,
    nosotros,
    financiamiento,
    correos,
    politica_financiera,
    versiones: {
      identidad: mapa.get('identidad')?.version ?? 0,
      contacto: mapa.get('contacto')?.version ?? 0,
      portada: mapa.get('portada')?.version ?? 0,
      nosotros: mapa.get('nosotros')?.version ?? 0,
      financiamiento: mapa.get('financiamiento')?.version ?? 0,
      correos: mapa.get('correos')?.version ?? 0,
      politica_financiera: mapa.get('politica_financiera')?.version ?? 0,
    },
  }
}

/** Proyección pública segura para el portal, PDFs públicos y encabezados institucionales. */
export async function obtenerConfiguracionPublica(db: Db): Promise<ConfiguracionPublica> {
  const completa = await obtenerConfiguracionCompletaDb(db)
  return {
    identidad: completa.identidad,
    contacto: completa.contacto,
    portada: completa.portada,
    nosotros: completa.nosotros,
    financiamiento: completa.financiamiento,
  }
}

/** Obtiene la configuración para el panel administrativo junto con las capacidades de edición del actor. */
export async function obtenerConfiguracionAdmin(ctx: Contexto): Promise<{
  config: ConfiguracionCompleta
  puedeEditarSistema: boolean
  puedeEditarContenido: boolean
}> {
  const puedeEditarSistema = puede(ctx.actor, 'gestionar_configuracion_sistema')
  const puedeEditarContenido = puede(ctx.actor, 'gestionar_contenido_portal')
  if (!puedeEditarSistema && !puedeEditarContenido) {
    throw new ErrorDePermiso('gestionar_contenido_portal')
  }
  const config = await obtenerConfiguracionCompletaDb(ctx.db)
  return { config, puedeEditarSistema, puedeEditarContenido }
}

const EntradaActualizarSeccion = z.strictObject({
  clave: z.enum(CLAVES_CONFIG_SISTEMA),
  datos: z.record(z.string(), z.unknown()),
  motivo: texto(240).min(5, 'Describe el motivo del cambio (mínimo 5 caracteres).'),
})

/**
 * Actualiza una sección de `configuracion_sistema` con validación Zod estricta, incremento de versión,
 * motivo obligatorio y control RBAC diferenciado (`admin` para sistema; `admin`/`desarrollo_ri` para editorial).
 */
export async function actualizarConfiguracionSeccion(
  ctx: Contexto,
  entrada: unknown,
): Promise<{ clave: ClaveConfigSistema; version: number; datos: Record<string, unknown> }> {
  const parsed = EntradaActualizarSeccion.parse(entrada)
  if (CLAVES_EDITORIALES.has(parsed.clave)) {
    autorizar(ctx.actor, 'gestionar_contenido_portal')
  } else {
    autorizar(ctx.actor, 'gestionar_configuracion_sistema')
  }

  const datosValidados = ESQUEMA_POR_CLAVE[parsed.clave].parse(parsed.datos) as Record<string, unknown>

  return enTransaccion(ctx, async (tx) => {
    const [existente] = await tx
      .select()
      .from(configuracionSistema)
      .where(eq(configuracionSistema.clave, parsed.clave))
      .for('update')

    let versionNueva = 1
    if (existente) {
      versionNueva = existente.version + 1
      await tx
        .update(configuracionSistema)
        .set({
          version: versionNueva,
          datos: datosValidados,
          motivoUltimoCambio: parsed.motivo,
          updatedAt: ctx.ahora,
          updatedBy: idDelActor(ctx.actor),
        })
        .where(eq(configuracionSistema.id, existente.id))
    } else {
      await tx.insert(configuracionSistema).values({
        clave: parsed.clave,
        version: 1,
        datos: datosValidados,
        motivoUltimoCambio: parsed.motivo,
        updatedAt: ctx.ahora,
        updatedBy: idDelActor(ctx.actor),
      })
    }

    await registrarBitacora(tx, ctx, {
      accion: 'configuracion_actualizada',
      tabla: 'configuracion_sistema',
      registroId: parsed.clave,
      detalle: { clave: parsed.clave, version: versionNueva, motivo: parsed.motivo },
    })

    return { clave: parsed.clave, version: versionNueva, datos: datosValidados }
  })
}

export interface EventoHistorialConfig {
  auditLogId: number
  ocurridoAt: Date
  accion: string
  clave: string | null
  version: number | null
  motivo: string | null
  actorNombre: string | null
  actorEmail: string | null
  cambios: CambioAudit[]
  tieneSnapshotRestaurable: boolean
}

/** Lista el historial auditable de cambios en `configuracion_sistema` para inspección y rollback. */
export async function listarHistorialConfiguracion(
  ctx: Contexto,
  filtro?: { clave?: ClaveConfigSistema | null; limite?: number },
): Promise<EventoHistorialConfig[]> {
  autorizar(ctx.actor, 'gestionar_configuracion_sistema')
  const limite = Math.min(Math.max(filtro?.limite ?? 40, 1), 150)

  const filas = await ctx.db
    .select({
      id: auditLog.id,
      ocurridoAt: auditLog.ocurridoAt,
      accion: auditLog.accion,
      antes: auditLog.antes,
      despues: auditLog.despues,
      actorNombre: usuarios.name,
      actorEmail: usuarios.email,
    })
    .from(auditLog)
    .leftJoin(usuarios, eq(usuarios.id, auditLog.usuarioId))
    .where(eq(auditLog.tabla, 'configuracion_sistema'))
    .orderBy(desc(auditLog.id))
    .limit(limite)

  const resultados: EventoHistorialConfig[] = []
  for (const r of filas) {
    const antesObj = r.antes && typeof r.antes === 'object' ? (r.antes as Record<string, unknown>) : null
    const despuesObj = r.despues && typeof r.despues === 'object' ? (r.despues as Record<string, unknown>) : null
    const fuente = despuesObj ?? antesObj
    const claveRow = typeof fuente?.clave === 'string' ? fuente.clave : null
    if (filtro?.clave && claveRow !== filtro.clave) continue
    const versionRow = typeof fuente?.version === 'number' ? fuente.version : null
    const motivoRow =
      typeof fuente?.motivo_ultimo_cambio === 'string'
        ? fuente.motivo_ultimo_cambio
        : typeof fuente?.motivo === 'string'
          ? fuente.motivo
          : null
    const datosAntes = antesObj?.datos && typeof antesObj.datos === 'object' ? (antesObj.datos as Record<string, unknown>) : null
    const datosDespues = despuesObj?.datos && typeof despuesObj.datos === 'object' ? (despuesObj.datos as Record<string, unknown>) : null
    resultados.push({
      auditLogId: r.id,
      ocurridoAt: r.ocurridoAt,
      accion: r.accion,
      clave: claveRow,
      version: versionRow,
      motivo: motivoRow,
      actorNombre: r.actorNombre,
      actorEmail: r.actorEmail,
      cambios: datosAntes || datosDespues ? calcularCambiosAudit(datosAntes, datosDespues) : [],
      tieneSnapshotRestaurable: Boolean(claveRow && (datosDespues || datosAntes)),
    })
  }
  return resultados
}

const EntradaRestaurarConfig = z.strictObject({
  auditLogId: id,
  origen: z.enum(['antes', 'despues']).default('despues'),
  motivo: texto(240).min(5, 'Indica el motivo de la restauración.'),
})

/** Restaura una versión anterior de una sección de configuración desde la bitácora inmutable (solo `admin`). */
export async function restaurarVersionConfiguracion(
  ctx: Contexto,
  entrada: unknown,
): Promise<{ clave: ClaveConfigSistema; version: number }> {
  autorizar(ctx.actor, 'gestionar_configuracion_sistema')
  const parsed = EntradaRestaurarConfig.parse(entrada)

  const [evento] = await ctx.db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.id, parsed.auditLogId), eq(auditLog.tabla, 'configuracion_sistema')))
  if (!evento) {
    throw new ErrorDeNegocio('evento_no_encontrado', 'No se encontró ese registro histórico de configuración.')
  }

  const snapshot = (parsed.origen === 'antes' ? evento.antes : evento.despues) as Record<string, unknown> | null
  const claveRaw = snapshot?.clave
  const datosRaw = snapshot?.datos
  if (typeof claveRaw !== 'string' || !CLAVES_CONFIG_SISTEMA.includes(claveRaw as ClaveConfigSistema) || !datosRaw || typeof datosRaw !== 'object') {
    throw new ErrorDeNegocio('snapshot_invalido', 'El registro seleccionado no contiene una configuración restaurable.')
  }
  const claveSeccion = claveRaw as ClaveConfigSistema
  const res = await actualizarConfiguracionSeccion(ctx, {
    clave: claveSeccion,
    datos: datosRaw as Record<string, unknown>,
    motivo: `Restauración desde bitácora #${parsed.auditLogId}: ${parsed.motivo}`,
  })
  return { clave: res.clave, version: res.version }
}

/**
 * Resuelve la política financiera vigente para formalizar nuevas ventas:
 * combina `POLITICA_FINANCIERA_VIGENTE` → override global `configuracion_sistema('politica_financiera')`
 * → override opcional del desarrollo (`desarrollos.politicaOverride`).
 */
export async function resolverPoliticaFinancieraVigente(
  db: Db,
  desarrolloId?: number,
): Promise<esquema.PoliticaFinancieraSnapshot> {
  const [filaGlobal] = await db
    .select({ datos: configuracionSistema.datos })
    .from(configuracionSistema)
    .where(eq(configuracionSistema.clave, 'politica_financiera'))

  const globalCfg = parsearSeguro(
    EsquemaConfigPoliticaFinanciera,
    filaGlobal?.datos,
    CONFIG_POLITICA_FINANCIERA_DEFAULT,
  )

  let override: esquema.PoliticaDesarrolloOverride | null = null
  if (desarrolloId) {
    const [d] = await db
      .select({ politicaOverride: desarrollos.politicaOverride })
      .from(desarrollos)
      .where(eq(desarrollos.id, desarrolloId))
    override = d?.politicaOverride ?? null
  }

  return {
    version: globalCfg.version,
    recargoEnAbonosParciales: POLITICA_FINANCIERA_VIGENTE.recargoEnAbonosParciales,
    ordenAplicacion: POLITICA_FINANCIERA_VIGENTE.ordenAplicacion,
    excedentePago: POLITICA_FINANCIERA_VIGENTE.excedentePago,
    diasPorVencer: override?.diasPorVencer ?? globalCfg.diasPorVencer,
    devolucion: {
      version: globalCfg.devolucion.version,
      umbralPctSobrePrecio: override?.devolucionUmbralPctSobrePrecio ?? globalCfg.devolucion.umbralPctSobrePrecio,
      porcentajeDevolucionSobrePrecio:
        override?.devolucionPorcentajeSobrePrecio ?? globalCfg.devolucion.porcentajeDevolucionSobrePrecio,
      base: override?.devolucionBase ?? globalCfg.devolucion.base,
      devolverApartadoVencido: globalCfg.devolucion.devolverApartadoVencido,
      devolverEngancheVencido: globalCfg.devolucion.devolverEngancheVencido,
    },
    convenios: {
      maxConveniosEnVentana: override?.maxConveniosEnVentana ?? globalCfg.convenios.maxConveniosEnVentana,
      ventanaMesesMoviles: override?.ventanaMesesMoviles ?? globalCfg.convenios.ventanaMesesMoviles,
      contarCancelados: globalCfg.convenios.contarCancelados,
    },
  }
}
