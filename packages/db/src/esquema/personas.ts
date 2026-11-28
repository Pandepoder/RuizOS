/**
 * @module @ruiz/db/esquema/personas
 * Expedientes titulares (`clientes`) con validación SQL de cifrado AES-256-GCM e índices HMAC,
 * y tabla `beneficiarios` con porcentajes validados entre 0 y 100.
 */
import { sql } from 'drizzle-orm'
import { bigint, check, index, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { usuarios } from './auth'

export interface Domicilio {
  calle?: string | null
  numeroExterior?: string | null
  numeroInterior?: string | null
  colonia?: string | null
  municipio?: string | null
  estado?: string | null
  codigoPostal?: string | null
}

export const estadoCliente = pgEnum('estado_cliente', ['activo', 'inactivo', 'anonimizado'])

/**
 * Expediente del cliente. Clasificación de cada dato en la skill `privacidad-datos-ruiz`.
 *
 * RESTRINGIDO (CURP, RFC, clave de elector): se guarda cifrado por la aplicación
 * (`v1.iv.etiqueta.cifrado`); la base nunca ve el dato en claro. `*_indice` es un HMAC
 * para detectar duplicados y buscar por valor exacto.
 */
export const clientes = pgTable(
  'clientes',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    nombre: text('nombre').notNull(),
    apellidoPaterno: text('apellido_paterno').notNull(),
    apellidoMaterno: text('apellido_materno'),
    email: text('email'),
    telefono: text('telefono'),
    telefonoAlt: text('telefono_alt'),
    domicilio: jsonb('domicilio').$type<Domicilio>(),
    domicilioCobro: jsonb('domicilio_cobro').$type<Domicilio>(),
    estadoCivil: text('estado_civil'),
    regimenMatrimonial: text('regimen_matrimonial'),
    conyugeNombre: text('conyuge_nombre'),
    lugarNacimiento: text('lugar_nacimiento'),
    curpCifrado: text('curp_cifrado'),
    curpIndice: text('curp_indice'),
    rfcCifrado: text('rfc_cifrado'),
    rfcIndice: text('rfc_indice'),
    claveElectorCifrada: text('clave_elector_cifrada'),
    /** Cuenta del portal. Se liga SOLO al aceptar una invitación (C-04). */
    usuarioId: text('usuario_id')
      .unique()
      .references(() => usuarios.id, { onDelete: 'restrict' }),
    /** Quién lo captó. Define el alcance "propios" del vendedor externo. */
    vendedorUsuarioId: text('vendedor_usuario_id').references(() => usuarios.id, { onDelete: 'restrict' }),
    quentliCustomerId: text('quentli_customer_id'),
    estado: estadoCliente('estado').notNull().default('activo'),
    anonimizadoAt: timestamp('anonimizado_at', { withTimezone: true }),
    anonimizadoMotivo: text('anonimizado_motivo'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: text('created_by').references(() => usuarios.id, { onDelete: 'restrict' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('clientes_email_unico').on(sql`lower(${t.email})`).where(sql`${t.estado} = 'activo' AND ${t.email} IS NOT NULL`),
    uniqueIndex('clientes_curp_unica').on(t.curpIndice).where(sql`${t.estado} <> 'anonimizado' AND ${t.curpIndice} IS NOT NULL`),
    index('clientes_vendedor_idx').on(t.vendedorUsuarioId),
    index('clientes_nombre_idx').on(t.apellidoPaterno, t.apellidoMaterno, t.nombre),
    index('clientes_rfc_idx').on(t.rfcIndice),
    // Cifrado e índice van juntos: no puede existir uno sin el otro.
    check('clientes_curp_coherente', sql`(${t.curpCifrado} IS NULL) = (${t.curpIndice} IS NULL)`),
    check('clientes_rfc_coherente', sql`(${t.rfcCifrado} IS NULL) = (${t.rfcIndice} IS NULL)`),
    // Lo cifrado tiene forma de cifrado: un dato en claro no entra ni por error.
    check(
      'clientes_restringidos_cifrados',
      sql`coalesce(${t.curpCifrado}, 'v1.a.b.c') ~ '^v[0-9]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$' AND coalesce(${t.rfcCifrado}, 'v1.a.b.c') ~ '^v[0-9]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$' AND coalesce(${t.claveElectorCifrada}, 'v1.a.b.c') ~ '^v[0-9]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+$'`,
    ),
  ],
)

/** Datos de terceros: el aviso de privacidad debe mencionarlos. */
export const beneficiarios = pgTable(
  'beneficiarios',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    clienteId: bigint('cliente_id', { mode: 'number' })
      .notNull()
      .references(() => clientes.id, { onDelete: 'restrict' }),
    nombre: text('nombre').notNull(),
    parentesco: text('parentesco'),
    porcentaje: numeric('porcentaje', { precision: 5, scale: 2 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('beneficiarios_cliente_idx').on(t.clienteId), check('beneficiarios_porcentaje_valido', sql`${t.porcentaje} > 0 AND ${t.porcentaje} <= 100`)],
)
