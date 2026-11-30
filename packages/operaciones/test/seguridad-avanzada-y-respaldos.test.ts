import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { crearAuth, resolverActorStaff } from '@ruiz/auth/servidor'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { crearClienteQuentli, firmarWebhookQuentliConTimestamp, verificarFirmaWebhookQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  TRIGGERS_INMUTABLES_REQUERIDOS,
  aceptarInvitacionPortal,
  actualizarCobrosVencidos,
  actualizarSeguimientoProspecto,
  anonimizarClientesPorRetencion,
  apartarLote,
  apartarLoteEnLinea,
  auditarIntegridadSistema,
  calcularSha256Hex,
  cambiarPasswordStaff,
  cancelarVenta,
  confirmarCambioPasswordStaff,
  crearAlmacenamientoLocal,
  crearCliente,
  crearCorreoEnMemoria,
  crearInvitacionPortal,
  crearProspecto,
  darDeAltaStaff,
  descargarContratoPdf,
  editarCliente,
  enviarMensajeSoporte,
  formalizarVenta,
  generarContratoVenta,
  listarPagos,
  listarProspectos,
  normalizarIp,
  registrarPagoCaja,
  subirContratoFirmado,
  subirDocumento,
  validarTokenInvitacion,
  vencerApartados,
  verificarIntegridadBytes,
  vincularProspectoACliente,
} from '../src'
import { AHORA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'

const { auditLog, clientes, cobros, documentos, invitacionesPortal, perfilesStaff, prospectos, sesiones, ticketsSoporte, usuarios } = esquema
const { db } = usarBase()

const MINIMAL_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'ascii')

describe('Seguridad avanzada, anti-suplantación, integridad criptográfica y respaldos', () => {
  let mock: ServidorMockQuentli
  let quentli: ReturnType<typeof crearClienteQuentli>

  beforeAll(async () => {
    mock = await iniciarMockQuentli(0)
    quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'quentli-sec-test-key' })
  })

  afterAll(async () => {
    await mock.cerrar()
  })

  it('1. Anti-spoofing en normalizarIp ignora IPs inyectadas a la izquierda en X-Forwarded-For', () => {
    expect(normalizarIp('1.2.3.4, 189.203.10.25')).toBe('189.203.10.25')
    expect(normalizarIp('1.2.3.4, 189.203.10.25, 10.0.0.1')).toBe('189.203.10.25')
    expect(normalizarIp('192.168.1.15:8443')).toBe('192.168.1.15')
    expect(normalizarIp('1.2.3.4, 189.203.10.25', { proxiesConfiables: 1 })).toBe('189.203.10.25')
    expect(normalizarIp('1.2.3.4, 189.203.10.25', { proxiesConfiables: 2 })).toBe('1.2.3.4')
    expect(normalizarIp('no-es-ip, 2001:db8::9')).toBe('2001:db8::9')
    expect(normalizarIp('webhook, unknown')).toBeUndefined()
  })

  it('2. Reto de verificación en aceptarInvitacionPortal quema el token tras 3 fallos de los últimos 4 dígitos', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const cli = await crearCliente(contexto(db, admin), {
      nombre: 'Elena',
      apellidoPaterno: 'Titular',
      email: 'elena.titular@ruiz.test',
      telefono: '33 1234 5678',
    })
    const correo = crearCorreoEnMemoria()
    const inv = await crearInvitacionPortal(contexto(db, admin), correo, 'http://localhost:3001', { clienteId: cli.id })
    const token = new URL(inv.urlInvitacion).searchParams.get('token')!
    const authPortal = crearAuth({ db, app: 'portal', urlBase: 'http://localhost:3001', secreto: 'secreto-pruebas-portal-32-caracteres-ok' })

    const intentar = (tel4: string) =>
      aceptarInvitacionPortal(
        contexto(db, { tipo: 'sistema', proceso: 'migracion' }),
        authPortal,
        {
          token,
          password: 'PasswordSegura1234',
          telefonoUltimos4: tel4,
          aceptaAviso: true,
          aceptaFinalidadesSecundarias: false,
          avisoVersion: 'JU-FO-001 REV 1',
        },
        'JU-FO-001 REV 1',
      )

    await expect(intentar('0000')).rejects.toThrow(ErrorDeNegocio)
    await expect(intentar('1111')).rejects.toThrow(ErrorDeNegocio)
    await expect(intentar('2222')).rejects.toThrow('múltiples intentos fallidos')

    const [filaInv] = await db.select().from(invitacionesPortal).where(eq(invitacionesPortal.id, inv.invitacionId))
    expect(filaInv?.revocadaAt).not.toBeNull()

    // Aunque luego capture el código correcto, el token ya quedó permanentemente quemado.
    await expect(intentar('5678')).rejects.toThrow(ErrorDeNegocio)

    // Nueva invitación con los 4 dígitos correctos sí activa el portal.
    const inv2 = await crearInvitacionPortal(contexto(db, admin), correo, 'http://localhost:3001', { clienteId: cli.id })
    const token2 = new URL(inv2.urlInvitacion).searchParams.get('token')!
    const ok = await aceptarInvitacionPortal(
      contexto(db, { tipo: 'sistema', proceso: 'migracion' }),
      authPortal,
      {
        token: token2,
        password: 'PasswordSegura1234',
        telefonoUltimos4: '5678',
        aceptaAviso: true,
        aceptaFinalidadesSecundarias: false,
        avisoVersion: 'JU-FO-001 REV 1',
      },
      'JU-FO-001 REV 1',
    )
    expect(ok.clienteId).toBe(cli.id)
  })

  it('3. Cambio de email en editarCliente revoca sesiones e invitaciones y anonimizarClientesPorRetencion limpia invitaciones_portal', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const cli = await crearCliente(contexto(db, admin), {
      nombre: 'Marco',
      apellidoPaterno: 'Cambio',
      email: 'marco.viejo@ruiz.test',
    })
    const correo = crearCorreoEnMemoria()
    const invPend = await crearInvitacionPortal(contexto(db, admin), correo, 'http://localhost:3001', { clienteId: cli.id })

    // Ligar usuario y sesión activa simulada en portal
    const uId = await crearUsuarioDePrueba(db, 'Marco Cambio')
    await db.update(usuarios).set({ email: 'marco.viejo@ruiz.test' }).where(eq(usuarios.id, uId))
    await db.update(clientes).set({ usuarioId: uId }).where(eq(clientes.id, cli.id))
    await db.insert(sesiones).values({
      id: 'ses_sec_1',
      userId: uId,
      token: 'tok_sec_1',
      expiresAt: new Date(AHORA.getTime() + 86_400_000),
    })

    await editarCliente(contexto(db, admin), {
      id: cli.id,
      nombre: 'Marco',
      apellidoPaterno: 'Cambio',
      email: 'marco.nuevo@ruiz.test',
    })

    const [invDespues] = await db.select().from(invitacionesPortal).where(eq(invitacionesPortal.id, invPend.invitacionId))
    expect(invDespues?.revocadaAt).not.toBeNull()
    expect(await db.select().from(sesiones).where(eq(sesiones.userId, uId))).toHaveLength(0)

    // F-10 (29 nov 2026): antes se esperaba que el correo de acceso pasara a 'marco.nuevo@ruiz.test'.
    // Ese era el defecto: permitía tomar la cuenta con "recuperar contraseña". Ahora la cuenta se
    // suspende con un correo inválido y se desliga del expediente (ver seguridad-cuenta-portal.test.ts).
    const [usrDespues] = await db.select().from(usuarios).where(eq(usuarios.id, uId))
    expect(usrDespues?.email).toMatch(/@suspendido\.invalid$/)
    const [cliDespues] = await db.select().from(clientes).where(eq(clientes.id, cli.id))
    expect(cliDespues?.usuarioId).toBeNull()

    const logs = await db.select().from(auditLog).where(and(eq(auditLog.accion, 'cambio_email_revocacion_sesion'), eq(auditLog.tabla, 'clientes')))
    expect(logs.length).toBeGreaterThanOrEqual(1)

    // Anonimización ARCO por retención limpia también invitaciones_portal
    await db.update(clientes).set({ updatedAt: new Date('2020-01-01T00:00:00Z') }).where(eq(clientes.id, cli.id))
    const ret = await anonimizarClientesPorRetencion(contexto(db, { tipo: 'sistema', proceso: 'cron' }, AHORA), 24)
    expect(ret.anonimizados).toBe(1)
    const [invAnon] = await db.select().from(invitacionesPortal).where(eq(invitacionesPortal.id, invPend.invitacionId))
    expect(invAnon?.email).toBe(`anonimizado-${cli.id}@retencion.invalid`)
  })

  it('4. Detecta manipulación en disco (SHA-256) al servir documentos o contratos firmados y en auditarIntegridadSistema', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-sec-storage-'))
    try {
      const almacenamiento = crearAlmacenamientoLocal(tmpDir, 'secreto-storage-prueba-integridad')
      const admin = await crearStaffDePrueba(db, 'admin')
      const ctxAdmin = contexto(db, admin)
      const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'SEC1', montoApartado: '2,000.00', engancheMinimo: '2,000.00' })
      const lote = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'S', numero: '1' })
      const cli = await crearCliente(ctxAdmin, { nombre: 'Lucía', apellidoPaterno: 'Contratos', email: 'lucia.sec@ruiz.test' })

      // Subir documento + formalizar + generar contrato + subir contrato firmado
      const doc = await subirDocumento(ctxAdmin, almacenamiento, { entidad: 'cliente', entidadId: cli.id, tipo: 'identificacion', nombreOriginal: 'ine.pdf' }, MINIMAL_PDF)
      const venta = await apartarLote(ctxAdmin, { loteId: lote.id, clienteId: cli.id })
      await registrarPagoCaja(ctxAdmin, { ventaId: venta.id, monto: '2,000.00', formaPago: 'efectivo' })
      await formalizarVenta(ctxAdmin, { ventaId: venta.id, enganche: '2,000.00', plazoMeses: 6, fechaPrimeraCuota: '2026-12-01' })
      const gen = await generarContratoVenta(ctxAdmin, almacenamiento, { ventaId: venta.id })
      await subirContratoFirmado(ctxAdmin, almacenamiento, { contratoId: gen.contrato.id, nombreOriginal: 'firmado.pdf' }, MINIMAL_PDF)

      expect(verificarIntegridadBytes(MINIMAL_PDF, calcularSha256Hex(MINIMAL_PDF))).toBe(true)

      // Sistema sano antes de cualquier manipulación
      const reporteSano = await auditarIntegridadSistema(ctxAdmin, almacenamiento)
      expect(reporteSano.ok).toBe(true)
      expect(reporteSano.triggersActivos).toEqual([...TRIGGERS_INMUTABLES_REQUERIDOS])
      expect(reporteSano.triggersFaltantes).toEqual([])
      expect(reporteSano.documentosVerificados).toBe(2)
      expect(reporteSano.documentosCorruptos).toEqual([])
      expect(reporteSano.contratosVerificados).toBe(1)
      expect(reporteSano.contratosFaltantes).toEqual([])

      // Alterar 1 byte del documento y 1 byte del contrato firmado directamente en disco
      const [docFirmado] = await db.select().from(documentos).where(eq(documentos.entidad, 'contrato'))
      const rutaDoc = path.join(tmpDir, ...doc.storageKey.split('/'))
      const rutaContratoFirmado = path.join(tmpDir, ...docFirmado!.storageKey.split('/'))
      const bytesOrig = await readFile(rutaContratoFirmado)
      const bytesAlterados = Buffer.from(bytesOrig)
      bytesAlterados[bytesAlterados.length - 2] = 0x58
      await writeFile(rutaDoc, Buffer.from('%PDF-1.4\nALTERADO\n', 'ascii'))
      await writeFile(rutaContratoFirmado, bytesAlterados)

      await expect(descargarContratoPdf(ctxAdmin, almacenamiento, gen.contrato.id)).rejects.toThrow('huella criptográfica')

      const reporteCorrupto = await auditarIntegridadSistema(ctxAdmin, almacenamiento)
      expect(reporteCorrupto.ok).toBe(false)
      expect(reporteCorrupto.documentosCorruptos.length).toBeGreaterThanOrEqual(2)
    } finally {
      await rm(tmpDir, { recursive: true, force: true })
    }
  })

  it('5. Anti-acaparamiento bloquea re-apartado tras vencer sin pagar y actualizarCobrosVencidos reconcilia apartado pagado', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'ACP', montoApartado: '2,000.00', horasApartado: 24 })
    const lote = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'A', numero: '9' })
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Simón', apellidoPaterno: 'Acapara', email: 'simon@ruiz.test' })
    const uId = await crearUsuarioDePrueba(db, 'Simón Acapara')
    await db.update(clientes).set({ usuarioId: uId }).where(eq(clientes.id, cli.id))
    const actorCliente = { tipo: 'cliente', usuarioId: uId, clienteId: cli.id } as const

    // Aparta lote; tras 25h cron solo alerta y personal cancela el apartado vencido
    const { ventaId } = await apartarLoteEnLinea(contexto(db, actorCliente, AHORA), quentli, { loteId: lote.id }, 'http://localhost:3001')
    const despues25h = new Date(AHORA.getTime() + 25 * 3_600_000)
    const venc = await vencerApartados(contexto(db, { tipo: 'sistema', proceso: 'cron' }, despues25h))
    expect(venc).toEqual({ vencidos: 0, alertados: 1, ventasPendientesIds: [ventaId] })
    await cancelarVenta(contexto(db, admin, despues25h), { ventaId, motivo: 'Apartado vencido sin pago cancelado por personal' })

    // Intento inmediato de volver a apartar el mismo lote dentro de las 72h -> bloqueado por enfriamiento_apartado
    await expect(
      apartarLoteEnLinea(contexto(db, actorCliente, despues25h), quentli, { loteId: lote.id }, 'http://localhost:3001'),
    ).rejects.toThrow('72 horas')

    // Vendedor no puede listar pagos según matriz, admin sí
    await expect(listarPagos(contexto(db, vendedor))).rejects.toThrow()

    // Después de 73 horas puede volver a apartar y si paga en Quentli antes de correr el cron, actualizarCobrosVencidos lo registra
    const despues100h = new Date(despues25h.getTime() + 73 * 3_600_000)
    const { cobroId } = await apartarLoteEnLinea(contexto(db, actorCliente, despues100h), quentli, { loteId: lote.id }, 'http://localhost:3001')
    const [cobro] = await db.select().from(cobros).where(eq(cobros.id, cobroId))
    mock.pagarObjeto(cobro!.pasarelaObjetoId!, { paymentType: 'CARD' })

    const rec = await actualizarCobrosVencidos(contexto(db, { tipo: 'sistema', proceso: 'cron' }, despues100h), quentli)
    expect(rec.registrados).toBe(1)
  })

  it('6. Bloque 1: staff requiere cambio de passwordInicial, webhook exige timestamp canónico y validarTokenInvitacion entrega máscara', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const authAdmin = crearAuth({ db, app: 'admin', urlBase: 'http://localhost:3000', secreto: 'secreto-pruebas-admin-32-caracteres-ok' })
    const { perfil, passwordInicial } = await darDeAltaStaff(contexto(db, admin), authAdmin, {
      nombre: 'Vendedor Nuevo',
      email: 'nuevo.staff@ruiz.test',
      rol: 'vendedor',
    })
    expect(perfil.requiereCambioPassword).toBe(true)

    // Simular login + 2FA activo -> resolverActorStaff exige cambio de contraseña inicial
    const { headers } = await authAdmin.api.signInEmail({
      body: { email: 'nuevo.staff@ruiz.test', password: passwordInicial },
      returnHeaders: true,
    })
    const cookieHeaders = new Headers({ cookie: headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') })
    await db.update(usuarios).set({ twoFactorEnabled: true }).where(eq(usuarios.id, perfil.usuarioId))

    const actorPendiente = await resolverActorStaff(authAdmin, db, cookieHeaders)
    expect(actorPendiente).toMatchObject({ estado: 'ok', requiereCambioPassword: true })

    // Confirmar sin cambiar contraseña real es rechazado
    await expect(
      confirmarCambioPasswordStaff(contexto(db, { tipo: 'staff', usuarioId: perfil.usuarioId, rol: 'vendedor', activo: true })),
    ).rejects.toThrow('Debes actualizar tu contraseña')

    // Cambiar contraseña en servidor con clave actual sí limpia la bandera
    await cambiarPasswordStaff(
      contexto(db, { tipo: 'staff', usuarioId: perfil.usuarioId, rol: 'vendedor', activo: true }),
      authAdmin,
      cookieHeaders,
      { passwordActual: passwordInicial, passwordNueva: 'NuevaClaveSegura2026!', revocarOtrasSesiones: false },
    )
    const [perfilLimpio] = await db.select().from(perfilesStaff).where(eq(perfilesStaff.usuarioId, perfil.usuarioId))
    expect(perfilLimpio?.requiereCambioPassword).toBe(false)
    const actorListo = await resolverActorStaff(authAdmin, db, cookieHeaders)
    expect(actorListo).toMatchObject({ estado: 'ok' })
    if (actorListo.estado === 'ok') expect(actorListo.requiereCambioPassword).toBeUndefined()

    // Webhook con timestamp obligatorio y firma canónica `${timestamp}.${cuerpo}`
    const cuerpo = JSON.stringify({ id: 'evt_ts_1', eventType: 'PAYMENT_FINALIZED' })
    const ts = String(Math.floor(AHORA.getTime() / 1000))
    const secreto = 'secreto-webhook-test-32-caracteres'
    const firmaCanonica = firmarWebhookQuentliConTimestamp(cuerpo, ts, secreto)
    expect(
      verificarFirmaWebhookQuentli({ cuerpoCrudo: cuerpo, firmaHeader: firmaCanonica, secreto, ahora: AHORA, exigirTimestamp: true }),
    ).toEqual({ valida: false, motivo: 'timestamp_invalido' })
    expect(
      verificarFirmaWebhookQuentli({ cuerpoCrudo: cuerpo, firmaHeader: firmaCanonica, timestampHeader: ts, secreto, ahora: AHORA, exigirTimestamp: true }),
    ).toEqual({ valida: true })

    // validarTokenInvitacion expone máscara y aceptarInvitacionPortal con exigirTelefonoSiExiste bloquea si se omite
    const cli = await crearCliente(contexto(db, admin), {
      nombre: 'Patricia',
      apellidoPaterno: 'Segura',
      email: 'patricia@ruiz.test',
      telefono: '33 9876 4321',
    })
    const inv = await crearInvitacionPortal(contexto(db, admin), crearCorreoEnMemoria(), 'http://localhost:3001', { clienteId: cli.id })
    const token = new URL(inv.urlInvitacion).searchParams.get('token')!
    const validacion = await validarTokenInvitacion(db, token, AHORA)
    expect(validacion).toMatchObject({ valida: true, telefonoMascara: '••• ••••' })

    const authPortal = crearAuth({ db, app: 'portal', urlBase: 'http://localhost:3001', secreto: 'secreto-pruebas-portal-32-caracteres-ok' })
    await expect(
      aceptarInvitacionPortal(
        contexto(db, { tipo: 'sistema', proceso: 'migracion' }),
        authPortal,
        { token, password: 'PasswordSegura1234', aceptaAviso: true, aceptaFinalidadesSecundarias: false, avisoVersion: 'JU-FO-001 REV 1' },
        'JU-FO-001 REV 1',
        { exigirTelefonoSiExiste: true },
      ),
    ).rejects.toThrow('últimos 4 dígitos')
  })

  it('7. Bloque 2 (CRM Prospectos): enviarMensajeSoporte genera prospecto espejo, permite seguimiento y convierte a cliente', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'CRM1' })
    const lote = await crearLoteDePrueba(db, admin, dev.id, { manzana: 'C', numero: '7' })

    const { ticketId } = await enviarMensajeSoporte({
      db,
      correo: crearCorreoEnMemoria(),
      para: 'ventas@ruiz.test',
      ip: '189.203.10.25',
      ahora: AHORA,
      entrada: {
        nombre: 'Valeria Prospecto',
        email: 'valeria.p@ruiz.test',
        asunto: `Interés en Lote ${lote.clave}`,
        mensaje: 'Teléfono: 33 4455 6677\nMe interesa conocer enganche y mensualidades.',
        loteId: lote.id,
        aceptaAviso: true,
      },
    })

    const listaAuto = await listarProspectos(contexto(db, admin))
    expect(listaAuto).toHaveLength(1)
    expect(listaAuto[0]).toMatchObject({
      nombre: 'Valeria Prospecto',
      telefono: '33 4455 6677',
      origen: 'mapa_lote',
      etapa: 'nuevo',
      ticketOrigenId: ticketId,
      loteInteresId: lote.id,
    })

    // Alta manual + rechazo al descartar sin motivo + seguimiento con sincronización de ticket
    const manual = await crearProspecto(contexto(db, admin), {
      nombre: 'Rodrigo Manual',
      email: 'rodrigo.m@ruiz.test',
      telefono: '33 1122 3344',
      origen: 'manual',
    })
    await expect(
      actualizarSeguimientoProspecto(contexto(db, admin), { prospectoId: manual.id, etapa: 'descartado' }),
    ).rejects.toThrow('motivo')
    await actualizarSeguimientoProspecto(contexto(db, admin), {
      prospectoId: manual.id,
      etapa: 'descartado',
      motivoDescarte: 'Buscaba otra zona',
    })

    await actualizarSeguimientoProspecto(contexto(db, admin), {
      prospectoId: listaAuto[0]!.id,
      etapa: 'cotizado',
      notas: 'Enviada corrida financiera a 36 meses.',
    })
    const [tkAct] = await db.select().from(ticketsSoporte).where(eq(ticketsSoporte.id, ticketId))
    expect(tkAct?.estado).toBe('en_revision')

    // Conversión a cliente marca prospecto como 'ganado' y liga el ticket
    const nuevoCli = await crearCliente(contexto(db, admin), {
      nombre: 'Valeria',
      apellidoPaterno: 'Prospecto',
      email: 'valeria.p@ruiz.test',
      telefono: '33 4455 6677',
    })
    await vincularProspectoACliente(contexto(db, admin), { prospectoId: listaAuto[0]!.id, clienteId: nuevoCli.id })
    const [pGanado] = await db.select().from(prospectos).where(eq(prospectos.id, listaAuto[0]!.id))
    expect(pGanado).toMatchObject({ etapa: 'ganado', clienteConvertidoId: nuevoCli.id })
    const [tkLigado] = await db.select().from(ticketsSoporte).where(eq(ticketsSoporte.id, ticketId))
    expect(tkLigado?.clienteId).toBe(nuevoCli.id)
  })
})
