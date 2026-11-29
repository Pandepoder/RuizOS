/**
 * @module @ruiz/operaciones/contratos
 * Generación, versionado inmutable, firma y descarga PDF de contratos de promesa
 * de compraventa e instrumentación de plantillas jurídicas.
 */

import { randomUUID } from 'node:crypto'
import { ErrorDePermiso, autorizar } from '@ruiz/auth'
import { type Tx, esquema } from '@ruiz/db'
import { ErrorDeNegocio, formatearMxn, hoyMx } from '@ruiz/dominio'
import { and, asc, desc, eq, gte, isNull, ne } from 'drizzle-orm'
import { z } from 'zod'
import { id, opcional, texto, textoLargo } from '../catalogo/esquemas'
import { obtenerConfiguracionPublica } from '../configuracion/sistema'
import { type Contexto, idDelActor } from '../contexto'
import { type ServicioAlmacenamiento, calcularSha256Hex, generarClaveStorage, validarArchivoSubido, verificarIntegridadBytes } from '../infra/almacenamiento'
import { logger } from '../infra/logger'
import { generarPdfContratoVenta } from '../infra/pdf/contrato-venta'
import { controlarAccesoSensibleStaff } from '../privacidad/antifiltracion'
import { enTransaccion, registrarBitacora } from '../transaccion'

const { beneficiarios, clientes, contratos, cuotas, desarrollos, documentos, lotes, plantillasContrato, traspasos, ventas } = esquema

export type PlantillaContrato = typeof plantillasContrato.$inferSelect
export type Contrato = typeof contratos.$inferSelect

const TEXTOS_PLANTILLA_BASE: esquema.TextosPlantillaContrato = {
  titulo: 'CONTRATO DE PROMESA DE COMPRAVENTA',
  vendedorRepresentante: 'OTRU ASOCIADOS S.A. DE C.V. (RUIZ INMOBILIARIA)',
  vendedorDomicilio: 'Calle Paseo Loma Norte #7806, Col. Loma Dorada, Tonalá, Jalisco',
  vendedorEmail: 'ventas@ruizinmobiliaria.com',
  vendedorTelefono: '33 3502 1654',
  antecedentesPropiedad: [
    'EL PROMITENTE VENDEDOR manifiesta contar con las facultades legales y documentales para prometer en venta el lote objeto del presente instrumento, libre de todo gravamen.',
  ],
  clausulasAdicionales: [
    'CUARTA (CESIÓN Y TRASPASO). Cualquier cesión o traspaso de derechos derivados del presente contrato requerirá autorización previa por escrito de EL PROMITENTE VENDEDOR y encontrarse al corriente de sus pagos.',
    'QUINTA (RESCISIÓN). El incumplimiento de tres o más mensualidades facultará a EL PROMITENTE VENDEDOR para rescindir el contrato conforme a la legislación civil aplicable.',
    'SEXTA (JURISDICCIÓN). Para la interpretación y cumplimiento del presente contrato, las partes se someten a los tribunales competentes del Primer Partido Judicial del Estado de Jalisco.',
  ],
}

/** Crea una plantilla versionada de contrato legal con antecedentes de propiedad y cláusulas adicionales. */
export async function crearPlantillaContrato(ctx: Contexto, entrada: unknown): Promise<PlantillaContrato> {
  const datos = z
    .strictObject({
      nombre: texto(120).min(2),
      desarrolloId: opcional(id),
      tipo: z.enum(esquema.tipoPlantillaContrato.enumValues).default('venta'),
      version: z.coerce.number().int().min(1),
      titulo: texto(200).min(3),
      vendedorRepresentante: texto(200).min(3),
      vendedorDomicilio: texto(300).min(5),
      vendedorEmail: z.email().max(254),
      vendedorTelefono: texto(40).min(5),
      antecedentesPropiedad: z.array(textoLargo(2000)).max(20).default([]),
      clausulasAdicionales: z.array(textoLargo(2000)).max(40).default([]),
    })
    .parse(entrada)
  autorizar(ctx.actor, 'generar_contrato')

  return enTransaccion(ctx, async (tx) => {
    const [creada] = await tx
      .insert(plantillasContrato)
      .values({
        nombre: datos.nombre,
        desarrolloId: datos.desarrolloId,
        tipo: datos.tipo,
        version: datos.version,
        textos: {
          titulo: datos.titulo,
          vendedorRepresentante: datos.vendedorRepresentante,
          vendedorDomicilio: datos.vendedorDomicilio,
          vendedorEmail: datos.vendedorEmail,
          vendedorTelefono: datos.vendedorTelefono,
          antecedentesPropiedad: datos.antecedentesPropiedad,
          clausulasAdicionales: datos.clausulasAdicionales,
        },
        createdBy: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
      })
      .returning()
    return creada!
  })
}

/** Lista todas las plantillas de contrato ordenadas de la más reciente a la más antigua. */
export async function listarPlantillasContrato(ctx: Contexto): Promise<PlantillaContrato[]> {
  autorizar(ctx.actor, 'generar_contrato')
  return ctx.db.select().from(plantillasContrato).orderBy(desc(plantillasContrato.id))
}

const EntradaClonarPlantilla = z.strictObject({
  plantillaOrigenId: id,
  nombre: opcional(texto(120)),
  desarrolloId: opcional(id).optional(),
  version: opcional(z.coerce.number().int().min(1)),
})

/** Clona una plantilla existente a la siguiente versión (o nuevo nombre/desarrollo) sin alterar contratos emitidos. */
export async function clonarPlantillaContrato(ctx: Contexto, entrada: unknown): Promise<PlantillaContrato> {
  const datos = EntradaClonarPlantilla.parse(entrada)
  autorizar(ctx.actor, 'generar_contrato')

  return enTransaccion(ctx, async (tx) => {
    const [origen] = await tx.select().from(plantillasContrato).where(eq(plantillasContrato.id, datos.plantillaOrigenId))
    if (!origen) throw new ErrorDeNegocio('plantilla_no_encontrada', 'La plantilla origen no existe.')

    const nombreFinal = datos.nombre ?? origen.nombre
    let versionFinal = datos.version ?? null
    if (!versionFinal) {
      const mismas = await tx
        .select({ version: plantillasContrato.version })
        .from(plantillasContrato)
        .where(eq(plantillasContrato.nombre, nombreFinal))
        .orderBy(desc(plantillasContrato.version))
        .limit(1)
      versionFinal = (mismas[0]?.version ?? 0) + 1
    }

    const [clonada] = await tx
      .insert(plantillasContrato)
      .values({
        nombre: nombreFinal,
        desarrolloId: datos.desarrolloId === undefined ? origen.desarrolloId : datos.desarrolloId,
        tipo: origen.tipo,
        version: versionFinal,
        componente: origen.componente,
        textos: origen.textos,
        activa: true,
        createdBy: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
      })
      .returning()

    await registrarBitacora(tx, ctx, {
      accion: 'plantilla_contrato_clonada',
      tabla: 'plantillas_contrato',
      registroId: String(clonada!.id),
      detalle: { plantillaOrigenId: origen.id, nombre: nombreFinal, version: versionFinal },
    })

    return clonada!
  })
}

const EntradaAlternarPlantilla = z.strictObject({
  plantillaId: id,
  activa: z.boolean(),
  motivo: texto(240).min(5, 'Indica el motivo del cambio de estado.'),
})

/** Activa o desactiva una plantilla de contrato sin borrarla ni afectar contratos ya emitidos. */
export async function alternarActivaPlantillaContrato(ctx: Contexto, entrada: unknown): Promise<PlantillaContrato> {
  const datos = EntradaAlternarPlantilla.parse(entrada)
  autorizar(ctx.actor, 'generar_contrato')

  return enTransaccion(ctx, async (tx) => {
    const [actualizada] = await tx
      .update(plantillasContrato)
      .set({ activa: datos.activa })
      .where(eq(plantillasContrato.id, datos.plantillaId))
      .returning()
    if (!actualizada) throw new ErrorDeNegocio('plantilla_no_encontrada', 'La plantilla de contrato no existe.')

    await registrarBitacora(tx, ctx, {
      accion: 'plantilla_contrato_estado_cambiado',
      tabla: 'plantillas_contrato',
      registroId: String(actualizada.id),
      detalle: { activa: datos.activa, motivo: datos.motivo },
    })

    return actualizada
  })
}

async function obtenerPlantillaActiva(tx: Tx, ctx: Contexto, desarrolloId: number, plantillaId?: number | null): Promise<PlantillaContrato> {
  if (plantillaId) {
    const [elegida] = await tx.select().from(plantillasContrato).where(eq(plantillasContrato.id, plantillaId))
    if (!elegida) throw new ErrorDeNegocio('plantilla_no_encontrada', 'La plantilla de contrato no existe.')
    if (!elegida.activa) throw new ErrorDeNegocio('plantilla_inactiva', 'La plantilla seleccionada está desactivada.')
    if (elegida.tipo !== 'venta') throw new ErrorDeNegocio('plantilla_tipo_invalido', 'Solo se pueden usar plantillas de tipo venta.')
    if (elegida.desarrolloId !== null && elegida.desarrolloId !== desarrolloId) {
      throw new ErrorDeNegocio('plantilla_otro_desarrollo', 'La plantilla seleccionada pertenece a otro desarrollo.')
    }
    return elegida
  }
  const [porDesarrollo] = await tx
    .select()
    .from(plantillasContrato)
    .where(and(eq(plantillasContrato.desarrolloId, desarrolloId), eq(plantillasContrato.activa, true), eq(plantillasContrato.tipo, 'venta')))
    .orderBy(desc(plantillasContrato.version))
    .limit(1)
  if (porDesarrollo) return porDesarrollo

  const [general] = await tx
    .select()
    .from(plantillasContrato)
    .where(and(isNull(plantillasContrato.desarrolloId), eq(plantillasContrato.activa, true), eq(plantillasContrato.tipo, 'venta')))
    .orderBy(desc(plantillasContrato.version))
    .limit(1)
  if (general) return general

  const cfg = await obtenerConfiguracionPublica(ctx.db)
  const [creada] = await tx
    .insert(plantillasContrato)
    .values({
      nombre: 'Promesa de Compraventa Estándar',
      tipo: 'venta',
      version: 1,
      textos: {
        ...TEXTOS_PLANTILLA_BASE,
        vendedorRepresentante: `${cfg.identidad.razonSocial} (${cfg.identidad.nombreComercial.toUpperCase()})`,
        vendedorDomicilio: cfg.contacto.domicilio,
        vendedorEmail: cfg.contacto.correoVentas,
        vendedorTelefono: cfg.contacto.telefonoPrincipal,
      },
      createdBy: idDelActor(ctx.actor),
      createdAt: ctx.ahora,
    })
    .returning()
  return creada!
}

/**
 * Genera el contrato de una venta formalizada como PDF en el servidor con React-PDF (C-08).
 * Congela la versión de la plantilla y los datos usados; ningún texto del cliente se interpreta como HTML.
 */
export async function generarContratoVenta(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento,
  entrada: unknown,
): Promise<{ contrato: Contrato; pdf: Uint8Array }> {
  const datos = z.strictObject({ ventaId: id, plantillaId: opcional(id) }).parse(entrada)
  autorizar(ctx.actor, 'generar_contrato')

  return enTransaccion(ctx, async (tx) => {
    const [venta] = await tx.select().from(ventas).where(eq(ventas.id, datos.ventaId)).for('update')
    if (!venta) throw new ErrorDeNegocio('venta_no_encontrada', 'La venta no existe.')
    if (!venta.formalizadaAt) throw new ErrorDeNegocio('venta_sin_formalizar', 'Formaliza primero la venta para generar su contrato.')
    if (venta.estado === 'cancelada') throw new ErrorDeNegocio('venta_cancelada', 'No se puede generar contrato de una venta cancelada.')

    const [cliente] = await tx.select().from(clientes).where(eq(clientes.id, venta.clienteId))
    const [lote] = await tx.select().from(lotes).where(eq(lotes.id, venta.loteId))
    const [desarrollo] = await tx.select().from(desarrollos).where(eq(desarrollos.id, lote!.desarrolloId))
    const bens = await tx.select().from(beneficiarios).where(eq(beneficiarios.clienteId, cliente!.id)).orderBy(asc(beneficiarios.id))
    const plan = await tx
      .select()
      .from(cuotas)
      .where(and(eq(cuotas.ventaId, venta.id), eq(cuotas.estado, 'vigente')))
      .orderBy(asc(cuotas.fechaVencimiento), asc(cuotas.id))

    const plantilla = await obtenerPlantillaActiva(tx, ctx, desarrollo!.id, datos.plantillaId)

    // El contrato incluye identificaciones del comprador: dejamos constancia en bitácora.
    await registrarBitacora(tx, ctx, { accion: 'lectura_sensible', tabla: 'clientes', registroId: cliente!.id, detalle: { motivo: 'generacion_contrato', ventaId: venta.id } })

    const abrir = (v: string | null) => (v ? ctx.cifrado.descifrar(v) : null)
    const dom = cliente!.domicilio
    const domicilioTexto = dom
      ? [dom.calle, dom.numeroExterior, dom.numeroInterior ? `Int. ${dom.numeroInterior}` : null, dom.colonia, dom.municipio, dom.estado, dom.codigoPostal ? `C.P. ${dom.codigoPostal}` : null]
          .filter(Boolean)
          .join(', ')
      : ''

    const linderos = (['norte', 'sur', 'oriente', 'poniente'] as const)
      .map((punto) => {
        const l = lote!.linderos?.[punto]
        if (!l?.metros && !l?.colinda) return null
        return { punto: punto.toUpperCase(), descripcion: [l.metros && `${l.metros} m`, l.colinda].filter(Boolean).join(' · ') }
      })
      .filter((x): x is { punto: string; descripcion: string } => x !== null)

    const mensualidades = plan.filter((c) => c.tipo === 'mensualidad')
    const nombreCompleto = [cliente!.nombre, cliente!.apellidoPaterno, cliente!.apellidoMaterno].filter(Boolean).join(' ')
    const beneficiariosTexto = bens.length > 0 ? bens.map((b) => `${b.nombre}${b.parentesco ? ` (${b.parentesco})` : ''} ${b.porcentaje}%`).join('; ') : null

    const snapshotDatos = {
      ventaId: venta.id,
      fechaContrato: venta.fechaContrato ?? hoyMx(ctx.ahora),
      clienteNombre: nombreCompleto,
      loteClave: lote!.clave,
      desarrolloNombre: desarrollo!.nombre,
      precioCentavos: venta.precioCentavos,
      engancheCentavos: venta.engancheCentavos!,
      plazoMeses: venta.plazoMeses!,
    }

    const storageKey = `contratos/${randomUUID()}.pdf`
    const [creado] = await tx
      .insert(contratos)
      .values({
        ventaId: venta.id,
        plantillaId: plantilla.id,
        plantillaVersion: plantilla.version,
        datos: snapshotDatos,
        pdfStorageKey: storageKey,
        estado: 'generado',
        generadoPor: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
      })
      .returning()

    const pdf = await generarPdfContratoVenta({
      contratoId: creado!.id,
      ventaId: venta.id,
      fechaContrato: venta.fechaContrato ?? hoyMx(ctx.ahora),
      plantillaTitulo: plantilla.textos.titulo,
      plantillaVersion: plantilla.version,
      vendedorRepresentante: plantilla.textos.vendedorRepresentante,
      vendedorDomicilio: plantilla.textos.vendedorDomicilio,
      vendedorEmail: plantilla.textos.vendedorEmail,
      vendedorTelefono: plantilla.textos.vendedorTelefono,
      antecedentesPropiedad: plantilla.textos.antecedentesPropiedad,
      clausulasAdicionales: plantilla.textos.clausulasAdicionales,
      cliente: {
        nombreCompleto,
        domicilioTexto,
        email: cliente!.email,
        telefono: cliente!.telefono,
        curp: abrir(cliente!.curpCifrado),
        rfc: abrir(cliente!.rfcCifrado),
        claveElector: abrir(cliente!.claveElectorCifrada),
        beneficiariosTexto,
      },
      lote: {
        desarrolloNombre: desarrollo!.nombre,
        clave: lote!.clave,
        manzana: lote!.manzana,
        numero: lote!.numero,
        superficieM2: lote!.superficieM2,
        precioM2Centavos: lote!.precioM2Centavos,
        linderos,
      },
      condiciones: {
        precioCentavos: venta.precioCentavos,
        engancheCentavos: venta.engancheCentavos!,
        apartadoCentavos: venta.apartadoCentavos,
        saldoFinanciadoCentavos: venta.precioCentavos - venta.engancheCentavos!,
        plazoMeses: venta.plazoMeses!,
        mensualidadBaseCentavos: mensualidades[0]?.montoCentavos ?? 0,
        fechaPrimeraCuota: venta.fechaPrimeraCuota!,
        recargoTarifaCentavos: venta.recargoTarifaCentavos!,
        recargoPeriodoDias: venta.recargoPeriodoDias!,
        diasTolerancia: venta.diasTolerancia!,
      },
      cuotas: plan.map((c) => ({
        concepto: c.tipo === 'mensualidad' ? `Mensualidad ${c.numero}` : c.tipo === 'enganche' ? 'Enganche' : c.tipo === 'apartado' ? 'Apartado' : `Convenio ${c.numero}`,
        fechaVencimiento: c.fechaVencimiento,
        montoCentavos: c.montoCentavos,
      })),
    })

    const pdfSha256 = calcularSha256Hex(pdf)
    await almacenamiento.guardar({ clave: storageKey, bytes: pdf, mime: 'application/pdf' })
    const [contratoConHash] = await tx
      .update(contratos)
      .set({ pdfSha256 })
      .where(eq(contratos.id, creado!.id))
      .returning()
    return { contrato: contratoConHash!, pdf }
  })
}

/** Registra el PDF escaneado firmado de un contrato, calcula SHA-256 y transiciona su estado a `firmado`. */
export async function subirContratoFirmado(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento,
  entrada: unknown,
  bytes: Uint8Array,
): Promise<Contrato> {
  const datos = z.strictObject({ contratoId: id, nombreOriginal: texto(180).min(1) }).parse(entrada)
  autorizar(ctx.actor, 'generar_contrato')

  const archivo = validarArchivoSubido({ bytes, nombreOriginal: datos.nombreOriginal, mimesPermitidos: ['application/pdf'] })
  const clave = generarClaveStorage('contratos_firmados', archivo.extension)

  return enTransaccion(ctx, async (tx) => {
    const [contrato] = await tx.select().from(contratos).where(eq(contratos.id, datos.contratoId)).for('update')
    if (!contrato) throw new ErrorDeNegocio('contrato_no_encontrado', 'El contrato no existe.')
    if (contrato.estado === 'cancelado') throw new ErrorDeNegocio('contrato_cancelado', 'Este contrato fue cancelado.')
    if (contrato.estado === 'firmado') {
      throw new ErrorDeNegocio('contrato_ya_firmado', 'Este contrato ya tiene un documento firmado; cancélalo antes de subir uno nuevo.')
    }

    await almacenamiento.guardar({ clave, bytes, mime: archivo.mime })
    const [doc] = await tx
      .insert(documentos)
      .values({
        entidad: 'contrato',
        entidadId: contrato.id,
        tipo: 'contrato_firmado',
        storageKey: clave,
        nombreOriginal: archivo.nombreSeguro,
        mime: archivo.mime,
        tamanoBytes: archivo.tamanoBytes,
        sha256: archivo.sha256,
        subidoPor: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
      })
      .returning()

    const [actualizado] = await tx
      .update(contratos)
      .set({ estado: 'firmado', firmadoDocumentoId: doc!.id, firmadoAt: ctx.ahora })
      .where(eq(contratos.id, contrato.id))
      .returning()
    return actualizado!
  })
}

async function fechaCorteTraspaso(db: Tx | Contexto['db'], ventaId: number, clienteId: number): Promise<Date | null> {
  const [traspaso] = await db
    .select({ createdAt: traspasos.createdAt })
    .from(traspasos)
    .where(and(eq(traspasos.ventaId, ventaId), eq(traspasos.clienteNuevoId, clienteId)))
    .orderBy(desc(traspasos.id))
    .limit(1)
  return traspaso?.createdAt ?? null
}

/** Lista contratos asociados a una venta validando titularidad en portal o alcance RBAC en staff. */
export async function listarContratosVenta(ctx: Contexto, entrada: unknown): Promise<Contrato[]> {
  const ventaId = id.parse(entrada)
  const [venta] = await ctx.db.select({ clienteId: ventas.clienteId, vendedorUsuarioId: ventas.vendedorUsuarioId }).from(ventas).where(eq(ventas.id, ventaId))
  if (!venta) throw new ErrorDeNegocio('venta_no_encontrada', 'La venta no existe.')
  if (ctx.actor.tipo === 'cliente') {
    if (venta.clienteId !== ctx.actor.clienteId) throw new ErrorDePermiso('generar_contrato')
    const corte = await fechaCorteTraspaso(ctx.db, ventaId, ctx.actor.clienteId)
    return ctx.db
      .select()
      .from(contratos)
      .where(and(eq(contratos.ventaId, ventaId), ne(contratos.estado, 'cancelado'), corte ? gte(contratos.createdAt, corte) : undefined))
      .orderBy(desc(contratos.id))
  }
  autorizar(ctx.actor, 'ver_ventas', { propietarioUsuarioId: venta.vendedorUsuarioId })
  return ctx.db.select().from(contratos).where(eq(contratos.ventaId, ventaId)).orderBy(desc(contratos.id))
}

/**
 * Descarga el PDF del contrato (priorizando la versión firmada si existe) verificando
 * su huella SHA-256 contra integridad comprometida antes de entregarlo.
 */
export async function descargarContratoPdf(
  ctx: Contexto,
  almacenamiento: ServicioAlmacenamiento,
  entrada: unknown,
): Promise<{ pdf: Uint8Array; nombreArchivo: string }> {
  const contratoId = id.parse(entrada)
  const [c] = await ctx.db.select().from(contratos).where(eq(contratos.id, contratoId))
  if (!c) throw new ErrorDeNegocio('contrato_no_encontrado', 'El contrato no existe.')
  if (c.estado === 'cancelado') throw new ErrorDeNegocio('contrato_cancelado', 'Este contrato fue cancelado.')
  const [venta] = await ctx.db.select().from(ventas).where(eq(ventas.id, c.ventaId))
  if (!venta) throw new ErrorDeNegocio('venta_no_encontrada', 'La venta no existe.')

  if (ctx.actor.tipo === 'cliente') {
    if (venta.clienteId !== ctx.actor.clienteId) throw new ErrorDePermiso('generar_contrato')
    const corte = await fechaCorteTraspaso(ctx.db, venta.id, ctx.actor.clienteId)
    if (corte && c.createdAt < corte) throw new ErrorDePermiso('generar_contrato')
  } else {
    autorizar(ctx.actor, 'ver_datos_sensibles', { propietarioUsuarioId: venta.vendedorUsuarioId })
    await controlarAccesoSensibleStaff(ctx, {
      categoria: 'pii_expediente',
      recurso: 'contratos',
      detalle: { operacion: 'descargarContratoPdf', contratoId: c.id, ventaId: c.ventaId },
    })
  }

  let archivo: { pdf: Uint8Array; nombreArchivo: string } | null = null
  if (c.firmadoDocumentoId) {
    const [doc] = await ctx.db.select().from(documentos).where(eq(documentos.id, c.firmadoDocumentoId))
    if (doc) {
      const pdf = await almacenamiento.leer(doc.storageKey)
      if (!verificarIntegridadBytes(pdf, doc.sha256)) {
        logger.error({ contratoId: c.id, documentoId: doc.id, clave: doc.storageKey }, 'Integridad SHA-256 comprometida en contrato firmado')
        throw new ErrorDeNegocio('integridad_comprometida', 'La huella criptográfica del contrato firmado no coincide con el archivo original.')
      }
      archivo = { pdf, nombreArchivo: `contrato-${c.ventaId}-firmado.pdf` }
    }
  }
  if (!archivo) {
    if (!c.pdfStorageKey) throw new ErrorDeNegocio('pdf_no_disponible', 'El archivo del contrato no está disponible.')
    const pdf = await almacenamiento.leer(c.pdfStorageKey)
    if (c.pdfSha256 && !verificarIntegridadBytes(pdf, c.pdfSha256)) {
      logger.error({ contratoId: c.id, clave: c.pdfStorageKey }, 'Integridad SHA-256 comprometida en contrato generado')
      throw new ErrorDeNegocio('integridad_comprometida', 'La huella criptográfica del contrato no coincide con el archivo original.')
    }
    archivo = { pdf, nombreArchivo: `contrato-venta-${c.ventaId}-v${c.plantillaVersion}.pdf` }
  }

  await enTransaccion(ctx, (tx) =>
    registrarBitacora(tx, ctx, { accion: 'lectura_sensible', tabla: 'contratos', registroId: c.id, detalle: { ventaId: c.ventaId } }),
  )
  return archivo
}

export function resumenContratoTexto(precio: number): string {
  return formatearMxn(precio)
}

/** Cancela individualmente un contrato generado o firmado dejando motivo y responsable en BD y bitácora. */
export async function cancelarContrato(ctx: Contexto, entrada: unknown): Promise<Contrato> {
  const datos = z
    .strictObject({
      contratoId: id,
      motivo: texto(300).min(5, 'Explica el motivo de la cancelación del contrato.'),
    })
    .parse(entrada)
  autorizar(ctx.actor, 'generar_contrato')

  return enTransaccion(ctx, async (tx) => {
    const [actual] = await tx.select().from(contratos).where(eq(contratos.id, datos.contratoId)).for('update')
    if (!actual) throw new ErrorDeNegocio('contrato_no_encontrado', 'El contrato no existe.')
    if (actual.estado === 'cancelado') throw new ErrorDeNegocio('contrato_cancelado', 'El contrato ya fue cancelado.')

    const [cancelado] = await tx
      .update(contratos)
      .set({
        estado: 'cancelado',
        canceladoMotivo: datos.motivo,
        canceladoPor: idDelActor(ctx.actor),
        canceladoAt: ctx.ahora,
      })
      .where(eq(contratos.id, actual.id))
      .returning()
    return cancelado!
  })
}

/** Activa o desactiva una plantilla sin alterar contratos ya generados. */
export async function alternarPlantillaContrato(ctx: Contexto, entrada: unknown): Promise<PlantillaContrato> {
  const datos = z.strictObject({ plantillaId: id, activa: z.boolean() }).parse(entrada)
  autorizar(ctx.actor, 'generar_contrato')

  return enTransaccion(ctx, async (tx) => {
    const [actual] = await tx.select().from(plantillasContrato).where(eq(plantillasContrato.id, datos.plantillaId)).for('update')
    if (!actual) throw new ErrorDeNegocio('plantilla_no_encontrada', 'La plantilla de contrato no existe.')
    const [actualizada] = await tx
      .update(plantillasContrato)
      .set({ activa: datos.activa })
      .where(eq(plantillasContrato.id, datos.plantillaId))
      .returning()
    return actualizada!
  })
}

/** Genera un PDF de ejemplo en memoria para validar la redacción y cláusulas de una plantilla. */
export async function generarVistaPreviaPlantillaPdf(ctx: Contexto, entrada: unknown): Promise<{ pdf: Uint8Array; nombreArchivo: string }> {
  const plantillaId = id.parse(entrada)
  autorizar(ctx.actor, 'generar_contrato')

  const [plantilla] = await ctx.db.select().from(plantillasContrato).where(eq(plantillasContrato.id, plantillaId))
  if (!plantilla) throw new ErrorDeNegocio('plantilla_no_encontrada', 'La plantilla de contrato no existe.')

  const pdf = await generarPdfContratoVenta({
    contratoId: 0,
    ventaId: 0,
    fechaContrato: hoyMx(ctx.ahora),
    plantillaTitulo: plantilla.textos.titulo,
    plantillaVersion: plantilla.version,
    vendedorRepresentante: plantilla.textos.vendedorRepresentante,
    vendedorDomicilio: plantilla.textos.vendedorDomicilio,
    vendedorEmail: plantilla.textos.vendedorEmail,
    vendedorTelefono: plantilla.textos.vendedorTelefono,
    antecedentesPropiedad: plantilla.textos.antecedentesPropiedad,
    clausulasAdicionales: plantilla.textos.clausulasAdicionales,
    cliente: {
      nombreCompleto: 'NOMBRE DEL COMPRADOR DE MUESTRA',
      domicilioTexto: 'Domicilio de muestra #123, Guadalajara, Jalisco',
      email: 'cliente.muestra@ejemplo.test',
      telefono: '33 0000 0000',
      curp: null,
      rfc: null,
      claveElector: null,
      beneficiariosTexto: 'Beneficiario de ejemplo (100%)',
    },
    lote: {
      desarrolloNombre: 'Desarrollo de muestra',
      clave: 'M1-L1',
      manzana: '1',
      numero: '1',
      superficieM2: '140.00',
      precioM2Centavos: 300_000,
      linderos: [{ punto: 'NORTE', descripcion: '8.00 m · Vialidad principal' }],
    },
    condiciones: {
      precioCentavos: 42_000_000,
      engancheCentavos: 6_300_000,
      apartadoCentavos: 400_000,
      saldoFinanciadoCentavos: 35_700_000,
      plazoMeses: 36,
      mensualidadBaseCentavos: 991_667,
      fechaPrimeraCuota: hoyMx(ctx.ahora),
      recargoTarifaCentavos: 15_000,
      recargoPeriodoDias: 7,
      diasTolerancia: 5,
    },
    cuotas: [
      { concepto: 'Apartado', fechaVencimiento: hoyMx(ctx.ahora), montoCentavos: 400_000 },
      { concepto: 'Enganche', fechaVencimiento: hoyMx(ctx.ahora), montoCentavos: 5_900_000 },
      { concepto: 'Mensualidad 1', fechaVencimiento: hoyMx(ctx.ahora), montoCentavos: 991_667 },
    ],
  })

  return { pdf, nombreArchivo: `vista-previa-plantilla-${plantilla.id}-v${plantilla.version}.pdf` }
}
