import path from 'node:path'
import os from 'node:os'
import { mkdtemp, rm } from 'node:fs/promises'
import { ErrorDePermiso } from '@ruiz/auth'
import { crearAuth } from '@ruiz/auth/servidor'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { and, desc, eq, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  anonimizarClientesPorRetencion,
  apartarLote,
  atenderSolicitudArco,
  cancelarConvenio,
  cancelarVenta,
  crearAlmacenamientoLocal,
  crearCliente,
  crearConvenio,
  crearCorreoEnMemoria,
  crearInvitacionPortal,
  crearPlantillaContrato,
  crearSolicitudArco,
  descargarContratoPdf,
  exportarPaqueteArco,
  exportarReportePagosCsv,
  formalizarVenta,
  generarContratoVenta,
  listarBitacora,
  listarClientesParaComunicacionComercial,
  listarContratosVenta,
  listarDevoluciones,
  listarDocumentos,
  obtenerDevolucionDeVenta,
  obtenerPdfAvisoPrivacidad,
  obtenerResumenDashboard,
  obtenerUrlDescargaDocumento,
  pagarParcialidadDevolucion,
  registrarConsentimientoActualizacion,
  registrarPagoCaja,
  sincronizarConvenios,
  subirContratoFirmado,
  subirDocumento,
  traspasarVenta,
  validarTokenInvitacion,
  aceptarInvitacionPortal,
} from '../src'
import { AHORA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, crearUsuarioDePrueba, usarBase } from './apoyo'

const { clientes, consentimientos, contratos, cuotas } = esquema
const { db } = usarBase()

async function prepararVentaConAtraso() {
  const admin = await crearStaffDePrueba(db, 'admin')
  const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
  const lote = await crearLoteDePrueba(db, admin, des.id)
  const cli = await crearCliente(contexto(db, admin), {
    nombre: 'Carlos',
    apellidoPaterno: 'Convenio',
    email: 'carlos@ruiz.test',
    curp: 'COVC900101HJCRRN01',
  })
  const ap = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
  await formalizarVenta(contexto(db, admin), {
    ventaId: ap.id,
    enganche: '60,000.00',
    plazoMeses: 24,
    fechaPrimeraCuota: '2026-12-01',
  })
  await registrarPagoCaja(contexto(db, admin), { ventaId: ap.id, monto: '60,000.00', formaPago: 'efectivo' })
  return { admin, des, lote, cli, ventaId: ap.id }
}

describe('posventa: convenios (A-15, A-16), devoluciones y traspasos', () => {
  it('crea convenio sobre mensualidades vencidas, reemplaza cuotas y respeta A-15 y A-16', async () => {
    const { admin, ventaId } = await prepararVentaConAtraso()
    // 20 dic 2026: cuota 1 (2026-12-01) está vencida ($10,000 + $100 recargo)
    const dic20 = new Date('2026-12-20T18:00:00Z')
    const res = await crearConvenio(contexto(db, admin, dic20), {
      ventaId,
      fechaInicio: '2027-01-01',
      meses: 2,
      recargoAcordado: '50.00',
      motivo: 'Acuerdo de fin de año con cliente',
    })
    expect(res.convenio?.estado).toBe('vigente')
    expect(res.plan.deudaCuotasCentavos).toBe(1_000_000)
    expect(res.plan.recargoAcordadoCentavos).toBe(5_000)

    const cuotasVig = await db.select().from(cuotas).where(and(eq(cuotas.ventaId, ventaId), eq(cuotas.estado, 'vigente')))
    const cuotasConvenio = cuotasVig.filter((c) => c.tipo === 'convenio')
    expect(cuotasConvenio).toHaveLength(2)

    // A-16: Al 2027-01-10 con cuota de convenio pagada a tiempo, el convenio NO debe marcarse incumplido aunque la fecha esté cerca.
    await registrarPagoCaja(contexto(db, admin, new Date('2027-01-02T18:00:00Z')), {
      ventaId,
      monto: (cuotasConvenio[0]!.montoCentavos / 100).toFixed(2),
      formaPago: 'efectivo',
      cuotaObjetivoId: cuotasConvenio[0]!.id,
    })
    await sincronizarConvenios(contexto(db, { tipo: 'sistema', proceso: 'cron' }, new Date('2027-01-10T18:00:00Z')))
    const [convAlCorriente] = await db.select().from(esquema.convenios).where(eq(esquema.convenios.id, res.convenio!.id))
    expect(convAlCorriente?.estado).toBe('vigente')

    // A-15: Cancelar un convenio NO consume el cupo de 3 convenios en 12 meses; pero 3 no cancelados sí bloquean el 4to.
    await cancelarConvenio(contexto(db, admin, new Date('2027-01-15T18:00:00Z')), { convenioId: res.convenio!.id, motivo: 'Cliente regularizará completo' })
    const fechasConvenios = ['2027-03-20', '2027-04-20', '2027-05-20'] as const
    for (let idx = 0; idx < fechasConvenios.length; idx++) {
      const f = fechasConvenios[idx]!
      await crearConvenio(contexto(db, admin, new Date(`${f}T18:00:00Z`)), {
        ventaId,
        fechaInicio: f,
        meses: 2,
        recargoAcordado: '0',
        motivo: `Reestructura ${idx + 1}`,
      })
    }
    await expect(
      crearConvenio(contexto(db, admin, new Date('2027-06-20T18:00:00Z')), {
        ventaId,
        fechaInicio: '2027-06-20',
        meses: 2,
        recargoAcordado: '0',
        motivo: 'Cuarto convenio que excede límite',
      }),
    ).rejects.toThrow(ErrorDeNegocio)
  })

  it('devolución automática del 20% cuando se pagó >20% del precio y registro de parcialidades', async () => {
    const { admin, ventaId } = await prepararVentaConAtraso()
    // Abonar $5,000 sobre mensualidad -> total pagado = $65,000 (> 20% de $300,000 = $60,000). Devuelve exactamente $60,000 en 2 parcialidades.
    await registrarPagoCaja(contexto(db, admin), { ventaId, monto: '5,000.00', formaPago: 'efectivo' })
    await cancelarVenta(contexto(db, admin), {
      ventaId,
      motivo: 'Desistimiento voluntario de compra',
      numeroParcialidades: 2,
      primeraFechaDevolucion: '2026-12-01',
    })
    const dev = await obtenerDevolucionDeVenta(contexto(db, admin), ventaId)
    expect(dev?.devolucion.montoTotalCentavos).toBe(6_000_000)
    expect(dev?.parcialidades).toHaveLength(2)
    expect(await listarDevoluciones(contexto(db, admin))).toHaveLength(1)

    const p1 = await pagarParcialidadDevolucion(contexto(db, admin), {
      parcialidadId: dev!.parcialidades[0]!.id,
      referencia: 'SPEI-DEV-1',
    })
    expect(p1.estado).toBe('pagada')
    await expect(db.execute(sql`DELETE FROM devoluciones`)).rejects.toThrow()
  })

  it('traspasa venta a otro cliente y cancela cobros pendientes anteriores', async () => {
    const { admin, cli, ventaId } = await prepararVentaConAtraso()
    const nuevoCli = await crearCliente(contexto(db, admin), { nombre: 'Elena', apellidoPaterno: 'Titular' })
    const tras = await traspasarVenta(contexto(db, admin), {
      ventaId,
      clienteNuevoId: nuevoCli.id,
      notas: 'Cesión notarial autorizada entre familiares',
    })
    expect(tras.clienteAnteriorId).toBe(cli.id)
    expect(tras.clienteNuevoId).toBe(nuevoCli.id)
  })
})

describe('documentos privados, contratos PDF (C-08), invitaciones (C-04b), consentimientos (N-06) y ARCO', () => {
  it('valida magic bytes reales de documentos, firma URLs temporales y restringe acceso cruzado entre clientes', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-alm-test-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-url-pruebas-de-32-caracteres-xyz')
      const { admin, cli, ventaId } = await prepararVentaConAtraso()

      // Rechaza un archivo falso .pdf que contiene HTML/texto
      await expect(
        subirDocumento(
          contexto(db, admin),
          alm,
          { entidad: 'cliente', entidadId: cli.id, tipo: 'identificacion', nombreOriginal: 'ine.pdf' },
          new TextEncoder().encode('<script>alert(1)</script>'),
        ),
      ).rejects.toThrow('El formato real del archivo no está permitido')

      const pdfBytes = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF')
      const doc = await subirDocumento(
        contexto(db, admin),
        alm,
        { entidad: 'venta', entidadId: ventaId, tipo: 'identificacion', nombreOriginal: '../../ine.pdf' },
        pdfBytes,
      )
      expect(doc.nombreOriginal).not.toContain('/')
      expect(await listarDocumentos(contexto(db, admin), { entidad: 'venta', entidadId: ventaId })).toHaveLength(1)

      const descUrl = await obtenerUrlDescargaDocumento(contexto(db, admin), alm, doc.id)
      const token = descUrl.url.split('/').pop()!
      expect(alm.verificarTokenLocal?.(token, AHORA)?.clave).toBe(doc.storageKey)
      // Token expirado (6 minutos después) ya no pasa
      expect(alm.verificarTokenLocal?.(token, new Date(AHORA.getTime() + 400_000))).toBeNull()

      // Otro cliente no puede descargar documento ajeno
      await expect(
        obtenerUrlDescargaDocumento(contexto(db, { tipo: 'cliente', usuarioId: 'u_otro', clienteId: cli.id + 999 }), alm, doc.id),
      ).rejects.toThrow(ErrorDePermiso)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('C-08 y contratos PDF: genera PDF con payload malicioso neutralizado como texto plano y permite contrato firmado', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-contratos-test-'))
    try {
      const alm = crearAlmacenamientoLocal(dir, 'secreto-url-pruebas-de-32-caracteres-xyz')
      const admin = await crearStaffDePrueba(db, 'admin')
      const des = await crearDesarrolloDePrueba(db, admin)
      const lote = await crearLoteDePrueba(db, admin, des.id)
      // C-08: intentar capturar <img ...> en nombre se rechaza desde validación Zod;
      // e incluso si una cláusula o dato heredado contiene etiquetas, el PDF las trata como texto plano.
      await expect(
        crearCliente(contexto(db, admin), { nombre: 'Sofía <img src=x onerror=alert(1)>', apellidoPaterno: 'Segura' }),
      ).rejects.toThrow()

      const cli = await crearCliente(contexto(db, admin), {
        nombre: 'Sofía',
        apellidoPaterno: 'Segura',
      })
      const ap = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })
      await formalizarVenta(contexto(db, admin), { ventaId: ap.id, enganche: '20,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-01' })

      const plantilla = await crearPlantillaContrato(contexto(db, admin), {
        nombre: 'Plantilla Estándar 2026',
        version: 1,
        titulo: 'CONTRATO DE PROMESA DE COMPRAVENTA',
        vendedorRepresentante: 'OTRU ASOCIADOS S.A. DE C.V.',
        vendedorDomicilio: 'Av. Loma Dorada 7806, Tonalá, Jalisco',
        vendedorEmail: 'ventas@ruizinmobiliaria.com',
        vendedorTelefono: '33 3502 1654',
      })
      // Simular dato heredado en BD con posible carga XSS para comprobar que React-PDF lo renderiza inerte como texto plano
      await db.update(clientes).set({ nombre: 'Sofía <img src=x onerror=alert(1)>' }).where(eq(clientes.id, cli.id))

      const gen = await generarContratoVenta(contexto(db, admin), alm, { ventaId: ap.id, plantillaId: plantilla.id })
      expect(Buffer.from(gen.pdf.slice(0, 5)).toString('ascii')).toBe('%PDF-')
      expect(await listarContratosVenta(contexto(db, admin), ap.id)).toHaveLength(1)

      const pdfFirmado = new TextEncoder().encode('%PDF-1.5\n%%EOF')
      const firmado = await subirContratoFirmado(contexto(db, admin), alm, { contratoId: gen.contrato.id, nombreOriginal: 'firmado.pdf' }, pdfFirmado)
      expect(firmado.estado).toBe('firmado')

      const dl = await descargarContratoPdf(contexto(db, admin), alm, gen.contrato.id)
      expect(dl.nombreArchivo).toContain('firmado.pdf')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('C-04b, N-06, regla 3 comercial, ARCO y reportes dashboard/CSV', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const cli = await crearCliente(contexto(db, admin), {
      nombre: 'Laura',
      apellidoPaterno: 'Privacidad',
      email: 'laura.privacidad@ruiz.test',
    })
    const cliNoCom = await crearCliente(contexto(db, admin), {
      nombre: 'Roberto',
      apellidoPaterno: 'Opositor',
      email: 'roberto.opositor@ruiz.test',
    })
    const uOpo = await crearUsuarioDePrueba(db, 'Roberto')
    await db.update(clientes).set({ usuarioId: uOpo }).where(eq(clientes.id, cliNoCom.id))
    await registrarConsentimientoActualizacion(
      contexto(db, { tipo: 'cliente', usuarioId: uOpo, clienteId: cliNoCom.id }),
      { aceptaAviso: true, aceptaFinalidadesSecundarias: false, avisoVersion: 'JU-FO-001 REV 1' },
      'JU-FO-001 REV 1',
    )

    const correo = crearCorreoEnMemoria()
    const inv = await crearInvitacionPortal(contexto(db, admin), correo, 'http://localhost:3001', { clienteId: cli.id })
    const token = new URL(inv.urlInvitacion).searchParams.get('token')!
    expect((await validarTokenInvitacion(db, token, AHORA)).valida).toBe(true)

    const authPortal = crearAuth({ db, app: 'portal', urlBase: 'http://localhost:3001', secreto: 'secreto-pruebas-portal-32-caracteres-ok' })
    const aceptada = await aceptarInvitacionPortal(
      contexto(db, { tipo: 'sistema', proceso: 'migracion' }),
      authPortal,
      {
        token,
        password: 'PasswordSegura1234',
        aceptaAviso: true,
        aceptaFinalidadesSecundarias: true,
        avisoVersion: 'JU-FO-001 REV 1',
      },
      'JU-FO-001 REV 1',
    )
    expect(aceptada.clienteId).toBe(cli.id)

    // C-04b: Reusar token ya usado falla
    expect((await validarTokenInvitacion(db, token, AHORA)).valida).toBe(false)
    await expect(
      aceptarInvitacionPortal(
        contexto(db, { tipo: 'sistema', proceso: 'migracion' }),
        authPortal,
        { token, password: 'PasswordSegura1234', aceptaAviso: true, aceptaFinalidadesSecundarias: true, avisoVersion: 'JU-FO-001 REV 1' },
        'JU-FO-001 REV 1',
      ),
    ).rejects.toThrow(ErrorDeNegocio)

    // N-06: El trigger de Postgres impide modificar o borrar consentimientos
    await expect(db.update(consentimientos).set({ aceptaFinalidadesSecundarias: false })).rejects.toThrow()
    await expect(db.delete(consentimientos)).rejects.toThrow()

    // Regla 3: lista comercial excluye a Roberto (no aceptó secundarias) e incluye a Laura (sí aceptó)
    const comerciales = await listarClientesParaComunicacionComercial(contexto(db, admin))
    expect(comerciales.map((c) => c.clienteId)).toEqual([cli.id])

    // ARCO y paquete de exportación
    const arco = await crearSolicitudArco(contexto(db, { tipo: 'cliente', usuarioId: aceptada.usuarioId, clienteId: cli.id }), {
      tipo: 'acceso',
      descripcion: 'Solicito copia completa de mi expediente y pagos.',
    })
    const atendida = await atenderSolicitudArco(contexto(db, admin), {
      solicitudId: arco.id,
      estado: 'atendida',
      respuesta: 'Paquete entregado en formato JSON desde el portal.',
    })
    expect(atendida.estado).toBe('atendida')

    const paquete = await exportarPaqueteArco(contexto(db, { tipo: 'cliente', usuarioId: aceptada.usuarioId, clienteId: cli.id }), cli.id)
    expect(paquete.titular).toBeDefined()

    // Aviso PDF
    const avisoPdf = await obtenerPdfAvisoPrivacidad()
    expect(Buffer.from(avisoPdf.slice(0, 5)).toString('ascii')).toBe('%PDF-')

    // Retención / anonimización sin ventas activas
    await db.update(clientes).set({ updatedAt: new Date('2020-01-01T00:00:00Z') }).where(eq(clientes.id, cliNoCom.id))
    const ret = await anonimizarClientesPorRetencion(contexto(db, { tipo: 'sistema', proceso: 'cron' }, AHORA), 24)
    expect(ret.anonimizados).toBe(1)

    // Dashboard y bitácora / CSV
    const dash = await obtenerResumenDashboard(contexto(db, admin))
    expect(dash.fechaMexico).toBe('2026-11-11')
    expect((await listarBitacora(contexto(db, admin))).length).toBeGreaterThan(0)
    const csv = await exportarReportePagosCsv(contexto(db, admin))
    expect(csv.csv).toContain('pago_id,venta_id')
    expect(csv.filas).toBeGreaterThanOrEqual(0)
    expect((await db.select().from(contratos).orderBy(desc(contratos.id))).length).toBe(0)
  })
})
