import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { leerEnv } from '@ruiz/config/env'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { parsearArgsRecifrado } from '../seed/recifrar'
import {
  type ServicioAlmacenamiento,
  UMBRALES_ANTIFILTRACION,
  apartarLote,
  auditarIntegridadSistema,
  construirMarcaCustodiaPdf,
  contarAlertasExfiltracionRecientes,
  crearAlmacenamientoLocal,
  crearCifrador,
  crearCliente,
  crearCotizacion,
  crearPlantillaContrato,
  descargarContratoPdf,
  envolverAlmacenamientoCifrado,
  exportarReportePagosCsv,
  formalizarVenta,
  generarContratoVenta,
  generarCotizacionPdf,
  generarEstadoCuentaVentaPdf,
  generarReciboPagoPdf,
  inspeccionarRecifradoPendiente,
  obtenerUrlDescargaDocumento,
  recifrarDocumentosEnReposo,
  registrarPagoCaja,
  resolverUmbralesAntifiltracion,
  subirDocumento,
  verDatosSensibles,
  verificarIntegridadBytes,
} from '../src'
import {
  AHORA,
  LLAVE_PRUEBA_HMAC,
  LLAVE_PRUEBA_V1,
  cifrado,
  contexto,
  crearDesarrolloDePrueba,
  crearLoteDePrueba,
  crearStaffDePrueba,
  usarBase,
} from './apoyo'

const { auditLog } = esquema
const LLAVE_PRUEBA_V2 = Buffer.alloc(32, 2).toString('base64')
const PDF_MINIMO = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\n%Contenido confidencial INE-SECRETO-9988\n%%EOF\n', 'utf8')

describe('Soberanía de datos, cifrado en reposo RUIZDOC1 y defensa anti-filtración interna', () => {
  const { db } = usarBase()

  it('1. Cifra archivos en .storage con AES-256-GCM (RUIZDOC1 + AAD por ruta), bloquea intercambio en disco y mantiene integridad 6/6', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-cifrado-doc-'))
    try {
      const base = crearAlmacenamientoLocal(dir, 'secreto-storage-prueba-32-caracteres')
      const alm = envolverAlmacenamientoCifrado(base, cifrado, 'secreto-storage-prueba-32-caracteres')
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin)
      const lote = await crearLoteDePrueba(db, admin, des.id, { manzana: 'S', numero: '1' })
      const cli = await crearCliente(contexto(db, admin), {
        nombre: 'Sofía',
        apellidoPaterno: 'Soberana',
        curp: 'SOFS900101HJCRZN01',
      })

      const doc1 = await subirDocumento(
        contexto(db, admin),
        alm,
        { entidad: 'cliente', entidadId: cli.id, tipo: 'identificacion', nombreOriginal: 'ine-sofia.pdf' },
        PDF_MINIMO,
      )
      const doc2 = await subirDocumento(
        contexto(db, admin),
        alm,
        { entidad: 'cliente', entidadId: cli.id, tipo: 'comprobante', nombreOriginal: 'domicilio-sofia.pdf' },
        Buffer.from('%PDF-1.4\nComprobante distinto 2\n%%EOF\n', 'utf8'),
      )

      // En disco: lleva cabecera RUIZDOC1 y NO contiene %PDF- ni texto claro
      const ruta1 = path.join(dir, ...doc1.storageKey.split('/'))
      const bytesDisco = await readFile(ruta1)
      expect(bytesDisco.subarray(0, 8).toString('ascii')).toBe('RUIZDOC1')
      expect(bytesDisco.includes(Buffer.from('%PDF-'))).toBe(false)
      expect(bytesDisco.includes(Buffer.from('INE-SECRETO-9988'))).toBe(false)

      // Contrato generado también se cifra en disco y pasa descargarContratoPdf + auditarIntegridadSistema
      const venta = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), {
        ventaId: venta.id,
        enganche: '20,000.00',
        plazoMeses: 12,
        fechaPrimeraCuota: '2027-01-15',
      })
      await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Soberana v1',
        version: 1,
        titulo: 'PROMESA',
        vendedorRepresentante: 'OTRU',
        vendedorDomicilio: 'Calle 1',
        vendedorEmail: 'v@ruiz.test',
        vendedorTelefono: '3300000000',
      })
      const gen = await generarContratoVenta(contexto(db, admin), alm, { ventaId: venta.id })
      const contratoDisco = await readFile(path.join(dir, ...gen.contrato.pdfStorageKey!.split('/')))
      expect(contratoDisco.subarray(0, 8).toString('ascii')).toBe('RUIZDOC1')

      const descargado = await descargarContratoPdf(contexto(db, admin), alm, gen.contrato.id)
      expect(Buffer.from(descargado.pdf).subarray(0, 5).toString('ascii')).toBe('%PDF-')

      // Token firmado local descifra y pasa SHA-256
      const { url } = await obtenerUrlDescargaDocumento(contexto(db, admin), alm, doc1.id)
      const token = url.replace('/api/documentos/', '')
      const verif = alm.verificarTokenLocal?.(token, AHORA, `staff:${admin.usuarioId}`)
      expect(verif).not.toBeNull()
      const leido = await alm.leer(verif!.clave)
      expect(verificarIntegridadBytes(leido, verif!.sha256)).toBe(true)

      const rep = await auditarIntegridadSistema(contexto(db, admin), alm)
      expect(rep.ok).toBe(true)
      expect(rep.documentosVerificados).toBe(2)
      expect(rep.contratosVerificados).toBe(1)

      // Defensa anti-intercambio (AAD ligado a storageKey): copiar archivo cifrado de doc2 sobre doc1 debe fallar al descifrar
      const ruta2 = path.join(dir, ...doc2.storageKey.split('/'))
      await copyFile(ruta2, ruta1)
      await expect(alm.leer(doc1.storageKey)).rejects.toThrow()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('2. Lee archivos legados sin cifrar de forma retrocompatible y recifrarDocumentosEnReposo migra claro → v1 → v2', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-rotacion-doc-'))
    try {
      const secreto = 'secreto-rotacion-storage-32-caracteres'
      const basePlano = crearAlmacenamientoLocal(dir, secreto)
      const admin = await crearStaffDePrueba(db, 'admin')
      const cli = await crearCliente(contexto(db, admin), { nombre: 'Legado', apellidoPaterno: 'Plano' })

      // Subir documento SIN cifrado (simulando archivo preexistente en .storage)
      const doc = await subirDocumento(
        contexto(db, admin),
        basePlano,
        { entidad: 'cliente', entidadId: cli.id, tipo: 'identificacion', nombreOriginal: 'legado.pdf' },
        PDF_MINIMO,
      )
      const ruta = path.join(dir, ...doc.storageKey.split('/'))
      expect((await readFile(ruta)).subarray(0, 5).toString('ascii')).toBe('%PDF-')

      // Al envolver con v1, se sigue leyendo transparente y recifrarDocumentosEnReposo lo cifra a v1
      const almV1 = envolverAlmacenamientoCifrado(basePlano, cifrado, secreto)
      expect(verificarIntegridadBytes(await almV1.leer(doc.storageKey), doc.sha256)).toBe(true)

      const migV1 = await recifrarDocumentosEnReposo(contexto(db, admin), almV1)
      expect(migV1).toEqual({ revisados: 1, recifrados: 1 })
      const discoV1 = await readFile(ruta)
      expect(discoV1.subarray(0, 8).toString('ascii')).toBe('RUIZDOC1')
      expect(discoV1.subarray(9, 9 + discoV1[8]!).toString('ascii')).toBe('v1')

      // Rotación a v2 manteniendo v1 para descifrar
      const cifradoV2 = crearCifrador({
        llaves: [
          ['v1', LLAVE_PRUEBA_V1],
          ['v2', LLAVE_PRUEBA_V2],
        ],
        llaveHmac: LLAVE_PRUEBA_HMAC,
      })
      const ctxV2 = { ...contexto(db, admin), cifrado: cifradoV2 }
      const almV2 = envolverAlmacenamientoCifrado(basePlano, cifradoV2, secreto)
      const migV2 = await recifrarDocumentosEnReposo(ctxV2, almV2)
      expect(migV2).toEqual({ revisados: 1, recifrados: 1 })

      const discoV2 = await readFile(ruta)
      expect(discoV2.subarray(9, 9 + discoV2[8]!).toString('ascii')).toBe('v2')

      // Una segunda corrida ya no recifra nada y auditarIntegridadSistema sigue 100 % íntegro
      expect(await recifrarDocumentosEnReposo(ctxV2, almV2)).toEqual({ revisados: 1, recifrados: 0 })
      expect((await auditarIntegridadSistema(ctxV2, almV2)).ok).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('3. Sobre adaptador S3/MinIO envuelto, cifra antes de subir y usa token HMAC local para descifrar siempre en servidor', async () => {
    const memoria = new Map<string, Uint8Array>()
    const s3Simulado: ServicioAlmacenamiento = {
      async guardar({ clave, bytes }) {
        memoria.set(clave, new Uint8Array(bytes))
      },
      async leer(clave) {
        const v = memoria.get(clave)
        if (!v) throw new Error('No encontrado')
        return v
      },
      async eliminar(clave) {
        memoria.delete(clave)
      },
      async urlFirmada() {
        return 'https://minio.interno:9000/ruiz-docs/no-debe-usarse-directo'
      },
    }

    const alm = envolverAlmacenamientoCifrado(s3Simulado, cifrado, 'secreto-minio-local-32-caracteres')
    await alm.guardar({ clave: 'clientes/test.pdf', bytes: PDF_MINIMO, mime: 'application/pdf' })

    const crudoEnMinio = memoria.get('clientes/test.pdf')!
    expect(Buffer.from(crudoEnMinio).subarray(0, 8).toString('ascii')).toBe('RUIZDOC1')
    expect(Buffer.from(await alm.leer('clientes/test.pdf')).equals(PDF_MINIMO)).toBe(true)

    const url = await alm.urlFirmada({
      clave: 'clientes/test.pdf',
      nombreDescarga: 'test.pdf',
      mime: 'application/pdf',
      ahora: AHORA,
      sujeto: 'staff:u1',
    })
    expect(url).toMatch(/^\/api\/documentos\//)
    const verif = alm.verificarTokenLocal?.(url.replace('/api/documentos/', ''), AHORA, 'staff:u1')
    expect(verif?.clave).toBe('clientes/test.pdf')
  })

  it('4. Anti-filtración interna bloquea extracción masiva de PII y CSV dejando alerta_exfiltracion inmutable en audit_log', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const finanzas = await crearStaffDePrueba(db, 'finanzas')
    const cli = await crearCliente(contexto(db, admin), {
      nombre: 'Blindado',
      apellidoPaterno: 'Antifuga',
      curp: 'BALI900101HJCRZN02',
    })

    // 15 lecturas permitidas en ráfaga para pii_expediente; la #16 dispara bloqueo y graba alerta_exfiltracion
    for (let i = 0; i < UMBRALES_ANTIFILTRACION.pii_expediente.maximoRafaga; i++) {
      const res = await verDatosSensibles(contexto(db, admin), { clienteId: cli.id })
      expect(res.curp).toBe('BALI900101HJCRZN02')
    }
    await expect(verDatosSensibles(contexto(db, admin), { clienteId: cli.id })).rejects.toThrow(ErrorDeNegocio)

    // 10 exportaciones CSV permitidas en 15 min; la #11 dispara alerta_exfiltracion para finanzas
    for (let i = 0; i < UMBRALES_ANTIFILTRACION.exportacion_masiva.maximoRafaga; i++) {
      await exportarReportePagosCsv(contexto(db, finanzas))
    }
    await expect(exportarReportePagosCsv(contexto(db, finanzas))).rejects.toThrow(ErrorDeNegocio)

    const conteo = await contarAlertasExfiltracionRecientes(contexto(db, admin))
    expect(conteo.ultimas24h).toBeGreaterThanOrEqual(2)
    expect(conteo.ultimos7Dias).toBeGreaterThanOrEqual(2)

    const filasAlerta = await db.select().from(auditLog).where(eq(auditLog.accion, 'alerta_exfiltracion'))
    expect(filasAlerta.length).toBeGreaterThanOrEqual(2)
  })

  it('5. Pie de custodia forense aplica solo a PDFs dinámicos de staff (nunca a clientes del Portal)', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin)
    const lote = await crearLoteDePrueba(db, admin, des.id, { manzana: 'P', numero: '1' })
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Cliente', apellidoPaterno: 'Pdf' })

    const ctxStaff = contexto(db, admin)
    const ctxCliente = contexto(db, { tipo: 'cliente', usuarioId: 'cli-u1', clienteId: cli.id })

    expect(construirMarcaCustodiaPdf(ctxStaff)).toContain(`staff:${admin.usuarioId}`)
    expect(construirMarcaCustodiaPdf(ctxCliente)).toBeUndefined()

    const venta = await apartarLote(ctxStaff, { loteId: lote.id, clienteId: cli.id })
    const pago = await registrarPagoCaja(ctxStaff, { ventaId: venta.id, monto: '2,000.00', formaPago: 'efectivo' })

    const reciboStaff = await generarReciboPagoPdf(ctxStaff, pago.pago.id)
    const reciboCliente = await generarReciboPagoPdf(ctxCliente, pago.pago.id)
    expect(Buffer.from(reciboStaff.pdf).subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(Buffer.from(reciboCliente.pdf).subarray(0, 5).toString('ascii')).toBe('%PDF-')

    const edoStaff = await generarEstadoCuentaVentaPdf(ctxStaff, venta.id)
    const edoCliente = await generarEstadoCuentaVentaPdf(ctxCliente, venta.id)
    expect(Buffer.from(edoStaff.pdf).subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(Buffer.from(edoCliente.pdf).subarray(0, 5).toString('ascii')).toBe('%PDF-')

    const loteCot = await crearLoteDePrueba(db, admin, des.id, { manzana: 'P', numero: '2' })
    const cot = await crearCotizacion(ctxStaff, {
      loteId: loteCot.id,
      enganche: '20,000.00',
      plazoMeses: 12,
      fechaPrimeraCuota: '2027-01-15',
      nombreCliente: 'Prospecto',
      apellidoPaternoCliente: 'Custodia',
      telefonoCliente: '33 1111 2222',
    })
    const cotPdf = await generarCotizacionPdf(ctxStaff, cot.id)
    expect(Buffer.from(cotPdf.pdf).subarray(0, 5).toString('ascii')).toBe('%PDF-')
  })

  it('6. CLI recifrar: parsearArgsRecifrado e inspeccionarRecifradoPendiente auditan claro y v1 sin mutar', async () => {
    expect(parsearArgsRecifrado(['--dry-run'])).toEqual({ dryRun: true, soloPii: false, soloDocs: false })
    expect(parsearArgsRecifrado(['--solo-docs'])).toEqual({ dryRun: false, soloPii: false, soloDocs: true })
    expect(() => parsearArgsRecifrado(['--solo-pii', '--solo-docs'])).toThrow(/No puedes combinar/)

    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-inspeccion-'))
    try {
      const admin = await crearStaffDePrueba(db, 'admin')
      const cli = await crearCliente(contexto(db, admin), {
        nombre: 'Auditor',
        apellidoPaterno: 'Recifrado',
        curp: 'AURA900101HJCRZN03',
      })
      const base = crearAlmacenamientoLocal(dir, 'secreto-storage-prueba-32-caracteres')
      await subirDocumento(
        contexto(db, admin),
        base,
        { entidad: 'cliente', entidadId: cli.id, tipo: 'ine_frente', nombreOriginal: 'legado.pdf' },
        PDF_MINIMO,
      )

      const almV1 = envolverAlmacenamientoCifrado(base, cifrado, 'secreto-storage-prueba-32-caracteres')
      const antes = await inspeccionarRecifradoPendiente(contexto(db, admin), almV1)
      expect(antes.clientesPendientes).toBe(0)
      expect(antes.documentosSinCifrar).toBe(1)
      expect(antes.documentosVersionAnterior).toBe(0)
      expect(antes.documentosPendientes).toBe(1)

      await recifrarDocumentosEnReposo(contexto(db, admin), almV1)
      const cifradoV2 = crearCifrador({
        llaves: [
          ['v1', LLAVE_PRUEBA_V1],
          ['v2', LLAVE_PRUEBA_V2],
        ],
        llaveHmac: LLAVE_PRUEBA_HMAC,
      })
      const almV2 = envolverAlmacenamientoCifrado(base, cifradoV2, 'secreto-storage-prueba-32-caracteres')
      const conV2 = await inspeccionarRecifradoPendiente({ ...contexto(db, admin), cifrado: cifradoV2 }, almV2)
      expect(conV2.clientesPendientes).toBe(1)
      expect(conV2.documentosSinCifrar).toBe(0)
      expect(conV2.documentosVersionAnterior).toBe(1)
      expect(conV2.documentosPendientes).toBe(1)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('7. Umbrales anti-filtración calibrables por entorno respetan límites de seguridad y validación Zod', () => {
    expect(resolverUmbralesAntifiltracion({})).toEqual(UMBRALES_ANTIFILTRACION)

    const calibrado = resolverUmbralesAntifiltracion({
      ANTIFILTRACION_PII_POR_MIN: '25',
      ANTIFILTRACION_PII_POR_HORA: '120',
      ANTIFILTRACION_EXPORT_POR_15M: '20',
      ANTIFILTRACION_EXPORT_POR_HORA: '60',
    })
    expect(calibrado.pii_expediente.maximoRafaga).toBe(25)
    expect(calibrado.pii_expediente.maximoHora).toBe(120)
    expect(calibrado.exportacion_masiva.maximoRafaga).toBe(20)
    expect(calibrado.exportacion_masiva.maximoHora).toBe(60)

    // Valores fuera de rango o no numéricos caen al valor seguro por defecto y hora >= ráfaga
    const seguro = resolverUmbralesAntifiltracion({
      ANTIFILTRACION_PII_POR_MIN: '999999',
      ANTIFILTRACION_PII_POR_HORA: '5',
      ANTIFILTRACION_EXPORT_POR_15M: 'abc',
      ANTIFILTRACION_EXPORT_POR_HORA: '0',
    })
    expect(seguro.pii_expediente.maximoRafaga).toBe(UMBRALES_ANTIFILTRACION.pii_expediente.maximoRafaga)
    expect(seguro.pii_expediente.maximoHora).toBe(UMBRALES_ANTIFILTRACION.pii_expediente.maximoRafaga)
    expect(seguro.exportacion_masiva.maximoRafaga).toBe(UMBRALES_ANTIFILTRACION.exportacion_masiva.maximoRafaga)
    expect(seguro.exportacion_masiva.maximoHora).toBe(UMBRALES_ANTIFILTRACION.exportacion_masiva.maximoHora)

    // leerEnv rechaza calibraciones contradictorias o fuera de rango
    const envBase = {
      DATABASE_URL: 'postgres://ruiz:ruiz@127.0.0.1:5433/ruiz',
      BETTER_AUTH_SECRET: 's'.repeat(40),
      ADMIN_URL: 'http://localhost:3000',
      PORTAL_URL: 'http://localhost:3001',
      LLAVES_CIFRADO: `v1:${LLAVE_PRUEBA_V1}`,
      LLAVE_HMAC: LLAVE_PRUEBA_HMAC,
      CRON_SECRET: 'c'.repeat(40),
    }
    const okEnv = leerEnv({ ...envBase, ANTIFILTRACION_EXPORT_POR_15M: '20', ANTIFILTRACION_EXPORT_POR_HORA: '80' })
    expect(okEnv.ANTIFILTRACION_EXPORT_POR_15M).toBe(20)
    expect(okEnv.ANTIFILTRACION_EXPORT_POR_HORA).toBe(80)
    expect(() => leerEnv({ ...envBase, ANTIFILTRACION_PII_POR_MIN: '50', ANTIFILTRACION_PII_POR_HORA: '10' })).toThrow(
      /ANTIFILTRACION_PII_POR_HORA/,
    )
    expect(() => leerEnv({ ...envBase, ANTIFILTRACION_EXPORT_POR_HORA: '999' })).toThrow(/ANTIFILTRACION_EXPORT_POR_HORA/)
  })
})
