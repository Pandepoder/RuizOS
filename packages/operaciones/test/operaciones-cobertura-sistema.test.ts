import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { type ClienteQuentli, crearClienteQuentli } from '@ruiz/quentli'
import { iniciarMockQuentli, type ServidorMockQuentli } from '@ruiz/quentli/mock'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  anonimizarClientesPorRetencion,
  apartarLote,
  apartarLoteEnLinea,
  atenderSolicitudArco,
  cancelarCargoExtra,
  cancelarVenta,
  cargarEstadoCuentaEnDb,
  crearAlmacenamientoS3,
  crearCargoExtra,
  crearCifrador,
  crearCliente,
  crearCuentaBancaria,
  crearSolicitudArco,
  editarCuentaBancaria,
  exportarPaqueteArco,
  formalizarVenta,
  guardarBeneficiarios,
  listarCargosExtra,
  listarCuentasBancarias,
  listarSolicitudesArco,
  recifrarExpedientesDesactualizados,
  reprocesarEventosPasarela,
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

const { beneficiarios, clientes, cobros, documentos, eventosPasarela, pagos, sesiones, usuarios } = esquema
const { db } = usarBase()

let mock: ServidorMockQuentli
let quentli: ClienteQuentli

beforeAll(async () => {
  mock = await iniciarMockQuentli(0)
  quentli = crearClienteQuentli({ apiUrl: mock.url, apiKey: 'quentli-cobertura-key' })
})

afterAll(async () => {
  await mock.cerrar()
})

describe('cobertura integral de operaciones del sistema', () => {
  it('cuentas bancarias: alta, edición, filtro de activas, CLABE única y control de permisos C-10', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const finanzas = await crearStaffDePrueba(db, 'finanzas')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    const ctxAdmin = contexto(db, admin)

    const c1 = await crearCuentaBancaria(ctxAdmin, {
      nombre: 'BBVA Operativa',
      banco: 'BBVA',
      clabe: '012180001122334455',
      numeroCuenta: '1122334455',
      activa: true,
    })
    const c2 = await crearCuentaBancaria(ctxAdmin, {
      nombre: 'Santander Archivo',
      banco: 'Santander',
      clabe: '014180005544332211',
      activa: false,
    })

    // CLABE duplicada rechazada con ErrorDeNegocio
    await expect(
      crearCuentaBancaria(ctxAdmin, { nombre: 'Duplicada', banco: 'BBVA', clabe: '012180001122334455' }),
    ).rejects.toThrow('Ya existe una cuenta registrada con esa CLABE.')

    const activas = await listarCuentasBancarias(contexto(db, finanzas), true)
    expect(activas.map((c) => c.id)).toEqual([c1.id])

    const editada = await editarCuentaBancaria(ctxAdmin, {
      id: c2.id,
      nombre: 'Santander Reactivada',
      banco: 'Santander',
      clabe: '014180005544332211',
      activa: true,
    })
    expect(editada.activa).toBe(true)
    expect((await listarCuentasBancarias(ctxAdmin, true)).map((c) => c.id)).toContain(c2.id)

    await expect(
      editarCuentaBancaria(ctxAdmin, { id: 999999, nombre: 'Fantasma', banco: 'BBVA', clabe: '012180009999999999' }),
    ).rejects.toThrow(ErrorDeNegocio)
    await expect(listarCuentasBancarias(contexto(db, vendedor))).rejects.toThrow(ErrorDePermiso)
  })

  it('cargos extra: aplicación en estado de cuenta, validaciones y cancelación auditada', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const finanzas = await crearStaffDePrueba(db, 'finanzas')
    const ctxAdmin = contexto(db, admin)

    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'CARG' })
    const lote = await crearLoteDePrueba(db, admin, dev.id, { numero: '1', clave: 'C-1' })
    const otroLote = await crearLoteDePrueba(db, admin, dev.id, { numero: '2', clave: 'C-2' })
    const cli = await crearCliente(ctxAdmin, { nombre: 'Mónica', apellidoPaterno: 'Cargos' })

    const venta = await apartarLote(ctxAdmin, { loteId: lote.id, clienteId: cli.id })
    await formalizarVenta(ctxAdmin, { ventaId: venta.id, enganche: '15,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })

    await expect(
      crearCargoExtra(ctxAdmin, {
        loteId: lote.id,
        ventaId: venta.id,
        concepto: 'Fechas al revés',
        monto: '500.00',
        fechaInicio: '2026-12-10',
        fechaFin: '2026-12-01',
      }),
    ).rejects.toThrow(ErrorDeNegocio)

    await expect(
      crearCargoExtra(ctxAdmin, {
        loteId: otroLote.id,
        ventaId: venta.id,
        concepto: 'Lote distinto',
        monto: '500.00',
        fechaInicio: '2026-11-15',
      }),
    ).rejects.toThrow('no corresponde a ese lote')

    const cargo = await crearCargoExtra(ctxAdmin, {
      loteId: lote.id,
      ventaId: venta.id,
      concepto: 'Mantenimiento vialidad dic',
      monto: '1,250.00',
      fechaInicio: '2026-11-30',
      fechaFin: '2026-12-05',
    })
    expect((await listarCargosExtra(contexto(db, finanzas), { loteId: lote.id }))[0]?.id).toBe(cargo.id)

    const dic05 = new Date('2026-12-05T18:00:00Z')
    const ecConCargo = await cargarEstadoCuentaEnDb(db, venta.id, dic05)
    expect(ecConCargo.resumen.cargosPendientesCentavos).toBe(125_000)

    const cancelado = await cancelarCargoExtra(ctxAdmin, { cargoId: cargo.id, motivo: 'Bonificación autorizada por gerencia' })
    expect(cancelado.estado).toBe('cancelado')
    await expect(cancelarCargoExtra(ctxAdmin, { cargoId: cargo.id, motivo: 'Segundo intento' })).rejects.toThrow(ErrorDeNegocio)

    const ecSinCargo = await cargarEstadoCuentaEnDb(db, venta.id, dic05)
    expect(ecSinCargo.resumen.cargosPendientesCentavos).toBe(0)
  })

  it('reprocesarEventosPasarela: recupera eventos válidos sin procesar, ignora los vacíos y respeta intentos >= 5', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'REPR', montoApartado: '2,000.00' })
    const lote = await crearLoteDePrueba(db, admin, dev.id)
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Raúl', apellidoPaterno: 'Reproceso', email: 'raul@ruiz.test' })
    const uId = await crearUsuarioDePrueba(db, 'Raúl Reproceso')
    await db.update(clientes).set({ usuarioId: uId }).where(eq(clientes.id, cli.id))

    const { cobroId } = await apartarLoteEnLinea(
      contexto(db, { tipo: 'cliente', usuarioId: uId, clienteId: cli.id }),
      quentli,
      { loteId: lote.id },
      'http://localhost:3001',
    )
    const [cobro] = await db.select().from(cobros).where(eq(cobros.id, cobroId))
    mock.pagarObjeto(cobro!.pasarelaObjetoId!, { paymentType: 'CARD' })

    const [evValido, evSinObj, evTope] = await db
      .insert(eventosPasarela)
      .values([
        {
          eventoId: 'evt_repro_ok',
          tipo: 'PAYMENT_FINALIZED',
          payload: { data: { sessionId: cobro!.pasarelaObjetoId } },
          firmaValida: true,
          intentos: 0,
        },
        {
          eventoId: 'evt_repro_vacio',
          tipo: 'PING',
          payload: { data: {} },
          firmaValida: true,
          intentos: 0,
        },
        {
          eventoId: 'evt_repro_tope',
          tipo: 'PAYMENT_FINALIZED',
          payload: { data: { sessionId: cobro!.pasarelaObjetoId } },
          firmaValida: true,
          intentos: 5,
        },
      ])
      .returning()

    const r = await reprocesarEventosPasarela(contexto(db, { tipo: 'sistema', proceso: 'cron' }), quentli, 'secreto-test')
    expect(r.procesados).toBe(2)

    const listaEv = await db.select().from(eventosPasarela)
    expect(listaEv.find((x) => x.id === evValido!.id)?.resultado).toBe('registrado')
    expect(listaEv.find((x) => x.id === evSinObj!.id)?.resultado).toBe('ignorado_reproceso')
    expect(listaEv.find((x) => x.id === evTope!.id)?.procesadoAt).toBeNull()
    expect(await db.select().from(pagos)).toHaveLength(1)
  })

  it('recifrarExpedientesDesactualizados: migra identificaciones cifradas de v1 a v2 conservando valores originales', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const cli = await crearCliente(contexto(db, admin), {
      nombre: 'Silvia',
      apellidoPaterno: 'Rotación',
      curp: 'ROTS800101HJCLRN02',
      rfc: 'ROTS800101AB2',
      claveElector: 'RTSLVR80010114M100',
    })

    const [antes] = await db.select().from(clientes).where(eq(clientes.id, cli.id))
    expect(antes?.curpCifrado?.startsWith('v1.')).toBe(true)

    const llaveV2 = Buffer.alloc(32, 7).toString('base64')
    const cifradorRotado = crearCifrador({
      llaves: [
        ['v1', LLAVE_PRUEBA_V1],
        ['v2', llaveV2],
      ],
      llaveHmac: LLAVE_PRUEBA_HMAC,
    })

    // Solo admin o sistema cron/migracion pueden ejecutar rotación masiva
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    await expect(
      recifrarExpedientesDesactualizados({ db, cifrado: cifradorRotado, actor: vendedor, ahora: AHORA }),
    ).rejects.toThrow(ErrorDePermiso)

    const res = await recifrarExpedientesDesactualizados({
      db,
      cifrado: cifradorRotado,
      actor: { tipo: 'sistema', proceso: 'cron' },
      ahora: AHORA,
    })
    expect(res).toEqual({ revisados: 1, recifrados: 1 })

    const [despues] = await db.select().from(clientes).where(eq(clientes.id, cli.id))
    expect(despues?.curpCifrado?.startsWith('v2.')).toBe(true)
    expect(despues?.rfcCifrado?.startsWith('v2.')).toBe(true)
    expect(despues?.claveElectorCifrada?.startsWith('v2.')).toBe(true)
    expect(cifradorRotado.descifrar(despues!.curpCifrado!)).toBe('ROTS800101HJCLRN02')
    expect(cifradorRotado.descifrar(despues!.rfcCifrado!)).toBe('ROTS800101AB2')
    expect(cifradorRotado.descifrar(despues!.claveElectorCifrada!)).toBe('RTSLVR80010114M100')
  })

  it('ciclo ARCO completo y retención/anonimización (respeta ventas activas y ARCO pendientes)', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctxAdmin = contexto(db, admin)
    const cron = { tipo: 'sistema', proceso: 'cron' } as const

    // 1. Cliente A (solo, inactivo hace 14 meses) -> elegible para anonimización tras atender su ARCO
    const cliSolo = await crearCliente(ctxAdmin, {
      nombre: 'Patricia',
      apellidoPaterno: 'Solitaria',
      email: 'patricia.arco@ruiz.test',
      curp: 'SOPA850101MJCLRN03',
    })
    const uSolo = await crearUsuarioDePrueba(db, 'Patricia Solitaria')
    await db.update(clientes).set({ usuarioId: uSolo }).where(eq(clientes.id, cliSolo.id))
    await guardarBeneficiarios(ctxAdmin, {
      clienteId: cliSolo.id,
      beneficiarios: [{ nombre: 'Beneficiario Uno', parentesco: 'Hermano', porcentaje: '100' }],
    })
    await db.insert(documentos).values({
      entidad: 'cliente',
      entidadId: cliSolo.id,
      tipo: 'comprobante_domicilio',
      storageKey: 'clientes/test-retencion.pdf',
      nombreOriginal: 'comp.pdf',
      mime: 'application/pdf',
      tamanoBytes: 128,
      sha256: 'a'.repeat(64),
    })
    await db.insert(sesiones).values({
      id: 'sess_solo_1',
      token: 'tok_solo_1',
      userId: uSolo,
      expiresAt: new Date(AHORA.getTime() + 86_400_000),
    })

    const ctxCliSolo = contexto(db, { tipo: 'cliente', usuarioId: uSolo, clienteId: cliSolo.id })
    const solArco = await crearSolicitudArco(ctxCliSolo, {
      tipo: 'acceso',
      descripcion: 'Solicito copia completa de mi expediente y trazabilidad.',
    })
    expect((await listarSolicitudesArco(ctxCliSolo)).map((s) => s.id)).toEqual([solArco.id])

    const paquete = await exportarPaqueteArco(ctxCliSolo, undefined)
    expect((paquete.titular as { curp: string }).curp).toBe('SOPA850101MJCLRN03')
    expect(paquete.beneficiarios).toHaveLength(1)

    const atendida = await atenderSolicitudArco(ctxAdmin, {
      solicitudId: solArco.id,
      estado: 'atendida',
      respuesta: 'Paquete JSON entregado al titular mediante el portal.',
    })
    expect(atendida.estado).toBe('atendida')

    // 2. Cliente B con venta activa -> NO debe anonimizarse aunque haya pasado el plazo
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'RET1' })
    const lote = await crearLoteDePrueba(db, admin, dev.id)
    const cliActivo = await crearCliente(ctxAdmin, { nombre: 'Marco', apellidoPaterno: 'Vigente', email: 'marco@ruiz.test' })
    await apartarLote(ctxAdmin, { loteId: lote.id, clienteId: cliActivo.id })

    // 3. Cliente C con solicitud ARCO abierta ('pendiente') -> tampoco debe anonimizarse
    const cliArcoPend = await crearCliente(ctxAdmin, { nombre: 'Clara', apellidoPaterno: 'Pendiente', email: 'clara@ruiz.test' })
    await crearSolicitudArco(ctxAdmin, {
      clienteId: cliArcoPend.id,
      tipo: 'cancelacion',
      descripcion: 'Solicitud aún pendiente de resolución administrativa.',
    })

    // Sin plazo configurado no anonimiza nada
    expect(await anonimizarClientesPorRetencion(contexto(db, cron), undefined)).toEqual({
      configurado: false,
      anonimizados: 0,
    })

    // Con plazo de 12 meses, avanzando 14 meses en el futuro (420 días), solo anonimiza a cliSolo
    const en14Meses = new Date(AHORA.getTime() + 420 * 86_400_000)
    const ret = await anonimizarClientesPorRetencion(contexto(db, cron, en14Meses), 12)
    expect(ret).toEqual({ configurado: true, anonimizados: 1 })

    const [soloDespues] = await db.select().from(clientes).where(eq(clientes.id, cliSolo.id))
    expect(soloDespues?.estado).toBe('anonimizado')
    expect(soloDespues?.email).toBeNull()
    expect(soloDespues?.curpCifrado).toBeNull()
    expect(await db.select().from(beneficiarios).where(eq(beneficiarios.clienteId, cliSolo.id))).toHaveLength(0)
    expect(await db.select().from(sesiones).where(eq(sesiones.userId, uSolo))).toHaveLength(0)
    const [uDespues] = await db.select().from(usuarios).where(eq(usuarios.id, uSolo))
    expect(uDespues?.email).toBe(`anonimizado-${cliSolo.id}@retencion.invalid`)
    const [docDespues] = await db.select().from(documentos).where(eq(documentos.entidadId, cliSolo.id))
    expect(docDespues?.estado).toBe('cancelado')

    const [activoDespues] = await db.select().from(clientes).where(eq(clientes.id, cliActivo.id))
    const [pendDespues] = await db.select().from(clientes).where(eq(clientes.id, cliArcoPend.id))
    expect(activoDespues?.estado).toBe('activo')
    expect(pendDespues?.estado).toBe('activo')

    // Limpieza extra solo para validar que cancelarVenta sigue operando
    const [vMarco] = await db.select().from(esquema.ventas).where(eq(esquema.ventas.clienteId, cliActivo.id))
    await cancelarVenta(ctxAdmin, { ventaId: vMarco!.id, motivo: 'Fin de prueba de retención' })
  })

  it('almacenamiento S3 SigV4 genera URL presigned con firma SHA-256 válida y disposición saneada', async () => {
    const s3 = crearAlmacenamientoS3({
      endpoint: 'https://s3.ejemplo.local',
      region: 'auto',
      bucket: 'ruiz-privado',
      accessKeyId: 'AKIAEXAMPLE123',
      secretAccessKey: 'secreto-s3-pruebas-unitarias-1234567890',
    })

    const urlStr = await s3.urlFirmada({
      clave: 'contratos/archivo-123.pdf',
      nombreDescarga: '../mi "contrato"?.pdf',
      mime: 'application/pdf',
      ahora: new Date('2026-11-21T12:00:00Z'),
      vigenciaSegundos: 300,
    })

    const url = new URL(urlStr)
    expect(url.origin).toBe('https://s3.ejemplo.local')
    expect(url.pathname).toBe('/ruiz-privado/contratos/archivo-123.pdf')
    expect(url.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256')
    expect(url.searchParams.get('X-Amz-Credential')).toBe('AKIAEXAMPLE123/20261121/auto/s3/aws4_request')
    expect(url.searchParams.get('X-Amz-Date')).toBe('20261121T120000Z')
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300')
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/)
    expect(url.searchParams.get('response-content-disposition')).toContain('attachment; filename="mi _contrato__.pdf"')
  })
})
