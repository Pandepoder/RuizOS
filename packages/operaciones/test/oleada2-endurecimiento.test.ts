import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { leerEnv } from '@ruiz/config/env'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio, hoyMx } from '@ruiz/dominio'
import { crearClienteQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  TRIGGERS_INMUTABLES_REQUERIDOS,
  actualizarCobrosVencidos,
  actualizarMiContactoPortal,
  actualizarPreferenciaComercialPortal,
  actualizarSeguimientoProspecto,
  anonimizarClientesPorRetencion,
  apartarLote,
  atenderSolicitudArco,
  auditarIntegridadSistema,
  calcularSelloComprobante,
  cancelarContrato,
  cancelarVenta,
  codificarRfc3986,
  conciliarQuentli,
  convertirCotizacionEnApartado,
  crearAlmacenamientoLocal,
  crearAlmacenamientoS3,
  crearCifrador,
  crearCliente,
  crearConvenio,
  crearCotizacion,
  crearPlantillaContrato,
  crearProspecto,
  crearServicioCorreo,
  crearSolicitudArco,
  crearTicketCliente,
  descargarContratoPdf,
  ejecutarCancelacionArco,
  exportarPaqueteArco,
  formalizarVenta,
  generarContratoVenta,
  iniciarPagoCuotaEnLinea,
  listarClientesParaComunicacionComercial,
  obtenerEstadoCuentaVenta,
  obtenerPreferenciaComercialPortal,
  pagarParcialidadDevolucion,
  prepararCobrosProximos,
  procesarWebhookQuentli,
  purgarRegistrosExpirados,
  recifrarExpedientesDesactualizados,
  registrarConsentimientoActualizacion,
  registrarPagoCaja,
  subirDocumento,
  verificarSelloComprobante,
  vincularProspectoACliente,
} from '../src'
import {
  AHORA,
  LLAVE_PRUEBA_HMAC,
  LLAVE_PRUEBA_V1,
  contexto,
  crearDesarrolloDePrueba,
  crearLoteDePrueba,
  crearStaffDePrueba,
  crearUsuarioDePrueba,
  usarBase,
} from './apoyo'

const {
  clientes,
  cobros,
  consentimientos,
  cotizaciones,
  cuentas,
  cuotas,
  devolucionParcialidades,
  devoluciones,
  documentos,
  dosFactores,
  limitesPeticiones,
  lotes,
  mensajesSoporte,
  prospectos,
  sesiones,
  solicitudesArco,
  ticketsSoporte,
  usuarios,
  ventas,
  verificaciones,
} = esquema
const { db } = usarBase()

const PDF_MINIMO = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n')

const BASE_PROD_VALIDA = {
  NODE_ENV: 'production' as const,
  DATABASE_URL: 'postgresql://ruiz:clave@db.interna:5432/ruiz',
  BETTER_AUTH_SECRET: 'secreto-produccion-muy-largo-minimo-32-chars',
  ADMIN_URL: 'https://admin.ruiz.example',
  PORTAL_URL: 'https://portal.ruiz.example',
  LLAVES_CIFRADO: `v1:${LLAVE_PRUEBA_V1}`,
  LLAVE_HMAC: LLAVE_PRUEBA_HMAC,
  CRON_SECRET: 'secreto-cron-produccion-minimo-32-chars',
  QUENTLI_API_URL: 'https://api.quentli.example',
  QUENTLI_API_KEY: 'qk_live_prod_real_key',
  QUENTLI_WEBHOOK_SECRET: 'qwh_live_prod_real_1234',
  SMTP_HOST: 'smtp.ruiz.example',
}

describe('Oleada 2 — endurecimiento integral y arquitectura 100 % autoalojada (Opción A)', () => {
  let mock: ServidorMockQuentli
  let quentli: ReturnType<typeof crearClienteQuentli>

  beforeAll(async () => {
    mock = await iniciarMockQuentli(0)
    quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'quentli-oleada2-test-key' })
  })

  afterAll(async () => {
    await mock.cerrar()
  })

  it('1. env.ts (P0-4): bloquea llaves/credenciales demo, exige transporte de correo en prod y S3 en cualquier entorno', () => {
    expect(() => leerEnv(BASE_PROD_VALIDA)).not.toThrow()

    // Llaves y placeholders demo de .env.example prohibidos en producción
    expect(() =>
      leerEnv({ ...BASE_PROD_VALIDA, LLAVES_CIFRADO: 'v1:cnVpei1kZW1vLWxvY2FsLWNpcGhlci1rZXktMDAwMDE=' }),
    ).toThrow('LLAVES_CIFRADO')
    expect(() =>
      leerEnv({ ...BASE_PROD_VALIDA, LLAVE_HMAC: 'cnVpei1kZW1vLWxvY2FsLWhtYWMta2V5LTAwMDAwMDI=' }),
    ).toThrow('LLAVE_HMAC')
    expect(() =>
      leerEnv({ ...BASE_PROD_VALIDA, BETTER_AUTH_SECRET: 'cambia-esto-por-un-secreto-de-al-menos-32-caracteres' }),
    ).toThrow('BETTER_AUTH_SECRET')
    expect(() =>
      leerEnv({ ...BASE_PROD_VALIDA, CRON_SECRET: 'genera-un-secreto-de-al-menos-32-caracteres' }),
    ).toThrow('CRON_SECRET')
    expect(() => leerEnv({ ...BASE_PROD_VALIDA, QUENTLI_API_KEY: 'llave-ficticia-mock-local' })).toThrow('QUENTLI_API_KEY')
    expect(() =>
      leerEnv({ ...BASE_PROD_VALIDA, QUENTLI_WEBHOOK_SECRET: 'secreto-webhook-ficticio-local-1234' }),
    ).toThrow('QUENTLI_WEBHOOK_SECRET')

    // Correo obligatorio en producción salvo ALLOW_CONSOLE_EMAIL=true
    expect(() => leerEnv({ ...BASE_PROD_VALIDA, SMTP_HOST: undefined })).toThrow('RESEND_API_KEY')
    expect(() => leerEnv({ ...BASE_PROD_VALIDA, SMTP_HOST: undefined, ALLOW_CONSOLE_EMAIL: 'true' })).not.toThrow()

    // S3 exige sus 5 variables incluso en development
    expect(() =>
      leerEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgres://ruiz:ruiz@127.0.0.1:5433/ruiz',
        BETTER_AUTH_SECRET: 'secreto-desarrollo-minimo-32-caracteres-1',
        ADMIN_URL: 'http://localhost:3000',
        PORTAL_URL: 'http://localhost:3001',
        LLAVES_CIFRADO: `v1:${LLAVE_PRUEBA_V1}`,
        LLAVE_HMAC: LLAVE_PRUEBA_HMAC,
        CRON_SECRET: 'cron-desarrollo-minimo-32-caracteres-123',
        STORAGE_PROVIDER: 's3',
      }),
    ).toThrow('STORAGE_S3_BUCKET')

    // Par SMTP_USER / SMTP_PASS
    expect(() => leerEnv({ ...BASE_PROD_VALIDA, SMTP_USER: 'smtp_user' })).toThrow('SMTP_PASS')

    const completo = leerEnv({
      ...BASE_PROD_VALIDA,
      EMAIL_SOPORTE: 'asesores@ruiz.example',
      BACKUP_DIR: '/var/backups/ruiz',
      DB_PREPARE: 'false',
      DB_MAX_CONNECTIONS: '8',
      LOG_LEVEL: 'warn',
      TRUST_CLOUDFLARE: 'false',
    })
    expect(completo.EMAIL_SOPORTE).toBe('asesores@ruiz.example')
    expect(completo.BACKUP_DIR).toBe('/var/backups/ruiz')
    expect(completo.DB_PREPARE).toBe('false')
    expect(completo.DB_MAX_CONNECTIONS).toBe(8)
    expect(completo.LOG_LEVEL).toBe('warn')
  })

  it('2. correo.ts y almacenamiento.ts: fallback correo falla en producción y SigV4 codifica RFC 3986 + UTF-8', async () => {
    const sinProveedorProd = crearServicioCorreo({
      NODE_ENV: 'production',
      EMAIL_FROM: 'Ruiz <no-responder@ruiz.example>',
    })
    await expect(sinProveedorProd.enviar({ para: 'c@ruiz.example', asunto: 'Prueba', texto: 'Hola' })).rejects.toThrow(
      'No hay proveedor de correo',
    )

    const conEscape = crearServicioCorreo({
      NODE_ENV: 'production',
      EMAIL_FROM: 'Ruiz <no-responder@ruiz.example>',
      ALLOW_CONSOLE_EMAIL: 'true',
    })
    await expect(conEscape.enviar({ para: 'c@ruiz.example', asunto: 'Prueba', texto: 'Hola' })).resolves.toEqual({
      proveedor: 'consola',
    })

    expect(codificarRfc3986("Contrato!(1)*'")).toBe('Contrato%21%281%29%2A%27')
    const s3 = crearAlmacenamientoS3({
      endpoint: 'https://minio.interno:9000',
      region: 'us-east-1',
      bucket: 'ruiz-privado',
      accessKeyId: 'ak_minio',
      secretAccessKey: 'sk_minio_secreto',
    })
    const url = await s3.urlFirmada({
      clave: 'docs/expediente-1.pdf',
      nombreDescarga: "Contrato Sección (A)!'*.pdf",
      mime: 'application/pdf',
      ahora: AHORA,
    })
    const u = new URL(url)
    const disp = u.searchParams.get('response-content-disposition') ?? ''
    expect(disp).toContain('filename="Contrato Seccion (A)!')
    expect(disp).toContain("filename*=UTF-8''")
    expect(u.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/)
  })

  it('3. deploy/cron-runner.mjs y scripts/respaldo-sistema.mjs: 9 crons programados y backup:verify estricto ante carpeta vacía', async () => {
    const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
    const runnerMod = (await import(pathToFileURL(path.join(raiz, 'deploy/cron-runner.mjs')).href)) as {
      CRONS_PROGRAMADOS: { nombre: string; ruta: string; cadaMinutos?: number; horaUtc?: number; minutoUtc?: number }[]
      evaluarCronsPendientes: (ahora: Date, ultimo?: Map<string, Date | number>) => { nombre: string }[]
    }

    expect(runnerMod.CRONS_PROGRAMADOS).toHaveLength(9)
    expect(runnerMod.CRONS_PROGRAMADOS.some((c) => c.ruta === '/api/cron/mantenimiento')).toBe(true)

    const mediodia = new Date('2026-11-26T12:35:00Z')
    const primera = runnerMod.evaluarCronsPendientes(mediodia, new Map())
    expect(primera).toHaveLength(9)

    const mapaEjecutados = new Map(primera.map((c) => [c.nombre, mediodia.getTime()]))
    // 10 minutos después: los diarios y de 15m/60m no deben repetirse
    expect(runnerMod.evaluarCronsPendientes(new Date('2026-11-26T12:45:00Z'), mapaEjecutados)).toHaveLength(0)
    // 16 minutos después: solo vencer_apartados y reprocesar_eventos
    const quinceDespues = runnerMod.evaluarCronsPendientes(new Date('2026-11-26T12:51:00Z'), mapaEjecutados).map((c) => c.nombre)
    expect(quinceDespues.sort()).toEqual(['reprocesar_eventos', 'vencer_apartados'])

    const dirVacio = await mkdtemp(path.join(os.tmpdir(), 'ruiz-backup-vacio-'))
    try {
      const res = spawnSync(process.execPath, [path.join(raiz, 'scripts/respaldo-sistema.mjs'), '--verificar-solo'], {
        cwd: raiz,
        env: { ...process.env, BACKUP_DIR: dirVacio, LLAVE_HMAC: LLAVE_PRUEBA_HMAC },
        encoding: 'utf8',
      })
      expect(res.status).toBe(1)
      expect(JSON.parse(res.stdout)).toMatchObject({ ok: false })
    } finally {
      await rm(dirVacio, { recursive: true, force: true })
    }
  })

  it('4. Migración 0013: unicidad en liquidada, CHECK enganche positivo, documentos_sin_borrado, contratos.pdfSha256 y devolución fechaPago', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-mig13-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-storage-prueba-integridad')
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
      const l1 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'M', numero: '1' })
      const l2 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'M', numero: '2' })
      const cli = await crearCliente(contexto(db, admin), { nombre: 'M13', apellidoPaterno: 'Candados' })

      // Liquidar venta 1 sobre l1
      const v1 = await apartarLote(contexto(db, admin), { loteId: l1.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: v1.id, enganche: '60,000.00', plazoMeses: 2, fechaPrimeraCuota: '2026-12-01' })
      await registrarPagoCaja(contexto(db, admin), { ventaId: v1.id, monto: '300,000.00', formaPago: 'efectivo' })
      const [vLiq] = await db.select().from(ventas).where(eq(ventas.id, v1.id))
      expect(vLiq?.estado).toBe('liquidada')

      // ventas_un_lote_vigente bloquea nueva venta directa aunque la previa ya esté 'liquidada'
      await expect(
        db.insert(ventas).values({
          loteId: l1.id,
          clienteId: cli.id,
          origen: 'staff',
          precioListaCentavos: 30_000_000,
          precioCentavos: 30_000_000,
          apartadoCentavos: 200_000,
          apartadoVenceAt: AHORA,
        }),
      ).rejects.toThrow()

      // CHECK ventas_propuesta_valida rechaza enganchePropuestoCentavos <= 0
      await expect(
        db.insert(ventas).values({
          loteId: l2.id,
          clienteId: cli.id,
          origen: 'staff',
          precioListaCentavos: 30_000_000,
          precioCentavos: 30_000_000,
          apartadoCentavos: 200_000,
          apartadoVenceAt: AHORA,
          enganchePropuestoCentavos: 0,
        }),
      ).rejects.toThrow()

      // Trigger documentos_sin_borrado rechaza DELETE directo sobre documentos
      const doc = await subirDocumento(
        contexto(db, admin),
        alm,
        { entidad: 'cliente', entidadId: cli.id, tipo: 'identificacion', nombreOriginal: 'ine.pdf' },
        PDF_MINIMO,
      )
      await expect(db.delete(documentos).where(eq(documentos.id, doc.id))).rejects.toThrow()

      // contratos.pdfSha256 se guarda al generar y detecta alteración en disco al descargar
      await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Estándar M13',
        version: 1,
        titulo: 'PROMESA',
        vendedorRepresentante: 'OTRU',
        vendedorDomicilio: 'Calle 1',
        vendedorEmail: 'v@ruiz.test',
        vendedorTelefono: '3300000000',
      })
      const gen = await generarContratoVenta(contexto(db, admin), alm, { ventaId: v1.id })
      expect(gen.contrato.pdfSha256).toMatch(/^[0-9a-f]{64}$/)

      const rutaContrato = path.join(dir, ...gen.contrato.pdfStorageKey!.split('/'))
      const orig = await readFile(rutaContrato)
      const alterado = Buffer.from(orig)
      alterado[alterado.length - 5] = alterado[alterado.length - 5] === 0x58 ? 0x59 : 0x58
      await writeFile(rutaContrato, alterado)
      await expect(descargarContratoPdf(contexto(db, admin), alm, gen.contrato.id)).rejects.toThrow('huella criptográfica')

      // devolucion_parcialidades.fechaPago persiste fecha explícita al pagar parcialidad
      const vDev = await apartarLote(contexto(db, admin), { loteId: l2.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: vDev.id, enganche: '70,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
      await registrarPagoCaja(contexto(db, admin), { ventaId: vDev.id, monto: '70,000.00', formaPago: 'efectivo' })
      await cancelarVenta(contexto(db, admin), { ventaId: vDev.id, motivo: 'Desistimiento con devolución', numeroParcialidades: 1 })
      const [dev] = await db.select().from(devoluciones).where(eq(devoluciones.ventaId, vDev.id))
      const [par] = await db
        .select()
        .from(devolucionParcialidades)
        .where(eq(devolucionParcialidades.devolucionId, dev!.id))
      const parPagada = await pagarParcialidadDevolucion(contexto(db, admin), {
        parcialidadId: par!.id,
        fechaPago: '2026-11-15',
        referencia: 'SPEI-DEV-001',
      })
      expect(parPagada.fechaPago).toBe('2026-11-15')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('5. auditarIntegridadSistema: 19 triggers, lote reservado huérfano, sin duplicar anomalías, convenio con recargo y hash contrato generado', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-audit-ol2-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-storage-prueba-integridad')
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
      const l1 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'A', numero: '1' })
      const lHuerfano = await crearLoteDePrueba(db, admin, des.id, { manzana: 'A', numero: '2' })
      const cli = await crearCliente(contexto(db, admin), { nombre: 'Auditoria', apellidoPaterno: 'Convenio' })

      // Venta con convenio pagado (con recargoAcordado = $500) -> no debe generar falso positivo en cuadraturaVentas
      const v1 = await apartarLote(contexto(db, admin), { loteId: l1.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: v1.id, enganche: '60,000.00', plazoMeses: 24, fechaPrimeraCuota: '2026-12-01' })
      await registrarPagoCaja(contexto(db, admin), { ventaId: v1.id, monto: '60,000.00', formaPago: 'efectivo' })

      const ene20 = new Date('2027-01-20T18:00:00Z')
      const conv = await crearConvenio(contexto(db, admin, ene20), {
        ventaId: v1.id,
        fechaInicio: '2027-02-01',
        meses: 1,
        recargoAcordado: '500.00',
        motivo: 'Regularización con recargo acordado',
      })
      const [cuotaConv] = await db
        .select()
        .from(cuotas)
        .where(and(eq(cuotas.convenioId, conv.convenio!.id), eq(cuotas.tipo, 'convenio')))
      await registrarPagoCaja(contexto(db, admin, new Date('2027-02-01T18:00:00Z')), {
        ventaId: v1.id,
        monto: (cuotaConv!.montoCentavos / 100).toFixed(2),
        formaPago: 'efectivo',
        cuotaObjetivoId: cuotaConv!.id,
      })

      await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Estándar Audit',
        version: 1,
        titulo: 'PROMESA',
        vendedorRepresentante: 'OTRU',
        vendedorDomicilio: 'Calle 1',
        vendedorEmail: 'v@ruiz.test',
        vendedorTelefono: '3300000000',
      })
      const gen = await generarContratoVenta(contexto(db, admin), alm, { ventaId: v1.id })

      const repSano = await auditarIntegridadSistema(contexto(db, admin), alm)
      expect(repSano.triggersActivos).toHaveLength(TRIGGERS_INMUTABLES_REQUERIDOS.length)
      expect(repSano.triggersActivos.length).toBe(19)
      expect(repSano.cuadraturaVentas.anomalias).toEqual([])
      expect(repSano.ok).toBe(true)

      // Inconsistencias simuladas: lote vendido sin venta vigente, lote disponible con venta vigente, PDF contrato generado alterado
      await db.update(lotes).set({ estado: 'vendido' }).where(eq(lotes.id, lHuerfano.id))
      await db.update(lotes).set({ estado: 'disponible' }).where(eq(lotes.id, l1.id))
      await writeFile(path.join(dir, ...gen.contrato.pdfStorageKey!.split('/')), Buffer.from('%PDF-1.4\nMUTADO\n', 'ascii'))

      const repFalla = await auditarIntegridadSistema(contexto(db, admin), alm)
      expect(repFalla.ok).toBe(false)
      expect(repFalla.coherenciaInventario.lotesConAnomalia.filter((x) => x.loteId === l1.id)).toHaveLength(1)
      expect(repFalla.coherenciaInventario.lotesConAnomalia).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ loteId: lHuerfano.id, motivo: 'lote_reservado_sin_venta_vigente' }),
          expect.objectContaining({ loteId: l1.id, motivo: 'lote_disponible_con_venta_vigente' }),
        ]),
      )
      expect(repFalla.contratosFaltantes).toEqual([
        expect.objectContaining({ id: gen.contrato.id, motivo: 'hash_invalido' }),
      ])
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('6. Privacidad/ARCO: oposición/revocación, cancelación bajo demanda, paquete JSON, retención sin starvation y recifrado sin cambiar updatedAt', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-arco-ol2-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-storage-prueba-integridad')
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
      const lote = await crearLoteDePrueba(db, admin, des.id, { manzana: 'P', numero: '1' })

      const cli = await crearCliente(contexto(db, admin), {
        nombre: 'Elena',
        apellidoPaterno: 'Privacidad',
        email: 'elena.priv@ruiz.test',
        curp: 'PIPE900101MJCCRN08',
      })
      const uCli = await crearUsuarioDePrueba(db, 'Elena Privacidad')
      await db.update(usuarios).set({ email: 'elena.priv@ruiz.test', twoFactorEnabled: true }).where(eq(usuarios.id, uCli))
      await db.insert(cuentas).values({ id: 'cta_elena', userId: uCli, accountId: 'elena', providerId: 'credential', password: 'hash' })
      await db.insert(dosFactores).values({ id: 'df_elena', userId: uCli, secret: 'SEC', backupCodes: '[]' })
      await db.insert(sesiones).values({ id: 'ses_elena', userId: uCli, token: 'tok_elena', expiresAt: new Date('2027-01-01T00:00:00Z') })
      await db.update(clientes).set({ usuarioId: uCli }).where(eq(clientes.id, cli.id))
      const actorCli = { tipo: 'cliente', usuarioId: uCli, clienteId: cli.id } as const

      // Consentimiento inicial aceptando finalidades secundarias
      await registrarConsentimientoActualizacion(
        contexto(db, actorCli),
        { aceptaAviso: true, aceptaFinalidadesSecundarias: true, avisoVersion: 'JU-FO-001 REV 1' },
        'JU-FO-001 REV 1',
      )
      expect((await listarClientesParaComunicacionComercial(contexto(db, admin))).some((c) => c.clienteId === cli.id)).toBe(true)

      // Oposición directa vía actualizarPreferenciaComercialPortal
      await actualizarPreferenciaComercialPortal(contexto(db, actorCli), { aceptaFinalidadesSecundarias: false })
      expect(await obtenerPreferenciaComercialPortal(contexto(db, actorCli))).toEqual({ aceptaFinalidadesSecundarias: false })
      expect((await listarClientesParaComunicacionComercial(contexto(db, admin))).some((c) => c.clienteId === cli.id)).toBe(false)

      // Re-activar y revocar atendiendo solicitud ARCO de 'revocacion'
      await actualizarPreferenciaComercialPortal(contexto(db, actorCli), { aceptaFinalidadesSecundarias: true })
      const solRev = await crearSolicitudArco(contexto(db, actorCli), { tipo: 'revocacion', descripcion: 'Revoco uso comercial' })
      await atenderSolicitudArco(contexto(db, admin), { solicitudId: solRev.id, estado: 'atendida', respuesta: 'Revocación aplicada' })
      expect((await listarClientesParaComunicacionComercial(contexto(db, admin))).some((c) => c.clienteId === cli.id)).toBe(false)

      // Crear venta, contrato, ticket, prospecto, cotización y documento para probar exportarPaqueteArco y ejecutarCancelacionArco
      await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Estándar ARCO',
        version: 1,
        titulo: 'PROMESA',
        vendedorRepresentante: 'OTRU',
        vendedorDomicilio: 'Calle 1',
        vendedorEmail: 'v@ruiz.test',
        vendedorTelefono: '3300000000',
      })
      const v = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: v.id, enganche: '60,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
      await generarContratoVenta(contexto(db, admin), alm, { ventaId: v.id })
      const docCli = await subirDocumento(
        contexto(db, admin),
        alm,
        { entidad: 'cliente', entidadId: cli.id, tipo: 'identificacion', nombreOriginal: 'ine.pdf' },
        PDF_MINIMO,
      )
      await crearTicketCliente(contexto(db, actorCli), { asunto: 'Duda contrato', mensaje: 'Detalle de duda sobre contrato firmado.' })
      const pros = await crearProspecto(contexto(db, admin), { nombre: 'Elena P', email: 'elena.priv@ruiz.test', telefono: '3311223344' })
      await vincularProspectoACliente(contexto(db, admin), { prospectoId: pros.id, clienteId: cli.id })
      await crearCotizacion(contexto(db, admin), {
        loteId: (await crearLoteDePrueba(db, admin, des.id, { manzana: 'P', numero: '2' })).id,
        clienteId: cli.id,
        porcentajeEnganche: 20,
        plazoMeses: 12,
        nombreCliente: 'Elena',
        apellidoPaternoCliente: 'Privacidad',
        telefonoCliente: '3311223344',
      })

      const paquete = await exportarPaqueteArco(contexto(db, actorCli), cli.id)
      const txtPaquete = JSON.stringify(paquete)
      expect(txtPaquete).not.toContain('vendedorUsuarioId')
      expect(txtPaquete).not.toContain('pdfStorageKey')
      expect(txtPaquete).not.toContain('generadoPor')
      expect(Array.isArray(paquete.contratos) && paquete.contratos.length).toBe(1)
      expect(Array.isArray(paquete.mensajesSoporte) && paquete.mensajesSoporte.length).toBe(1)

      // ejecutarCancelacionArco bloquea mientras la venta siga activa
      const solCancel = await crearSolicitudArco(contexto(db, actorCli), { tipo: 'cancelacion', descripcion: 'Solicito supresión total' })
      await expect(
        ejecutarCancelacionArco(contexto(db, admin), alm, { clienteId: cli.id, solicitudId: solCancel.id, motivo: 'Baja solicitada por titular' }),
      ).rejects.toThrow('venta vigente')

      // Al cancelar la venta (sin devolución al no haber pagos) ya procede supresión completa + borrado de archivos
      await cancelarVenta(contexto(db, admin), { ventaId: v.id, motivo: 'Cancelación previa a supresión ARCO' })
      const resCancel = await ejecutarCancelacionArco(contexto(db, admin), alm, {
        clienteId: cli.id,
        solicitudId: solCancel.id,
        motivo: 'Supresión ARCO ejecutada tras cierre',
      })
      expect(resCancel.archivosEliminados).toBe(1)
      await expect(alm.leer(docCli.storageKey)).rejects.toThrow()
      expect(await db.select().from(cuentas).where(eq(cuentas.userId, uCli))).toHaveLength(0)
      expect(await db.select().from(dosFactores).where(eq(dosFactores.userId, uCli))).toHaveLength(0)
      const [solFin] = await db.select().from(solicitudesArco).where(eq(solicitudesArco.id, solCancel.id))
      expect(solFin?.estado).toBe('atendida')
      const [tkFin] = await db.select().from(ticketsSoporte).where(eq(ticketsSoporte.clienteId, cli.id))
      expect(tkFin?.nombre).toBe('TITULAR ANONIMIZADO')
      const [msgFin] = await db.select().from(mensajesSoporte).where(eq(mensajesSoporte.ticketId, tkFin!.id))
      expect(msgFin?.autorNombre).toBe('TITULAR ANONIMIZADO')
      const [prosFin] = await db.select().from(prospectos).where(eq(prospectos.id, pros.id))
      expect(prosFin?.nombre).toBe('TITULAR ANONIMIZADO')
      const [cotFin] = await db.select().from(cotizaciones).where(eq(cotizaciones.clienteId, cli.id))
      expect(cotFin?.nombreCliente).toBe('TITULAR')

      // Retención sin starvation: 205 bloqueados primero + 1 elegible al final -> SQL NOT EXISTS anonimiza al #206
      const fechaVieja = new Date('2020-01-01T00:00:00Z')
      const bloqueadosValues = Array.from({ length: 205 }, (_, i) => ({
        nombre: `Bloqueado${i}`,
        apellidoPaterno: 'Antiguo',
        estado: 'activo' as const,
        createdAt: fechaVieja,
        updatedAt: fechaVieja,
      }))
      const insertadosBloq = await db.insert(clientes).values(bloqueadosValues).returning({ id: clientes.id })
      await db.insert(solicitudesArco).values(
        insertadosBloq.map((b) => ({
          clienteId: b.id,
          tipo: 'acceso' as const,
          descripcion: 'ARCO abierta bloqueando retención',
          venceAt: '2026-12-31',
          estado: 'pendiente' as const,
        })),
      )
      const [elegible] = await db
        .insert(clientes)
        .values({ nombre: 'Elegible', apellidoPaterno: 'SinBloqueo', estado: 'activo', createdAt: fechaVieja, updatedAt: fechaVieja })
        .returning()

      // Sin plazo -> no-op
      expect(await anonimizarClientesPorRetencion(contexto(db, { tipo: 'sistema', proceso: 'cron' }, AHORA), undefined, alm)).toEqual({
        configurado: false,
        anonimizados: 0,
      })

      const ret = await anonimizarClientesPorRetencion(contexto(db, { tipo: 'sistema', proceso: 'cron' }, AHORA), 24, alm)
      expect(ret).toEqual({ configurado: true, anonimizados: 1 })
      const [elegiblePost] = await db.select().from(clientes).where(eq(clientes.id, elegible!.id))
      expect(elegiblePost?.estado).toBe('anonimizado')

      // recifrarExpedientesDesactualizados NO modifica clientes.updatedAt
      const cifV1 = crearCifrador({ llaves: [['v1', LLAVE_PRUEBA_V1]], llaveHmac: LLAVE_PRUEBA_HMAC })
      const cifV2 = crearCifrador({
        llaves: [
          ['v1', LLAVE_PRUEBA_V1],
          ['v2', Buffer.alloc(32, 2).toString('base64')],
        ],
        llaveHmac: LLAVE_PRUEBA_HMAC,
      })
      const cliRot = await crearCliente(
        {
          db,
          actor: admin,
          ahora: fechaVieja,
          cifrado: cifV1,
        },
        { nombre: 'Rotar', apellidoPaterno: 'Llave', curp: 'ROTA900101HJCRRN01' },
      )
      await db.update(clientes).set({ updatedAt: fechaVieja }).where(eq(clientes.id, cliRot.id))
      const [antesRot] = await db.select({ updatedAt: clientes.updatedAt }).from(clientes).where(eq(clientes.id, cliRot.id))
      const rotRes = await recifrarExpedientesDesactualizados({
        db,
        actor: admin,
        ahora: AHORA,
        cifrado: cifV2,
      })
      expect(rotRes.recifrados).toBeGreaterThanOrEqual(1)
      const [despuesRot] = await db.select({ updatedAt: clientes.updatedAt, curpCifrado: clientes.curpCifrado }).from(clientes).where(eq(clientes.id, cliRot.id))
      expect(despuesRot?.curpCifrado).toMatch(/^v2\./)
      expect(despuesRot?.updatedAt.getTime()).toBe(antesRot?.updatedAt.getTime())

      // Asegurar que la prueba de consentimientos también conserva filas inmutables
      expect((await db.select().from(consentimientos).where(eq(consentimientos.clienteId, cli.id))).length).toBeGreaterThanOrEqual(3)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('7. Mantenimiento (P2-2): purgarRegistrosExpirados elimina expirados de límites, sesiones y verificaciones conservando vigentes', async () => {
    const uId = await crearUsuarioDePrueba(db, 'Mantenimiento')
    const vencida = new Date(AHORA.getTime() - 3_600_000)
    const vigente = new Date(AHORA.getTime() + 3_600_000)

    await db.insert(limitesPeticiones).values([
      { id: 'lim_exp', key: 'k:expirada', count: 5, lastRequest: AHORA.getTime() - 90_000_000 },
      { id: 'lim_vig', key: 'k:vigente', count: 1, lastRequest: AHORA.getTime() - 10_000 },
    ])
    await db.insert(sesiones).values([
      { id: 'ses_exp', userId: uId, token: 'tok_exp', expiresAt: vencida },
      { id: 'ses_vig', userId: uId, token: 'tok_vig', expiresAt: vigente },
    ])
    await db.insert(verificaciones).values([
      { id: 'ver_exp', identifier: 'id1', value: 'v1', expiresAt: vencida },
      { id: 'ver_vig', identifier: 'id2', value: 'v2', expiresAt: vigente },
    ])

    const purga = await purgarRegistrosExpirados(contexto(db, { tipo: 'sistema', proceso: 'cron' }, AHORA))
    expect(purga).toEqual({ limitesEliminados: 1, sesionesEliminadas: 1, verificacionesEliminadas: 1 })
    expect(await db.select().from(limitesPeticiones)).toHaveLength(1)
    expect(await db.select().from(sesiones)).toHaveLength(1)
    expect(await db.select().from(verificaciones)).toHaveLength(1)
  })

  it('8. Operaciones, contratos, sellos y Quentli: cotizaciones, prospectos/perfil, plantillas, cancelarContrato, estado_cuenta y aislamiento cron', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-ops-ol2-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-storage-prueba-integridad')
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
      const l1 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'Q', numero: '1' })
      const l2 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'Q', numero: '2' })
      const l3 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'Q', numero: '3' })
      const cli = await crearCliente(contexto(db, admin), { nombre: 'Sofía', apellidoPaterno: 'Operaciones' })
      const uCli = await crearUsuarioDePrueba(db, 'Sofía Operaciones')
      await db.update(clientes).set({ usuarioId: uCli }).where(eq(clientes.id, cli.id))
      const actorCli = { tipo: 'cliente', usuarioId: uCli, clienteId: cli.id } as const

      // crearCotizacion rechaza fechaPrimeraCuota anterior a hoyMx(AHORA)
      await expect(
        crearCotizacion(contexto(db, admin, AHORA), {
          loteId: l1.id,
          porcentajeEnganche: 20,
          plazoMeses: 12,
          fechaPrimeraCuota: '2026-10-01',
          nombreCliente: 'Sofía',
          apellidoPaternoCliente: 'Ops',
          telefonoCliente: '3312345678',
        }),
      ).rejects.toThrow(ErrorDeNegocio)

      // convertirCotizacionEnApartado rechaza si el precio del lote cayó <= engancheCentavos
      const cotBaja = await crearCotizacion(contexto(db, admin, AHORA), {
        loteId: l1.id,
        enganche: '150,000.00',
        plazoMeses: 12,
        nombreCliente: 'Sofía',
        apellidoPaternoCliente: 'Ops',
        telefonoCliente: '3312345678',
      })
      await db.update(lotes).set({ precioCentavos: 12_000_000 }).where(eq(lotes.id, l1.id))
      await expect(convertirCotizacionEnApartado(contexto(db, admin, AHORA), { cotizacionId: cotBaja.id })).rejects.toThrow(
        'precio actual del lote',
      )

      // actualizarSeguimientoProspecto preserva notas cuando se omiten
      const pros = await crearProspecto(contexto(db, admin), {
        nombre: 'Prospecto Notas',
        email: 'pnotas@ruiz.test',
        notas: 'Nota comercial inicial',
      })
      const prosAct = await actualizarSeguimientoProspecto(contexto(db, admin), {
        prospectoId: pros.id,
        etapa: 'contactado',
      })
      expect(prosAct.notas).toBe('Nota comercial inicial')

      // actualizarMiContactoPortal preserva domicilio cuando se omite
      await actualizarMiContactoPortal(contexto(db, actorCli), {
        telefono: '3311112222',
        domicilio: { calle: 'Av. Patria', numeroExterior: '100', codigoPostal: '45000' },
      })
      await actualizarMiContactoPortal(contexto(db, actorCli), { telefono: '3399998888' })
      const [cliDom] = await db.select().from(clientes).where(eq(clientes.id, cli.id))
      expect(cliDom?.domicilio?.calle).toBe('Av. Patria')

      // Plantilla de tipo 'convenio' en el desarrollo NO debe usarse para contrato de 'venta'
      await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Plantilla Convenio Desarrollo',
        desarrolloId: des.id,
        tipo: 'convenio',
        version: 1,
        titulo: 'CONVENIO NO USAR EN VENTA',
        vendedorRepresentante: 'REP CONVENIO',
        vendedorDomicilio: 'Calle X',
        vendedorEmail: 'c@ruiz.test',
        vendedorTelefono: '3300000000',
      })
      const vVenta = await apartarLote(contexto(db, admin), { loteId: l2.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: vVenta.id, enganche: '60,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
      await registrarPagoCaja(contexto(db, admin), { ventaId: vVenta.id, monto: '60,000.00', formaPago: 'efectivo' })

      const gen = await generarContratoVenta(contexto(db, admin), alm, { ventaId: vVenta.id })
      expect(gen.contrato.datos).toBeTruthy()
      const [plantUsada] = await db
        .select()
        .from(esquema.plantillasContrato)
        .where(eq(esquema.plantillasContrato.id, gen.contrato.plantillaId))
      expect(plantUsada?.tipo).toBe('venta')

      // cancelarContrato y rechazo al repetir
      const cCanc = await cancelarContrato(contexto(db, admin), { contratoId: gen.contrato.id, motivo: 'Corrección de datos en escritura' })
      expect(cCanc.estado).toBe('cancelado')
      expect(cCanc.canceladoAt).not.toBeNull()
      await expect(cancelarContrato(contexto(db, admin), { contratoId: gen.contrato.id, motivo: 'Segundo intento' })).rejects.toThrow(
        ErrorDeNegocio,
      )

      // verificarSelloComprobante para 'estado_cuenta'
      const ec = await obtenerEstadoCuentaVenta(contexto(db, admin, AHORA), vVenta.id)
      const selloEc = calcularSelloComprobante({
        tipo: 'estado_cuenta',
        folioId: vVenta.id,
        referenciaId: l2.id,
        montoCentavos: ec.resumen.saldoTotalRestanteCentavos,
        fechaISO: hoyMx(AHORA),
        estado: ec.venta.estado,
      })
      const verifEc = await verificarSelloComprobante(contexto(db, admin, AHORA), {
        tipo: 'estado_cuenta',
        folioId: vVenta.id,
        sello: selloEc,
        fechaCalculo: hoyMx(AHORA),
      })
      expect(verifEc.valido).toBe(true)

      // iniciarPagoCuotaEnLinea regenera cobro si la factura previa en Quentli fue cancelada
      const cuotasL2 = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, vVenta.id), eq(cuotas.tipo, 'mensualidad')))
      const c1 = cuotasL2.sort((a, b) => a.numero - b.numero)[0]!
      const nov28 = new Date('2026-11-28T18:00:00Z')
      const ini1 = await iniciarPagoCuotaEnLinea(contexto(db, actorCli, nov28), quentli, { cuotaId: c1.id }, 'http://localhost:3001')
      const [cobroIni1] = await db.select().from(cobros).where(eq(cobros.id, ini1.cobroId))
      await quentli.cancelarFactura(cobroIni1!.pasarelaObjetoId!)
      const ini2 = await iniciarPagoCuotaEnLinea(contexto(db, actorCli, nov28), quentli, { cuotaId: c1.id }, 'http://localhost:3001')
      expect(ini2.cobroId).not.toBe(ini1.cobroId)

      // Aislamiento de fallos en prepararCobrosProximos y actualizarCobrosVencidos
      const v3 = await apartarLote(contexto(db, admin), { loteId: l3.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: v3.id, enganche: '60,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
      await registrarPagoCaja(contexto(db, admin), { ventaId: v3.id, monto: '60,000.00', formaPago: 'efectivo' })

      // v3 tiene cuota 2026-12-01 sin cobro pendiente aún; el primer request falla con 500 -> errores:1 y el loop no aborta
      const c2 = cuotasL2.sort((a, b) => a.numero - b.numero)[1]!
      expect(c2).toBeDefined()
      mock.simularErrorEnSiguiente(500, 'Timeout pasarela')
      const resPrep = await prepararCobrosProximos(contexto(db, { tipo: 'sistema', proceso: 'cron' }, nov28), quentli)
      expect(resPrep.errores).toBe(1)

      // Generar cobro pendiente para la primera cuota de v3 para contar con al menos 2 cobros vencidos en dic10
      const [c1V3] = (await db.select().from(cuotas).where(and(eq(cuotas.ventaId, v3.id), eq(cuotas.tipo, 'mensualidad')))).sort(
        (a, b) => a.numero - b.numero,
      )
      await iniciarPagoCuotaEnLinea(contexto(db, actorCli, nov28), quentli, { cuotaId: c1V3!.id }, 'http://localhost:3001')

      mock.simularErrorEnSiguiente(500, 'Timeout actualización')
      const dic10 = new Date('2026-12-10T18:00:00Z')
      const resAct = await actualizarCobrosVencidos(contexto(db, { tipo: 'sistema', proceso: 'cron' }, dic10), quentli)
      expect(resAct.errores).toBe(1)
      expect(resAct.actualizados).toBeGreaterThanOrEqual(1)

      // conciliarQuentli clasifica enRevision sin reportar como pagadoEnQuentliNoRegistrado
      const [cobroRev] = await db
        .insert(cobros)
        .values({
          ventaId: vVenta.id,
          clienteId: cli.id,
          tipo: 'apartado',
          montoCentavos: 200_000,
          desglose: { capital: 200_000, recargo: 0, cargosExtra: 0 },
          estado: 'cancelado',
          revisarReembolso: true,
          pasarela: 'quentli',
          pasarelaObjetoId: 'ps_concilia_revision',
        })
        .returning()
      mock.sesiones.set('ps_concilia_revision', {
        id: 'ps_concilia_revision',
        status: 'FINALIZED',
        isPaid: true,
        totalAmount: 200_000,
        amountPaid: 200_000,
        paymentType: 'CARD',
        metadata: [{ key: 'cobro_id', value: String(cobroRev!.id) }],
      })
      const conciliacion = await conciliarQuentli(contexto(db, { tipo: 'sistema', proceso: 'cron' }, dic10), quentli)
      expect(conciliacion.enRevision).toEqual(expect.arrayContaining([{ objetoId: 'ps_concilia_revision', cobroId: cobroRev!.id }]))
      expect(conciliacion.pagadoEnQuentliNoRegistrado.some((x) => x.objetoId === 'ps_concilia_revision')).toBe(false)

      // mock.generarWebhookFirmado con timestamp genera firma canónica aceptada con exigirTimestamp: true
      const ts = String(Math.floor(AHORA.getTime() / 1000))
      const wh = mock.generarWebhookFirmado({
        eventoId: 'evt_canon_mock',
        eventType: 'PAYMENT_FINALIZED',
        objetoId: 'ps_concilia_revision',
        secreto: 'sec_canonico_123456',
        timestamp: ts,
      })
      const rWh = await procesarWebhookQuentli(contexto(db, { tipo: 'sistema', proceso: 'webhook' }, AHORA), quentli, {
        cuerpoCrudo: wh.cuerpo,
        firmaHeader: wh.firma,
        timestampHeader: ts,
        secretoWebhook: 'sec_canonico_123456',
        exigirTimestamp: true,
      })
      expect(rWh.status).toBe(200)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
