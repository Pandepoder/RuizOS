import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Writable } from 'node:stream'
import { ErrorDePermiso } from '@ruiz/auth'
import { crearAuth } from '@ruiz/auth/servidor'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { crearClienteQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { and, eq } from 'drizzle-orm'
import pino from 'pino'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resolverCredencialesAdminInicial } from '../seed/init-admin'
import {
  apartarLote,
  bloquearLote,
  desbloquearLote,
  cambiarPasswordStaff,
  cancelarConvenio,
  cancelarVenta,
  confirmarCambioPasswordStaff,
  crearAlmacenamientoLocal,
  crearCliente,
  crearConvenio,
  crearCorreoEnMemoria,
  crearCotizacion,
  crearCuentaBancaria,
  crearInvitacionPortal,
  crearOpcionesLogger,
  crearPlantillaContrato,
  convertirCotizacionEnApartado,
  darDeAltaStaff,
  descargarContratoPdf,
  editarCuentaBancaria,
  editarLote,
  esStaffActivo,
  extraerIpDeHeaders,
  formalizarVenta,
  generarContratoVenta,
  listarCobrosRevision,
  listarContratosVenta,
  listarCuotasPendientesYVencidas,
  listarDocumentos,
  listarMisContratosPortal,
  normalizarIp,
  obtenerEstadoCuentaVenta,
  obtenerMiPerfilPortal,
  obtenerResumenDashboard,
  obtenerUrlDescargaDocumento,
  procesarWebhookQuentli,
  registrarPagoCaja,
  reprocesarEventosPasarela,
  restablecer2faStaff,
  rotar2faPropioStaff,
  sincronizarConvenios,
  subirDocumento,
  traspasarVenta,
  validarTokenInvitacion,
  vencerEnganches,
  aceptarInvitacionPortal,
} from '../src'
import { AHORA, LOTE, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'

const { aplicacionesPago, auditLog, clientes, cobros, contratos, convenios, cuotas, dosFactores, eventosPasarela, lotes, perfilesStaff, usuarios, ventas } = esquema
const { db } = usarBase()

const PDF_MINIMO = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n')

describe('Oleada 1 — correcciones críticas P0 sin regresiones', () => {
  let mock: ServidorMockQuentli
  let quentli: ReturnType<typeof crearClienteQuentli>

  beforeAll(async () => {
    mock = await iniciarMockQuentli(0)
    quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'quentli-oleada1-test-key' })
  })

  afterAll(async () => {
    await mock.cerrar()
  })

  it('1. Logger redacta PII y secretos en nivel raíz, profundidad 1 y profundidad 2', () => {
    const salida: string[] = []
    const destino = new Writable({
      write(chunk, _enc, cb) {
        salida.push(String(chunk))
        cb()
      },
    })
    const log = pino(crearOpcionesLogger('info'), destino)
    log.info(
      {
        curp: 'FIPA900101MJCCRN08',
        email: 'secreto@ruiz.test',
        password: 'ClaveUltraSecreta123!',
        token: 'tok_super_secreto',
        anidado: { rfc: 'FIPA900101AB1', telefono: '3312345678' },
        req: { headers: { authorization: 'Bearer secret', cookie: 'sid=123' }, body: { claveElector: 'INE123' } },
      },
      'evento prueba',
    )
    const linea = salida.join('')
    expect(linea).not.toContain('FIPA900101MJCCRN08')
    expect(linea).not.toContain('secreto@ruiz.test')
    expect(linea).not.toContain('ClaveUltraSecreta123!')
    expect(linea).not.toContain('tok_super_secreto')
    expect(linea).not.toContain('FIPA900101AB1')
    expect(linea).not.toContain('3312345678')
    expect(linea).not.toContain('Bearer secret')
    expect(linea).not.toContain('sid=123')
    expect(linea).not.toContain('INE123')
    expect(linea).toContain('[REDACTADO]')
  })

  it('2. init-admin bloquea SEED_ADMIN_* y credenciales demo en producción', () => {
    expect(() =>
      resolverCredencialesAdminInicial({
        NODE_ENV: 'production',
        SEED_ADMIN_EMAIL: 'admin@ruiz.test',
        SEED_ADMIN_PASSWORD: 'solo-local-admin-ficticio-2026',
      }),
    ).toThrow(/INIT_ADMIN_EMAIL/)

    expect(() =>
      resolverCredencialesAdminInicial({
        NODE_ENV: 'production',
        INIT_ADMIN_EMAIL: 'admin@ruiz.test',
        INIT_ADMIN_PASSWORD: 'ClaveRealProduccion2026!',
      }),
    ).toThrow(/demostración/)

    expect(() =>
      resolverCredencialesAdminInicial({
        NODE_ENV: 'production',
        INIT_ADMIN_EMAIL: 'director@tudominio.mx',
        INIT_ADMIN_PASSWORD: 'solo-local-admin-ficticio-2026',
      }),
    ).toThrow(/demostración/)

    expect(
      resolverCredencialesAdminInicial({
        NODE_ENV: 'production',
        INIT_ADMIN_EMAIL: 'director@tudominio.mx',
        INIT_ADMIN_PASSWORD: 'ClaveRealProduccion2026!',
      }),
    ).toEqual({
      email: 'director@tudominio.mx',
      password: 'ClaveRealProduccion2026!',
      nombre: 'Administrador Principal',
    })

    expect(
      resolverCredencialesAdminInicial({
        NODE_ENV: 'development',
        SEED_ADMIN_EMAIL: 'admin@ruiz.test',
        SEED_ADMIN_PASSWORD: 'solo-local-admin-ficticio-2026',
      }).email,
    ).toBe('admin@ruiz.test')
  })

  it('3. extraerIpDeHeaders evita spoofing de CF-Connecting-IP sin Cloudflare y reconoce CGNAT 100.64/10', () => {
    const hSpoof = new Headers({
      'cf-connecting-ip': '198.51.100.99',
      'x-real-ip': '189.203.10.10',
      'x-forwarded-for': '1.1.1.1, 189.203.10.10',
    })
    expect(extraerIpDeHeaders(hSpoof)).toBe('189.203.10.10')
    expect(extraerIpDeHeaders(hSpoof, { confiarCloudflare: true })).toBe('198.51.100.99')
    expect(normalizarIp('189.203.10.25, 100.64.12.8')).toBe('189.203.10.25')
    expect(normalizarIp('189.203.10.25, fe80::1')).toBe('189.203.10.25')
  })

  it('4. Staff: cambiarPasswordStaff, rotar2faPropioStaff y esStaffActivo funcionan de extremo a extremo', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const authAdmin = crearAuth({ db, app: 'admin', urlBase: 'http://localhost:3000', secreto: 'secreto-pruebas-admin-32-caracteres-ok' })
    const { perfil, passwordInicial } = await darDeAltaStaff(contexto(db, admin), authAdmin, {
      nombre: 'Colaborador Seguro',
      email: 'colab.seguro@ruiz.test',
      rol: 'finanzas',
    })
    expect(await esStaffActivo(db, perfil.usuarioId)).toBe(true)

    const { headers } = await authAdmin.api.signInEmail({
      body: { email: 'colab.seguro@ruiz.test', password: passwordInicial },
      returnHeaders: true,
    })
    const cookieHeaders = new Headers({ cookie: headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') })
    await db.insert(dosFactores).values({ id: 'df_rot_1', secret: 'SECRETO', backupCodes: '[]', userId: perfil.usuarioId })
    await db.update(usuarios).set({ twoFactorEnabled: true }).where(eq(usuarios.id, perfil.usuarioId))

    const actorColab = { tipo: 'staff', usuarioId: perfil.usuarioId, rol: 'finanzas', activo: true } as const
    await expect(confirmarCambioPasswordStaff(contexto(db, actorColab))).rejects.toThrow(ErrorDeNegocio)

    await expect(
      cambiarPasswordStaff(contexto(db, actorColab), authAdmin, cookieHeaders, {
        passwordActual: 'clave-incorrecta-123',
        passwordNueva: 'NuevaClaveSegura2026!',
        revocarOtrasSesiones: false,
      }),
    ).rejects.toThrow('Verifica tu clave actual')

    await cambiarPasswordStaff(contexto(db, actorColab), authAdmin, cookieHeaders, {
      passwordActual: passwordInicial,
      passwordNueva: 'NuevaClaveSegura2026!',
      revocarOtrasSesiones: false,
    })
    const [perfilDespues] = await db.select().from(perfilesStaff).where(eq(perfilesStaff.usuarioId, perfil.usuarioId))
    expect(perfilDespues?.requiereCambioPassword).toBe(false)

    // Rotación 2FA rechaza contraseña errónea y limpia secreto con la nueva contraseña
    await expect(
      rotar2faPropioStaff(contexto(db, actorColab), authAdmin, { passwordActual: passwordInicial }),
    ).rejects.toThrow('Verifica tu contraseña actual')

    await rotar2faPropioStaff(contexto(db, actorColab), authAdmin, { passwordActual: 'NuevaClaveSegura2026!' })
    const [usrDespues] = await db.select().from(usuarios).where(eq(usuarios.id, perfil.usuarioId))
    expect(usrDespues?.twoFactorEnabled).toBe(false)
    expect(await db.select().from(dosFactores).where(eq(dosFactores.userId, perfil.usuarioId))).toHaveLength(0)

    const logsRot = await db.select().from(auditLog).where(eq(auditLog.accion, 'rotacion_2fa_propio'))
    expect(logsRot).toHaveLength(1)

    await restablecer2faStaff(contexto(db, admin), { usuarioId: perfil.usuarioId })
  })

  it('5. Invitaciones: máscara no filtra dígitos y límite de 3 fallos cubre las 72 horas completas', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const cli = await crearCliente(contexto(db, admin), {
      nombre: 'Mariana',
      apellidoPaterno: 'Invitada',
      email: 'mariana.inv@ruiz.test',
      telefono: '33 9988 7766',
    })
    const inv = await crearInvitacionPortal(contexto(db, admin, AHORA), crearCorreoEnMemoria(), 'http://localhost:3001', { clienteId: cli.id })
    const token = new URL(inv.urlInvitacion).searchParams.get('token')!
    const valid = await validarTokenInvitacion(db, token, AHORA)
    expect(valid.valida).toBe(true)
    if (valid.valida) expect(valid.telefonoMascara).toBe('••• ••••')

    const authPortal = crearAuth({ db, app: 'portal', urlBase: 'http://localhost:3001', secreto: 'secreto-pruebas-portal-32-caracteres-ok' })
    const intentar = (fecha: Date, tel4?: string) =>
      aceptarInvitacionPortal(
        contexto(db, { tipo: 'sistema', proceso: 'migracion' }, fecha),
        authPortal,
        {
          token,
          password: 'PasswordSegura1234',
          ...(tel4 ? { telefonoUltimos4: tel4 } : {}),
          aceptaAviso: true,
          aceptaFinalidadesSecundarias: false,
          avisoVersion: 'JU-FO-001 REV 1',
        },
        'JU-FO-001 REV 1',
        { exigirTelefonoSiExiste: true },
      )

    await expect(intentar(AHORA)).rejects.toThrow('últimos 4 dígitos')
    await expect(intentar(AHORA, '0000')).rejects.toThrow(ErrorDeNegocio)
    // 2 horas después (ventana previa de 1 h habría reseteado): sigue acumulando fallos hasta quemar al 3ro
    const dosHorasDespues = new Date(AHORA.getTime() + 2 * 3_600_000)
    await expect(intentar(dosHorasDespues, '1111')).rejects.toThrow(ErrorDeNegocio)
    const cincoHorasDespues = new Date(AHORA.getTime() + 5 * 3_600_000)
    await expect(intentar(cincoHorasDespues, '2222')).rejects.toThrow('múltiples intentos fallidos')
    await expect(intentar(cincoHorasDespues, '7766')).rejects.toThrow(ErrorDeNegocio)
  })

  it('6. RBAC: ver_datos_sensibles requerido para contratos/identificaciones y editar_clientes al convertir cotización', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-rbac-ol1-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-storage-prueba-integridad')
      const admin = await crearStaffDePrueba(db, 'admin')
      const vendedor = await crearStaffDePrueba(db, 'vendedor')
      const finanzas = await crearStaffDePrueba(db, 'finanzas')

      const des = await crearDesarrolloDePrueba(db, admin)
      const l1 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'B', numero: '1' })
      const l2 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'B', numero: '2' })
      const cli = await crearCliente(contexto(db, admin), { nombre: 'Oscar', apellidoPaterno: 'Sensible' })

      const docIne = await subirDocumento(
        contexto(db, admin),
        alm,
        { entidad: 'cliente', entidadId: cli.id, tipo: 'identificacion', nombreOriginal: 'ine.pdf' },
        PDF_MINIMO,
      )
      await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Estándar',
        version: 1,
        titulo: 'PROMESA',
        vendedorRepresentante: 'OTRU',
        vendedorDomicilio: 'Calle 1',
        vendedorEmail: 'v@ruiz.test',
        vendedorTelefono: '3300000000',
      })
      const venta = await apartarLote(contexto(db, admin), { loteId: l1.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: venta.id, enganche: '20,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
      const gen = await generarContratoVenta(contexto(db, admin), alm, { ventaId: venta.id })

      await expect(descargarContratoPdf(contexto(db, vendedor), alm, gen.contrato.id)).rejects.toThrow(ErrorDePermiso)
      await expect(descargarContratoPdf(contexto(db, finanzas), alm, gen.contrato.id)).rejects.toThrow(ErrorDePermiso)
      await expect(obtenerUrlDescargaDocumento(contexto(db, vendedor), alm, docIne.id)).rejects.toThrow(ErrorDePermiso)

      // Finanzas no tiene editar_clientes: no puede convertir cotización sin cliente existente
      const cot = await crearCotizacion(contexto(db, finanzas), {
        loteId: l2.id,
        porcentajeEnganche: 20,
        plazoMeses: 24,
        nombreCliente: 'Prospecto',
        apellidoPaternoCliente: 'Nuevo',
        telefonoCliente: '3311112222',
      })
      await expect(convertirCotizacionEnApartado(contexto(db, finanzas), { cotizacionId: cot.id })).rejects.toThrow(ErrorDePermiso)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('7. cancelarVenta con contrato poblado respeta CHECK contratos_cancelado_coherente', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-cancel-ol1-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-storage-prueba-integridad')
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin)
      const lote = await crearLoteDePrueba(db, admin, des.id)
      const cli = await crearCliente(contexto(db, admin), { nombre: 'Raúl', apellidoPaterno: 'Contrato' })
      await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Estándar',
        version: 1,
        titulo: 'PROMESA',
        vendedorRepresentante: 'OTRU',
        vendedorDomicilio: 'Calle 1',
        vendedorEmail: 'v@ruiz.test',
        vendedorTelefono: '3300000000',
      })
      const v = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: v.id, enganche: '20,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
      const gen = await generarContratoVenta(contexto(db, admin), alm, { ventaId: v.id })

      await cancelarVenta(contexto(db, admin), { ventaId: v.id, motivo: 'Desistimiento con contrato emitido' })
      const [c] = await db.select().from(contratos).where(eq(contratos.id, gen.contrato.id))
      expect(c?.estado).toBe('cancelado')
      expect(c?.canceladoAt).not.toBeNull()
      expect(c?.canceladoMotivo).toBe('Desistimiento con contrato emitido')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('8. editarLote (A-08): prohíbe cambiar disponibilidad de lotes en venta y limpia bloqueo expirado', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin)
    const loteVenta = await crearLoteDePrueba(db, admin, des.id, { manzana: 'E', numero: '1' })
    const loteBloq = await crearLoteDePrueba(db, admin, des.id, { manzana: 'E', numero: '2' })
    const cli = await crearCliente(contexto(db, admin), { nombre: 'A08', apellidoPaterno: 'Lote' })

    const v = await apartarLote(contexto(db, admin), { loteId: loteVenta.id, clienteId: cli.id })
    await expect(
      editarLote(contexto(db, admin), { ...LOTE, id: loteVenta.id, numero: '1', disponibilidad: 'disponible' }),
    ).rejects.toThrow(ErrorDeNegocio)

    await formalizarVenta(contexto(db, admin), { ventaId: v.id, enganche: '20,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
    await expect(
      editarLote(contexto(db, admin), { ...LOTE, id: loteVenta.id, numero: '1', disponibilidad: 'disponible' }),
    ).rejects.toThrow(ErrorDeNegocio)

    // Bloqueo de 1 día -> al expirar sigue bloqueado hasta desbloqueo explícito de admin; luego sí permite editar a no_disponible
    await bloquearLote(contexto(db, admin, AHORA), { loteId: loteBloq.id, motivo: 'Mantenimiento', dias: 1 })
    const trasExpirar = new Date(AHORA.getTime() + 48 * 3_600_000)
    await expect(
      editarLote(contexto(db, admin, trasExpirar), {
        ...LOTE,
        id: loteBloq.id,
        manzana: 'E',
        numero: '2',
        disponibilidad: 'no_disponible',
      }),
    ).rejects.toThrow(ErrorDeNegocio)
    await desbloquearLote(contexto(db, admin, trasExpirar), { loteId: loteBloq.id })
    const editado = await editarLote(contexto(db, admin, trasExpirar), {
      ...LOTE,
      id: loteBloq.id,
      manzana: 'E',
      numero: '2',
      disponibilidad: 'no_disponible',
    })
    expect(editado.estado).toBe('no_disponible')
    expect(editado.bloqueadoPor).toBeNull()
    expect(editado.bloqueadoHasta).toBeNull()
    expect(editado.motivoBloqueo).toBeNull()
  })

  it('9. traspasarVenta cancela contrato previo e impide al nuevo titular ver/descargar contrato o documentos del anterior', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-trasp-ol1-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-storage-prueba-integridad')
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin)
      const lote = await crearLoteDePrueba(db, admin, des.id)

      const cli1 = await crearCliente(contexto(db, admin), {
        nombre: 'TitularOriginal',
        apellidoPaterno: 'Primero',
        curp: 'FIPA900101MJCCRN08',
      })
      const cli2 = await crearCliente(contexto(db, admin), { nombre: 'TitularNuevo', apellidoPaterno: 'Segundo' })
      const u2 = await crearUsuarioDePrueba(db, 'TitularNuevo')
      await db.update(clientes).set({ usuarioId: u2 }).where(eq(clientes.id, cli2.id))
      const actorCli2 = { tipo: 'cliente', usuarioId: u2, clienteId: cli2.id } as const

      await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Estándar',
        version: 1,
        titulo: 'PROMESA',
        vendedorRepresentante: 'OTRU',
        vendedorDomicilio: 'Calle 1',
        vendedorEmail: 'v@ruiz.test',
        vendedorTelefono: '3300000000',
      })

      const venta = await apartarLote(contexto(db, admin, AHORA), { loteId: lote.id, clienteId: cli1.id })
      await formalizarVenta(contexto(db, admin, AHORA), { ventaId: venta.id, enganche: '20,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })
      const gen1 = await generarContratoVenta(contexto(db, admin, AHORA), alm, { ventaId: venta.id })
      const docVentaPrevio = await subirDocumento(
        contexto(db, admin, AHORA),
        alm,
        { entidad: 'venta', entidadId: venta.id, tipo: 'comprobante_domicilio', nombreOriginal: 'domicilio-anterior.pdf' },
        PDF_MINIMO,
      )

      const tTraspaso = new Date(AHORA.getTime() + 3_600_000)
      await traspasarVenta(contexto(db, admin, tTraspaso), {
        ventaId: venta.id,
        clienteNuevoId: cli2.id,
        notas: 'Cesión autorizada ante notario',
      })

      const [cAnterior] = await db.select().from(contratos).where(eq(contratos.id, gen1.contrato.id))
      expect(cAnterior?.estado).toBe('cancelado')

      expect(await listarContratosVenta(contexto(db, actorCli2), venta.id)).toHaveLength(0)
      expect(await listarMisContratosPortal(contexto(db, actorCli2))).toHaveLength(0)
      expect(await listarDocumentos(contexto(db, actorCli2), { entidad: 'venta', entidadId: venta.id })).toHaveLength(0)
      expect((await obtenerMiPerfilPortal(contexto(db, actorCli2))).documentos).toHaveLength(0)
      await expect(descargarContratoPdf(contexto(db, actorCli2), alm, gen1.contrato.id)).rejects.toThrow(ErrorDeNegocio)
      await expect(obtenerUrlDescargaDocumento(contexto(db, actorCli2), alm, docVentaPrevio.id)).rejects.toThrow(ErrorDePermiso)

      // Un nuevo contrato emitido tras el traspaso sí es visible para el nuevo titular
      const tPost = new Date(tTraspaso.getTime() + 60_000)
      const gen2 = await generarContratoVenta(contexto(db, admin, tPost), alm, { ventaId: venta.id })
      expect(await listarMisContratosPortal(contexto(db, actorCli2))).toHaveLength(1)
      const dl2 = await descargarContratoPdf(contexto(db, actorCli2), alm, gen2.contrato.id)
      expect(dl2.pdf.length).toBeGreaterThan(0)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('10. cancelarConvenio con múltiples pagos y sincronizarConvenios (incumplido) redistribuyen sin violar sobrepago', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
    const l1 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'C', numero: '1' })
    const l2 = await crearLoteDePrueba(db, admin, des.id, { manzana: 'C', numero: '2' })
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Luis', apellidoPaterno: 'Convenios' })

    // Venta 1: 2 mensualidades vencidas de $10,000 c/u + $500 recargo acordado -> convenio 2 meses de $10,250 c/u
    const v1 = await apartarLote(contexto(db, admin), { loteId: l1.id, clienteId: cli.id })
    await formalizarVenta(contexto(db, admin), { ventaId: v1.id, enganche: '60,000.00', plazoMeses: 24, fechaPrimeraCuota: '2026-12-01' })
    await registrarPagoCaja(contexto(db, admin), { ventaId: v1.id, monto: '60,000.00', formaPago: 'efectivo' })

    const ene20 = new Date('2027-01-20T18:00:00Z')
    const conv1 = await crearConvenio(contexto(db, admin, ene20), {
      ventaId: v1.id,
      fechaInicio: '2027-02-01',
      meses: 2,
      recargoAcordado: '500.00',
      motivo: 'Convenio 2 cuotas para regularizar',
    })
    const cuotasC1 = await db.select().from(cuotas).where(and(eq(cuotas.convenioId, conv1.convenio!.id), eq(cuotas.tipo, 'convenio')))
    // Pagar ambas cuotas del convenio ($10,250 + $10,249 = $20,499 > 2 cuotas de $10,000): excede capital de cuotas originales
    await registrarPagoCaja(contexto(db, admin, new Date('2027-02-01T18:00:00Z')), {
      ventaId: v1.id,
      monto: '10,250.00',
      formaPago: 'efectivo',
      cuotaObjetivoId: cuotasC1[0]!.id,
    })
    await registrarPagoCaja(contexto(db, admin, new Date('2027-02-10T18:00:00Z')), {
      ventaId: v1.id,
      monto: '10,249.00',
      formaPago: 'efectivo',
      cuotaObjetivoId: cuotasC1[1]!.id,
    })

    await cancelarConvenio(contexto(db, admin, new Date('2027-02-15T18:00:00Z')), {
      convenioId: conv1.convenio!.id,
      motivo: 'Prueba de cancelación con pagos repartidos',
    })
    const appsV1 = await db
      .select({ concepto: aplicacionesPago.concepto, montoCentavos: aplicacionesPago.montoCentavos })
      .from(aplicacionesPago)
      .innerJoin(cuotas, eq(cuotas.id, aplicacionesPago.cuotaId))
      .where(eq(cuotas.ventaId, v1.id))
    expect(appsV1.reduce((s, a) => s + a.montoCentavos, 0)).toBe(6_000_000 + 2_049_900)
    expect(appsV1.some((a) => a.concepto === 'recargo' && a.montoCentavos === 49_900)).toBe(true)

    // Venta 2: verificar que sincronizarConvenios al marcar incumplido restaura cuotas originales y no permite cancelar 'cumplido'
    const v2 = await apartarLote(contexto(db, admin), { loteId: l2.id, clienteId: cli.id })
    await formalizarVenta(contexto(db, admin), { ventaId: v2.id, enganche: '60,000.00', plazoMeses: 24, fechaPrimeraCuota: '2026-12-01' })
    await registrarPagoCaja(contexto(db, admin), { ventaId: v2.id, monto: '60,000.00', formaPago: 'efectivo' })
    const conv2 = await crearConvenio(contexto(db, admin, ene20), {
      ventaId: v2.id,
      fechaInicio: '2027-02-01',
      meses: 1,
      recargoAcordado: '0',
      motivo: 'Convenio que vencerá sin pago',
    })
    const feb20 = new Date('2027-02-20T18:00:00Z')
    const syncRes = await sincronizarConvenios(contexto(db, { tipo: 'sistema', proceso: 'cron' }, feb20))
    expect(syncRes.incumplidos).toBe(1)
    const [conv2Despues] = await db.select().from(convenios).where(eq(convenios.id, conv2.convenio!.id))
    expect(conv2Despues?.estado).toBe('incumplido')
    const cuotasOrigV2 = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, v2.id), eq(cuotas.tipo, 'mensualidad'), eq(cuotas.estado, 'vigente')))
    expect(cuotasOrigV2).toHaveLength(24)

    // Convenio pagado y marcado 'cumplido' no puede cancelarse posteriormente
    const conv3 = await crearConvenio(contexto(db, admin, feb20), {
      ventaId: v2.id,
      fechaInicio: '2027-03-01',
      meses: 1,
      recargoAcordado: '0',
      motivo: 'Convenio que se cumplirá completo',
    })
    const cuotasC3 = await db.select().from(cuotas).where(and(eq(cuotas.convenioId, conv3.convenio!.id), eq(cuotas.tipo, 'convenio')))
    await registrarPagoCaja(contexto(db, admin, new Date('2027-03-01T18:00:00Z')), {
      ventaId: v2.id,
      monto: '30,000.00',
      formaPago: 'efectivo',
      cuotaObjetivoId: cuotasC3[0]!.id,
    })
    const syncCumplido = await sincronizarConvenios(contexto(db, { tipo: 'sistema', proceso: 'cron' }, new Date('2027-03-02T18:00:00Z')))
    expect(syncCumplido.cumplidos).toBe(1)
    await expect(
      cancelarConvenio(contexto(db, admin, new Date('2027-03-02T18:00:00Z')), {
        convenioId: conv3.convenio!.id,
        motivo: 'Intento indebido de cancelar convenio cumplido',
      }),
    ).rejects.toThrow('Un convenio ya cumplido no se puede cancelar.')
  })

  it('11. Morosidad parcial: cuota vencida con abono parcial sigue en cartera vencida; cuota futura parcial no infla exigible hoy', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
    const lote = await crearLoteDePrueba(db, admin, des.id)
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Mora', apellidoPaterno: 'Parcial' })
    const v = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
    await formalizarVenta(contexto(db, admin), { ventaId: v.id, enganche: '60,000.00', plazoMeses: 24, fechaPrimeraCuota: '2026-12-01' })
    await registrarPagoCaja(contexto(db, admin), { ventaId: v.id, monto: '60,000.00', formaPago: 'efectivo' })

    // 20 dic 2026: cuota 1 (2026-12-01) vencida ($10,000 + recargo). Abonar $5,000 -> queda parcial pero vencida.
    const dic20 = new Date('2026-12-20T18:00:00Z')
    await registrarPagoCaja(contexto(db, admin, dic20), { ventaId: v.id, monto: '5,000.00', formaPago: 'efectivo' })

    const ec = await obtenerEstadoCuentaVenta(contexto(db, admin, dic20), v.id)
    expect(ec.resumen.cuotasVencidas).toBe(1)
    const dash = await obtenerResumenDashboard(contexto(db, admin, dic20))
    expect(dash.ventasConAtraso).toBe(1)
    expect(dash.carteraVencidaCentavos).toBeGreaterThan(0)
    const rep = await listarCuotasPendientesYVencidas(contexto(db, admin, dic20), { soloVencidas: true })
    expect(rep.countVencidas).toBe(1)
    expect(rep.cuotas[0]?.estaVencida).toBe(true)

    // Pagar el resto de cuota 1 + $1,000 hacia cuota 2 (vence 2027-01-01, > 7 días desde 20 dic)
    const restanteC1 = ec.saldos.find((s) => s.tipo === 'mensualidad' && s.numero === 1)!.pendienteTotalCentavos
    await registrarPagoCaja(contexto(db, admin, dic20), {
      ventaId: v.id,
      monto: ((restanteC1 + 100_000) / 100).toFixed(2),
      formaPago: 'efectivo',
    })
    const ecPost = await obtenerEstadoCuentaVenta(contexto(db, admin, dic20), v.id)
    expect(ecPost.resumen.cuotasVencidas).toBe(0)
    expect(ecPost.resumen.saldoExigibleHoyCentavos).toBe(0)
  })

  it('12. fechaPago retroactiva que evada recargos es bloqueada a cobranza_caja sin condonar_recargo', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const caja = await crearStaffDePrueba(db, 'cobranza_caja')
    const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '60,000.00' })
    const lote = await crearLoteDePrueba(db, admin, des.id)
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Retro', apellidoPaterno: 'Caja' })
    const v = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
    await formalizarVenta(contexto(db, admin), { ventaId: v.id, enganche: '60,000.00', plazoMeses: 24, fechaPrimeraCuota: '2026-12-01' })
    await registrarPagoCaja(contexto(db, admin), { ventaId: v.id, monto: '60,000.00', formaPago: 'efectivo' })

    const dic20 = new Date('2026-12-20T18:00:00Z')
    await expect(
      registrarPagoCaja(contexto(db, caja, dic20), { ventaId: v.id, monto: '10,000.00', formaPago: 'efectivo', fechaPago: '2026-12-01' }),
    ).rejects.toThrow(ErrorDePermiso)

    // Admin (con condonar_recargo) sí puede registrar fecha retroactiva
    const okAdmin = await registrarPagoCaja(contexto(db, admin, dic20), {
      ventaId: v.id,
      monto: '10,000.00',
      formaPago: 'efectivo',
      fechaPago: '2026-12-01',
    })
    expect(okAdmin.pago.fechaPago).toBe('2026-12-01')
  })

  it('13. vencerEnganches nunca cancela ventas ni libera lotes; solo reporta pendientes para revisión del personal', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00', diasEnganche: 15 })
    const lSinForm = await crearLoteDePrueba(db, admin, des.id, { manzana: 'G', numero: '1' })
    const lConForm = await crearLoteDePrueba(db, admin, des.id, { manzana: 'G', numero: '2' })
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Enganche', apellidoPaterno: 'Manual' })

    // Caso A: apartado pagado -> en_enganche sin formalizar
    const vSinForm = await apartarLote(contexto(db, admin, AHORA), { loteId: lSinForm.id, clienteId: cli.id })
    await registrarPagoCaja(contexto(db, admin, AHORA), { ventaId: vSinForm.id, monto: '2,000.00', formaPago: 'efectivo' })

    // Caso B: en_enganche formalizada sin pagar enganche
    const vConForm = await apartarLote(contexto(db, admin, AHORA), { loteId: lConForm.id, clienteId: cli.id })
    await registrarPagoCaja(contexto(db, admin, AHORA), { ventaId: vConForm.id, monto: '2,000.00', formaPago: 'efectivo' })
    await formalizarVenta(contexto(db, admin, AHORA), { ventaId: vConForm.id, enganche: '20,000.00', plazoMeses: 12, fechaPrimeraCuota: '2027-01-31' })

    const dia30 = new Date(AHORA.getTime() + 30 * 86_400_000)
    const r = await vencerEnganches(contexto(db, { tipo: 'sistema', proceso: 'cron' }, dia30))
    expect(r.vencidos).toBe(0)
    expect(r.requierenRevisionStaff).toBe(2)
    expect(r.ventasPendientesIds).toEqual([vSinForm.id, vConForm.id])

    const [vA] = await db.select().from(ventas).where(eq(ventas.id, vSinForm.id))
    const [vB] = await db.select().from(ventas).where(eq(ventas.id, vConForm.id))
    const [lA] = await db.select().from(lotes).where(eq(lotes.id, lSinForm.id))
    const [lB] = await db.select().from(lotes).where(eq(lotes.id, lConForm.id))
    expect(vA?.estado).toBe('en_enganche')
    expect(vB?.estado).toBe('en_enganche')
    expect(lA?.estado).toBe('apartado')
    expect(lB?.estado).toBe('vendido')
  })

  it('14. listarCobrosRevision incluye cobros cancelados PQ-14 y reprocesarEventosPasarela evita starvation y abortos', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin)
    const lote = await crearLoteDePrueba(db, admin, des.id)
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Cobro', apellidoPaterno: 'Revision' })
    const v = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })

    const [cobroCancelado] = await db
      .insert(cobros)
      .values({
        ventaId: v.id,
        clienteId: cli.id,
        tipo: 'apartado',
        montoCentavos: 200_000,
        desglose: { capital: 200_000, recargo: 0, cargosExtra: 0 },
        estado: 'cancelado',
        revisarReembolso: true,
        motivoRevision: 'Pago tardío PQ-14',
        pasarela: 'quentli',
        pasarelaObjetoId: 'ps_pq14_cancelado',
      })
      .returning()

    const listaRev = await listarCobrosRevision(contexto(db, admin))
    expect(listaRev.some((c) => c.id === cobroCancelado!.id)).toBe(true)

    // Evento cuyo cobro existe pero Quentli falla con 500 (id menor para ejecutarse primero sin abortar al siguiente)
    const objError = 'ps_error_500'
    await db.insert(cobros).values({
      ventaId: v.id,
      clienteId: cli.id,
      tipo: 'apartado',
      montoCentavos: 200_000,
      desglose: { capital: 200_000, recargo: 0, cargosExtra: 0 },
      estado: 'pendiente',
      pasarela: 'quentli',
      pasarelaObjetoId: objError,
    })
    await db.insert(eventosPasarela).values({
      pasarela: 'quentli',
      eventoId: 'evt_error_500',
      tipo: 'PAYMENT_FINALIZED',
      payload: { data: { sessionId: objError } },
      firmaValida: true,
      intentos: 0,
      resultado: 'error_pendiente',
    })

    // Webhook recibido cuando cobro aún no existe -> queda pendiente de reproceso
    const ts = String(Math.floor(AHORA.getTime() / 1000))
    const objId = 'ps_reproceso_ok'
    mock.sesiones.set(objId, {
      id: objId,
      status: 'PAID',
      isPaid: true,
      totalAmount: 200_000,
      amountPaid: 200_000,
      paymentType: 'CARD',
      metadata: [],
    })
    const ev = mock.generarWebhookFirmado({ eventoId: 'evt_no_cobro', eventType: 'PAYMENT_FINALIZED', objetoId: objId, secreto: 'sec_1234567890123456', timestamp: ts })
    const rWh = await procesarWebhookQuentli(contexto(db, { tipo: 'sistema', proceso: 'webhook' }, AHORA), quentli, {
      cuerpoCrudo: ev.cuerpo,
      firmaHeader: ev.firma,
      timestampHeader: ts,
      secretoWebhook: 'sec_1234567890123456',
    })
    expect(rWh.body.resultado).toBe('cobro_no_encontrado')

    // Insertar 105 eventos ya agotados (intentos = 5) para probar que no causan starvation al evento pendiente
    const agotados = Array.from({ length: 105 }, (_, i) => ({
      pasarela: 'quentli' as const,
      eventoId: `evt_agotado_${i}`,
      tipo: 'PAYMENT_FINALIZED',
      payload: { data: { sessionId: 'ps_inexistente' } },
      firmaValida: true,
      intentos: 5,
      resultado: 'error_pendiente',
    }))
    await db.insert(eventosPasarela).values(agotados)

    // Evento cuyo objeto falla en Quentli antes de otro válido: no aborta el cron
    const [cobroOk] = await db
      .insert(cobros)
      .values({
        ventaId: v.id,
        clienteId: cli.id,
        tipo: 'apartado',
        montoCentavos: 200_000,
        desglose: { capital: 200_000, recargo: 0, cargosExtra: 0 },
        estado: 'pendiente',
        pasarela: 'quentli',
        pasarelaObjetoId: objId,
      })
      .returning()
    mock.sesiones.set(objId, {
      id: objId,
      status: 'PAID',
      isPaid: true,
      totalAmount: 200_000,
      amountPaid: 200_000,
      paymentType: 'CARD',
      metadata: [{ key: 'cobro_id', value: String(cobroOk!.id) }],
    })

    mock.simularErrorEnSiguiente(500, 'Falla temporal Quentli')
    const rRep = await reprocesarEventosPasarela(contexto(db, { tipo: 'sistema', proceso: 'cron' }, AHORA), quentli, 'sec_1234567890123456')
    expect(rRep.procesados).toBe(1)
    expect(rRep.errores).toBe(1)
    const [evAct] = await db.select().from(eventosPasarela).where(eq(eventosPasarela.eventoId, 'evt_no_cobro'))
    expect(evAct?.procesadoAt).not.toBeNull()
    expect(evAct?.error).toBeNull()
  })

  it('15. editarCuentaBancaria conserva numeroCuenta y desarrolloId cuando se omiten', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const des = await crearDesarrolloDePrueba(db, admin)
    const cb = await crearCuentaBancaria(contexto(db, admin), {
      nombre: 'Cuenta Original',
      banco: 'BBVA',
      clabe: '012320001234567899',
      numeroCuenta: '0192837465',
      desarrolloId: des.id,
      activa: true,
    })

    const editada = await editarCuentaBancaria(contexto(db, admin), {
      id: cb.id,
      nombre: 'Cuenta Renombrada',
      banco: 'BBVA',
      clabe: '012320001234567899',
      activa: false,
    })
    expect(editada.nombre).toBe('Cuenta Renombrada')
    expect(editada.activa).toBe(false)
    expect(editada.numeroCuenta).toBe('0192837465')
    expect(editada.desarrolloId).toBe(des.id)
  })
})
