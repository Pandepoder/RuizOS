/**
 * @module @ruiz/db/esquema/documentos
 * Repositorio documental con huella SHA-256 (`documentos`), plantillas versionadas (`plantillas_contrato`)
 * y contratos generados o firmados (`contratos`).
 */
import { sql } from 'drizzle-orm'
import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'
import { desarrollos } from './catalogo'
import { ventas } from './ventas'

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity()
const momento = (nombre: string) => timestamp(nombre, { withTimezone: true })
const usuario = (nombre: string) => text(nombre).references(() => usuarios.id, { onDelete: 'restrict' })

export const entidadDocumento = pgEnum('entidad_documento', ['cliente', 'venta', 'traspaso', 'contrato'])
export const estadoDocumento = pgEnum('estado_documento', ['activo', 'cancelado'])

export const documentos = pgTable(
  'documentos',
  {
    id: id(),
    entidad: entidadDocumento('entidad').notNull(),
    entidadId: bigint('entidad_id', { mode: 'number' }).notNull(),
    tipo: text('tipo').notNull(),
    storageKey: text('storage_key').notNull(),
    nombreOriginal: text('nombre_original').notNull(),
    mime: text('mime').notNull(),
    tamanoBytes: bigint('tamano_bytes', { mode: 'number' }).notNull(),
    sha256: text('sha256').notNull(),
    subidoPor: usuario('subido_por'),
    estado: estadoDocumento('estado').notNull().default('activo'),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('documentos_storage_key_unico').on(t.storageKey),
    index('documentos_entidad_idx').on(t.entidad, t.entidadId),
    check('documentos_tamano_positivo', sql`${t.tamanoBytes} > 0`),
  ],
)

export const tipoPlantillaContrato = pgEnum('tipo_plantilla_contrato', ['venta', 'convenio', 'traspaso'])

export interface TextosPlantillaContrato {
  titulo: string
  vendedorRepresentante: string
  vendedorDomicilio: string
  vendedorEmail: string
  vendedorTelefono: string
  antecedentesPropiedad: string[]
  clausulasAdicionales: string[]
}

export const plantillasContrato = pgTable(
  'plantillas_contrato',
  {
    id: id(),
    nombre: text('nombre').notNull(),
    desarrolloId: bigint('desarrollo_id', { mode: 'number' }).references(() => desarrollos.id, { onDelete: 'restrict' }),
    tipo: tipoPlantillaContrato('tipo').notNull().default('venta'),
    version: integer('version').notNull(),
    componente: text('componente').notNull().default('promesa_compraventa_v1'),
    textos: jsonb('textos').$type<TextosPlantillaContrato>().notNull(),
    activa: boolean('activa').notNull().default(true),
    createdAt: momento('created_at').notNull().defaultNow(),
    createdBy: usuario('created_by'),
  },
  (t) => [uniqueIndex('plantillas_contrato_nombre_version_unico').on(t.nombre, t.version)],
)

export const estadoContrato = pgEnum('estado_contrato', ['borrador', 'generado', 'firmado', 'cancelado'])

export const contratos = pgTable(
  'contratos',
  {
    id: id(),
    ventaId: bigint('venta_id', { mode: 'number' })
      .notNull()
      .references(() => ventas.id, { onDelete: 'restrict' }),
    plantillaId: bigint('plantilla_id', { mode: 'number' })
      .notNull()
      .references(() => plantillasContrato.id, { onDelete: 'restrict' }),
    plantillaVersion: integer('plantilla_version').notNull(),
    datos: jsonb('datos').$type<Record<string, unknown>>().notNull(),
    pdfStorageKey: text('pdf_storage_key'),
    pdfSha256: text('pdf_sha256'),
    estado: estadoContrato('estado').notNull().default('generado'),
    firmadoDocumentoId: bigint('firmado_documento_id', { mode: 'number' }).references(() => documentos.id, { onDelete: 'restrict' }),
    firmadoAt: momento('firmado_at'),
    generadoPor: usuario('generado_por'),
    canceladoMotivo: text('cancelado_motivo'),
    canceladoPor: usuario('cancelado_por'),
    canceladoAt: momento('cancelado_at'),
    createdAt: momento('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('contratos_venta_idx').on(t.ventaId),
    check('contratos_firmado_coherente', sql`(${t.estado} <> 'firmado') OR (${t.firmadoDocumentoId} IS NOT NULL AND ${t.firmadoAt} IS NOT NULL)`),
    check('contratos_cancelado_coherente', sql`(${t.estado} = 'cancelado') = (${t.canceladoAt} IS NOT NULL) AND (${t.estado} = 'cancelado') = (${t.canceladoMotivo} IS NOT NULL)`),
  ],
)
