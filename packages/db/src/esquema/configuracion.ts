/**
 * @module @ruiz/db/esquema/configuracion
 * Personalización gobernable y auditada del sistema:
 * - `medios_publicos`: imágenes públicas separadas del repositorio privado de expedientes/PII.
 * - `configuracion_sistema`: configuración institucional, contacto, portada, correos y políticas.
 * - `noticias_portal` y `bloques_portal`: CMS tipado para el portal público.
 * - `avisos_privacidad`: versiones inmutables de avisos de privacidad LFPDPPP.
 */
import { sql } from 'drizzle-orm'
import { bigint, boolean, check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity()
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })
const usuario = (nombre: string) => text(nombre).references(() => usuarios.id, { onDelete: 'restrict' })

export const entidadMedioPublico = pgEnum('entidad_medio_publico', [
  'desarrollo',
  'sitio',
  'noticia',
  'banner',
  'etapa',
  'tipologia',
])

export const rolMedioPublico = pgEnum('rol_medio_publico', ['hero', 'galeria', 'amenidad', 'portada', 'logo'])
export const estadoMedioPublico = pgEnum('estado_medio_publico', ['activo', 'archivado'])

/**
 * Medios públicos del portal (fotos de desarrollos, banners, noticias, logos).
 * Nunca se mezclan con `documentos` (expedientes PII/contratos): tienen tabla, prefijo `publico/`
 * y endpoint dedicado. Sin borrado físico (solo archivado).
 */
export const mediosPublicos = pgTable(
  'medios_publicos',
  {
    id: id(),
    entidad: entidadMedioPublico('entidad').notNull(),
    entidadId: bigint('entidad_id', { mode: 'number' }),
    rol: rolMedioPublico('rol').notNull().default('galeria'),
    orden: integer('orden').notNull().default(0),
    titulo: text('titulo'),
    subtitulo: text('subtitulo'),
    altText: text('alt_text').notNull(),
    storageKey: text('storage_key').notNull(),
    nombreOriginal: text('nombre_original').notNull(),
    mime: text('mime').notNull(),
    tamanoBytes: bigint('tamano_bytes', { mode: 'number' }).notNull(),
    sha256: text('sha256').notNull(),
    estado: estadoMedioPublico('estado').notNull().default('activo'),
    subidoPor: usuario('subido_por'),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('medios_publicos_storage_key_unico').on(t.storageKey),
    index('medios_publicos_entidad_idx').on(t.entidad, t.entidadId, t.estado, t.orden),
    check('medios_publicos_tamano_positivo', sql`${t.tamanoBytes} > 0`),
    check('medios_publicos_orden_no_negativo', sql`${t.orden} >= 0`),
  ],
)

/** Configuración global por sección (identidad, contacto, nosotros, financiamiento, portada, correos, politica_financiera). */
export const configuracionSistema = pgTable(
  'configuracion_sistema',
  {
    id: id(),
    clave: text('clave').notNull(),
    version: integer('version').notNull().default(1),
    datos: jsonb('datos').$type<Record<string, unknown>>().notNull(),
    motivoUltimoCambio: text('motivo_ultimo_cambio'),
    updatedAt: momento('updated_at').notNull().defaultNow(),
    updatedBy: usuario('updated_by'),
  },
  (t) => [
    uniqueIndex('configuracion_sistema_clave_unica').on(t.clave),
    check('configuracion_sistema_version_positiva', sql`${t.version} >= 1`),
  ],
)

export const estadoNoticiaPortal = pgEnum('estado_noticia_portal', ['borrador', 'publicada', 'archivada'])

/** Noticias editoriales administrables para el portal público. */
export const noticiasPortal = pgTable(
  'noticias_portal',
  {
    id: id(),
    slug: text('slug').notNull(),
    categoria: text('categoria').notNull(),
    medio: text('medio').notNull(),
    fechaPublicacion: date('fecha_publicacion').notNull(),
    titulo: text('titulo').notNull(),
    resumen: text('resumen').notNull(),
    contenido: jsonb('contenido').$type<string[]>().notNull(),
    medioId: bigint('medio_id', { mode: 'number' }).references(() => mediosPublicos.id, { onDelete: 'restrict' }),
    imagenFallback: text('imagen_fallback'),
    estado: estadoNoticiaPortal('estado').notNull().default('borrador'),
    destacada: boolean('destacada').notNull().default(false),
    createdBy: usuario('created_by'),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('noticias_portal_slug_unico').on(t.slug),
    index('noticias_portal_estado_fecha_idx').on(t.estado, t.fechaPublicacion),
  ],
)

export const tipoBloquePortal = pgEnum('tipo_bloque_portal', ['banner', 'faq', 'etapa_consolidada', 'tipologia', 'hero_slide'])

/** Bloques estructurados editables del portal público (banners, FAQs, etapas consolidadas, tipologías, slides). */
export const bloquesPortal = pgTable(
  'bloques_portal',
  {
    id: id(),
    tipo: tipoBloquePortal('tipo').notNull(),
    clave: text('clave').notNull(),
    orden: integer('orden').notNull().default(0),
    activo: boolean('activo').notNull().default(true),
    datos: jsonb('datos').$type<Record<string, unknown>>().notNull(),
    medioId: bigint('medio_id', { mode: 'number' }).references(() => mediosPublicos.id, { onDelete: 'restrict' }),
    createdBy: usuario('created_by'),
    createdAt: momento('created_at').notNull().defaultNow(),
    updatedAt: momento('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('bloques_portal_tipo_clave_unico').on(t.tipo, t.clave),
    index('bloques_portal_tipo_activo_orden_idx').on(t.tipo, t.activo, t.orden),
    check('bloques_portal_orden_no_negativo', sql`${t.orden} >= 0`),
  ],
)

/**
 * Versiones inmutables del Aviso de Privacidad LFPDPPP.
 * Una vez publicada una versión, su texto legal no puede alterarse ni borrarse; solo cambia `vigente`
 * al publicar una versión nueva.
 */
export const avisosPrivacidad = pgTable(
  'avisos_privacidad',
  {
    id: id(),
    version: text('version').notNull(),
    responsable: text('responsable').notNull(),
    domicilio: text('domicilio').notNull(),
    correoArco: text('correo_arco').notNull(),
    finalidadesPrimarias: jsonb('finalidades_primarias').$type<string[]>().notNull(),
    finalidadesSecundarias: jsonb('finalidades_secundarias').$type<string[]>().notNull(),
    transferencias: jsonb('transferencias').$type<string[]>().notNull(),
    vigente: boolean('vigente').notNull().default(true),
    publicadoPor: usuario('publicado_por'),
    publicadoAt: momento('publicado_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('avisos_privacidad_version_unica').on(t.version),
    uniqueIndex('avisos_privacidad_un_vigente').on(t.vigente).where(sql`${t.vigente} = true`),
  ],
)
