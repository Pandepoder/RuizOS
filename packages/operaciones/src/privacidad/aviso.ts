/**
 * @module @ruiz/operaciones/privacidad/aviso
 * Aviso de Privacidad Integral versionado e inmutable (`avisos_privacidad`), con fallback
 * determinista (`AVISO_PRIVACIDAD_ACTUAL`) y generación de constancia PDF sin metadatos personales.
 */

import { createHash } from 'node:crypto'
import { autorizar, puede } from '@ruiz/auth'
import { type Db, type Tx, esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { texto, textoLargo } from '../catalogo/esquemas'
import { type Contexto, idDelActor } from '../contexto'
import type { ServicioAlmacenamiento } from '../infra/almacenamiento'
import { exigirDentroDeLimite } from '../infra/limites'
import { generarPdfAvisoPrivacidad } from '../infra/pdf/aviso-privacidad'
import { enTransaccion, registrarBitacora } from '../transaccion'

const { avisosPrivacidad } = esquema

export type AvisoPrivacidadRegistro = typeof avisosPrivacidad.$inferSelect

export interface AvisoPrivacidadDatos {
  version: string
  responsable: string
  domicilio: string
  correoArco: string
  finalidadesPrimarias: readonly string[]
  finalidadesSecundarias: readonly string[]
  transferencias: readonly string[]
}

export const AVISO_PRIVACIDAD_ACTUAL = {
  version: 'JU-FO-001 REV 1',
  responsable: 'OTRU ASOCIADOS S.A. DE C.V.',
  domicilio: 'Calle Paseo Loma Norte #7806, Colonia Loma Dorada, C.P. 45402, Tonalá, Jalisco, México',
  correoArco: 'privacidad@ruizinmobiliaria.com',
  finalidadesPrimarias: [
    'Identificarle y autenticar su identidad en oficinas y en el portal de clientes.',
    'Integrar su expediente, gestionar contratos de promesa de compraventa, cesiones, convenios y devoluciones.',
    'Administrar cobranza, emisión de comprobantes, recargos y conciliación de pagos (propios y en pasarela).',
    'Cumplir con las obligaciones previstas en la LFPIORPI y demás disposiciones legales y fiscales aplicables.',
    'Contactar a su cónyuge o beneficiarios únicamente cuando resulte necesario para la administración o transmisión de derechos del contrato.',
  ],
  finalidadesSecundarias: [
    'Comunicaciones promocionales o informativas sobre nuevos desarrollos de Ruiz Inmobiliaria.',
    'Invitaciones a eventos corporativos y encuestas de satisfacción del servicio.',
  ],
  transferencias: [
    'Pasarela de pagos (Quentli): nombre, correo, teléfono, montos y referencia de cobro para procesar pagos en línea y recordatorios.',
    'Proveedores de infraestructura tecnológica (hosting de aplicaciones, base de datos, almacenamiento privado y correo transaccional) como encargados bajo medidas de confidencialidad y cifrado.',
  ],
} as const

/**
 * Calcula la huella SHA-256 canónica (64 hex) del contenido completo del Aviso de Privacidad
 * para vincular cada registro de `consentimientos` al texto exacto aceptado por el titular (M-42).
 */
export function calcularHashContenidoAviso(aviso: AvisoPrivacidadDatos): string {
  const canonico = JSON.stringify({
    version: aviso.version.trim(),
    responsable: aviso.responsable.trim(),
    domicilio: aviso.domicilio.trim(),
    correoArco: aviso.correoArco.trim().toLowerCase(),
    finalidadesPrimarias: aviso.finalidadesPrimarias.map((f) => f.trim()),
    finalidadesSecundarias: aviso.finalidadesSecundarias.map((f) => f.trim()),
    transferencias: aviso.transferencias.map((t) => t.trim()),
  })
  return createHash('sha256').update(canonico, 'utf8').digest('hex')
}

/**
 * Devuelve el aviso de privacidad vigente registrado en `avisos_privacidad`; si aún no se
 * ha publicado ninguna versión en base de datos, usa `AVISO_PRIVACIDAD_ACTUAL` con la versión
 * de entorno como respaldo. Incluye su huella `contenidoHash` (SHA-256).
 */
export async function obtenerAvisoPrivacidadVigente(
  db: Db | Tx,
  versionFallback: string = AVISO_PRIVACIDAD_ACTUAL.version,
): Promise<AvisoPrivacidadDatos & { id: number | null; publicadoAt: Date | null; contenidoHash: string }> {
  const [vigente] = await db
    .select()
    .from(avisosPrivacidad)
    .where(eq(avisosPrivacidad.vigente, true))
    .orderBy(desc(avisosPrivacidad.id))
    .limit(1)

  if (vigente) {
    const datos: AvisoPrivacidadDatos = {
      version: vigente.version,
      responsable: vigente.responsable,
      domicilio: vigente.domicilio,
      correoArco: vigente.correoArco,
      finalidadesPrimarias: vigente.finalidadesPrimarias,
      finalidadesSecundarias: vigente.finalidadesSecundarias,
      transferencias: vigente.transferencias,
    }
    return {
      id: vigente.id,
      ...datos,
      publicadoAt: vigente.publicadoAt,
      contenidoHash: calcularHashContenidoAviso(datos),
    }
  }

  const respaldo: AvisoPrivacidadDatos = {
    ...AVISO_PRIVACIDAD_ACTUAL,
    version: versionFallback,
  }
  return {
    id: null,
    ...respaldo,
    publicadoAt: null,
    contenidoHash: calcularHashContenidoAviso(respaldo),
  }
}

/** Busca una versión histórica exacta del Aviso de Privacidad (para evidencia de consentimientos y ARCO). */
export async function obtenerAvisoPrivacidadPorVersion(
  db: Db | Tx,
  version: string,
): Promise<(AvisoPrivacidadDatos & { contenidoHash: string }) | null> {
  const limpia = version.trim()
  if (!limpia) return null
  const [row] = await db.select().from(avisosPrivacidad).where(eq(avisosPrivacidad.version, limpia))
  if (row) {
    const datos: AvisoPrivacidadDatos = {
      version: row.version,
      responsable: row.responsable,
      domicilio: row.domicilio,
      correoArco: row.correoArco,
      finalidadesPrimarias: row.finalidadesPrimarias,
      finalidadesSecundarias: row.finalidadesSecundarias,
      transferencias: row.transferencias,
    }
    return {
      ...datos,
      contenidoHash: calcularHashContenidoAviso(datos),
    }
  }
  if (limpia === AVISO_PRIVACIDAD_ACTUAL.version) {
    return {
      ...AVISO_PRIVACIDAD_ACTUAL,
      contenidoHash: calcularHashContenidoAviso(AVISO_PRIVACIDAD_ACTUAL),
    }
  }
  return null
}

/** Lista todas las versiones publicadas del Aviso de Privacidad (más reciente primero). */
export async function listarVersionesAvisoPrivacidad(ctx: Contexto): Promise<AvisoPrivacidadRegistro[]> {
  if (!puede(ctx.actor, 'gestionar_configuracion_sistema')) {
    autorizar(ctx.actor, 'gestionar_arco')
  }
  return ctx.db.select().from(avisosPrivacidad).orderBy(desc(avisosPrivacidad.id))
}

const EntradaPublicarAviso = z.strictObject({
  version: texto(60).min(3, 'Indica el código de versión (ej. JU-FO-001 REV 2).'),
  responsable: texto(200).min(3),
  domicilio: texto(300).min(8),
  correoArco: z.email().max(120),
  finalidadesPrimarias: z.array(textoLargo(600).min(8)).min(1).max(20),
  finalidadesSecundarias: z.array(textoLargo(600).min(8)).max(20),
  transferencias: z.array(textoLargo(600).min(8)).max(20),
  motivo: texto(240).min(5, 'Explica el motivo de la nueva versión legal.'),
})

/**
 * Publica una nueva versión inmutable del Aviso de Privacidad (solo `admin`).
 * Desmarca la versión vigente anterior sin alterar su contenido y exige nuevo consentimiento
 * a los clientes del portal al iniciar sesión.
 */
export async function publicarNuevaVersionAvisoPrivacidad(
  ctx: Contexto,
  entrada: unknown,
): Promise<AvisoPrivacidadRegistro> {
  const datos = EntradaPublicarAviso.parse(entrada)
  autorizar(ctx.actor, 'gestionar_configuracion_sistema')

  return enTransaccion(ctx, async (tx) => {
    const [duplicada] = await tx
      .select({ id: avisosPrivacidad.id })
      .from(avisosPrivacidad)
      .where(eq(avisosPrivacidad.version, datos.version))
    if (duplicada) {
      throw new ErrorDeNegocio('aviso_version_duplicada', `Ya existe una versión de aviso "${datos.version}".`)
    }

    await tx.update(avisosPrivacidad).set({ vigente: false }).where(eq(avisosPrivacidad.vigente, true))

    const [creado] = await tx
      .insert(avisosPrivacidad)
      .values({
        version: datos.version,
        responsable: datos.responsable,
        domicilio: datos.domicilio,
        correoArco: datos.correoArco,
        finalidadesPrimarias: datos.finalidadesPrimarias,
        finalidadesSecundarias: datos.finalidadesSecundarias,
        transferencias: datos.transferencias,
        vigente: true,
        publicadoPor: idDelActor(ctx.actor),
        publicadoAt: ctx.ahora,
      })
      .returning()

    await registrarBitacora(tx, ctx, {
      accion: 'aviso_privacidad_publicado',
      tabla: 'avisos_privacidad',
      registroId: String(creado!.id),
      detalle: { version: datos.version, motivo: datos.motivo },
    })

    return creado!
  })
}

export async function obtenerPdfAvisoPrivacidad(
  version: string = AVISO_PRIVACIDAD_ACTUAL.version,
  db?: Db,
): Promise<Uint8Array> {
  if (db) {
    const porVersion = await obtenerAvisoPrivacidadPorVersion(db, version)
    if (porVersion) return generarPdfAvisoPrivacidad(porVersion)
    const vigente = await obtenerAvisoPrivacidadVigente(db, version)
    return generarPdfAvisoPrivacidad(vigente)
  }
  return generarPdfAvisoPrivacidad({ ...AVISO_PRIVACIDAD_ACTUAL, version })
}

export interface ResultadoPdfAvisoCacheado {
  pdf: Uint8Array
  version: string
  contenidoHash: string
  etag: string
  desdeCache: boolean
}

function esPdfValido(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  )
}

/**
 * Obtiene el PDF público del Aviso de Privacidad vigente desde la caché compartida en
 * `almacenamiento` (`.storage`/S3, stateless entre réplicas) indexada por `contenidoHash`,
 * aplicando límite de peticiones en PostgreSQL (`limites_peticiones`) y devolviendo `ETag` (M-43).
 */
export async function obtenerPdfAvisoPrivacidadCacheado(p: {
  db: Db
  almacenamiento: ServicioAlmacenamiento
  versionFallback?: string
  ip?: string
  ahora?: Date
}): Promise<ResultadoPdfAvisoCacheado> {
  if (p.ip) {
    await exigirDentroDeLimite({
      db: p.db,
      clave: `aviso-pdf:ip:${p.ip}`,
      ventanaSegundos: 60,
      maximo: 20,
      ahora: p.ahora ?? new Date(),
    })
  }

  const aviso = await obtenerAvisoPrivacidadVigente(p.db, p.versionFallback ?? AVISO_PRIVACIDAD_ACTUAL.version)
  const claveCache = `cache/aviso-privacidad/${aviso.contenidoHash}.pdf`
  const etag = `"aviso-${aviso.contenidoHash.slice(0, 24)}"`

  try {
    const existente = await p.almacenamiento.leer(claveCache)
    if (esPdfValido(existente)) {
      return {
        pdf: existente,
        version: aviso.version,
        contenidoHash: aviso.contenidoHash,
        etag,
        desdeCache: true,
      }
    }
  } catch {
    // Miss de caché: se genera una sola vez para este contenidoHash y se persiste abajo.
  }

  const pdf = await generarPdfAvisoPrivacidad(aviso)
  try {
    await p.almacenamiento.guardar({ clave: claveCache, bytes: pdf, mime: 'application/pdf' })
  } catch {
    // Degradación segura si el almacenamiento está momentáneamente en solo lectura.
  }

  return {
    pdf,
    version: aviso.version,
    contenidoHash: aviso.contenidoHash,
    etag,
    desdeCache: false,
  }
}
