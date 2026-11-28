import { ErrorDePermiso } from '@ruiz/auth'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { and, desc, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  AVISO_PRIVACIDAD_ACTUAL,
  apartarLote,
  crearCliente,
  exportarAudienciaComercialCsv,
  listarCobrosRevision,
  listarEventosPasarela,
  listarIncidenciasMigracion,
  listarJobRuns,
  marcarIncidenciaMigracionResuelta,
  resolverCobroRevision,
} from '../src'
import { AHORA, contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { auditLog, clientes, cobros, consentimientos, eventosPasarela, jobRuns, migracionIncidencias, pagos, aplicacionesPago } = esquema

describe('Oleada 3 — Operaciones de revisión pasarela, observabilidad admin y audiencia comercial', () => {
  const { db } = usarBase()

  it('lista y resuelve cobros en revisión / reembolso aplicando RBAC estricto (cancelar_pago) y dejando bitácora', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const finanzas = await crearStaffDePrueba(db, 'finanzas')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')
    const cobranza = await crearStaffDePrueba(db, 'cobranza_caja')
    const des = await crearDesarrolloDePrueba(db, admin)
    const lote = await crearLoteDePrueba(db, admin, des.id, { manzana: 'C', numero: '1' })
    const cli = await crearCliente(contexto(db, admin), { nombre: 'Sofía', apellidoPaterno: 'Méndez' })
    const venta = await apartarLote(contexto(db, admin), { loteId: lote.id, clienteId: cli.id })

    const [cobroRev] = await db
      .insert(cobros)
      .values({
        ventaId: venta.id,
        clienteId: cli.id,
        tipo: 'apartado',
        montoCentavos: 200_000,
        desglose: { capital: 200_000, recargo: 0, cargosExtra: 0 },
        estado: 'en_revision',
        motivoRevision: 'Discrepancia de monto detectada',
        createdAt: AHORA,
        updatedAt: AHORA,
      })
      .returning()

    const [cobroReemb] = await db
      .insert(cobros)
      .values({
        ventaId: venta.id,
        clienteId: cli.id,
        tipo: 'enganche',
        montoCentavos: 1_500_000,
        desglose: { capital: 1_500_000, recargo: 0, cargosExtra: 0 },
        estado: 'pagado',
        revisarReembolso: true,
        motivoRevision: 'Pago recibido tras cierre',
        createdAt: AHORA,
        updatedAt: AHORA,
      })
      .returning()

    const pagoAsociado = await db.transaction(async (tx) => {
      const [pagoIns] = await tx
        .insert(pagos)
        .values({
          ventaId: venta.id,
          clienteId: cli.id,
          cobroId: cobroReemb!.id,
          fechaPago: '2026-11-11',
          montoCentavos: 1_500_000,
          formaPago: 'tarjeta',
          origen: 'pasarela',
          estado: 'vigente',
          createdAt: AHORA,
        })
        .returning()
      await tx.insert(aplicacionesPago).values({
        pagoId: pagoIns!.id,
        cuotaId: null,
        concepto: 'servicios',
        montoCentavos: 1_500_000,
        createdAt: AHORA,
      })
      return pagoIns!
    })
    expect(pagoAsociado.id).toBeGreaterThan(0)

    const [cobroNormal] = await db
      .insert(cobros)
      .values({
        ventaId: venta.id,
        clienteId: cli.id,
        tipo: 'cuota',
        montoCentavos: 50_000,
        desglose: { capital: 50_000, recargo: 0, cargosExtra: 0 },
        estado: 'pendiente',
        createdAt: AHORA,
        updatedAt: AHORA,
      })
      .returning()

    // RBAC de lectura (`ver_pagos`)
    await expect(listarCobrosRevision(contexto(db, vendedor))).rejects.toThrow(ErrorDePermiso)
    const lista = await listarCobrosRevision(contexto(db, finanzas))
    expect(lista).toHaveLength(2)
    expect(lista.every((c) => c.loteClave === 'C-1' && c.clienteNombre.includes('Sofía'))).toBe(true)

    // RBAC de resolución (`cancelar_pago`: admin y finanzas permitidos; cobranza_caja y vendedor rechazados)
    await expect(
      resolverCobroRevision(contexto(db, cobranza), { cobroId: cobroRev!.id, resolucion: 'cancelar_sin_reembolso', nota: 'Intento sin permiso' }),
    ).rejects.toThrow(ErrorDePermiso)
    await expect(
      resolverCobroRevision(contexto(db, vendedor), { cobroId: cobroRev!.id, resolucion: 'cancelar_sin_reembolso', nota: 'Vendedor sin permiso' }),
    ).rejects.toThrow(ErrorDePermiso)

    // Reglas de negocio de resolución
    await expect(
      resolverCobroRevision(contexto(db, finanzas), { cobroId: cobroNormal!.id, resolucion: 'marcar_reembolsado', nota: 'No está en revisión' }),
    ).rejects.toThrow(ErrorDeNegocio)
    await expect(
      resolverCobroRevision(contexto(db, finanzas), { cobroId: cobroRev!.id, resolucion: 'cerrar_revision', nota: 'No tiene pago vigente' }),
    ).rejects.toThrow(ErrorDeNegocio)
    await expect(
      resolverCobroRevision(contexto(db, finanzas), { cobroId: cobroReemb!.id, resolucion: 'cancelar_sin_reembolso', nota: 'Tiene pago vigente' }),
    ).rejects.toThrow(ErrorDeNegocio)

    // Resoluciones válidas (finanzas y admin) + bitácora
    const cancelado = await resolverCobroRevision(contexto(db, finanzas), {
      cobroId: cobroRev!.id,
      resolucion: 'cancelar_sin_reembolso',
      nota: 'Confirmado no cobrado en Quentli',
    })
    expect(cancelado.estado).toBe('cancelado')
    expect(cancelado.revisarReembolso).toBe(false)

    const cerrado = await resolverCobroRevision(contexto(db, admin), {
      cobroId: cobroReemb!.id,
      resolucion: 'cerrar_revision',
      nota: 'Pago conciliado correctamente',
    })
    expect(cerrado.estado).toBe('pagado')
    expect(cerrado.revisarReembolso).toBe(false)

    // Tercer cobro marcado como reembolsado
    const [cobro3] = await db
      .insert(cobros)
      .values({
        ventaId: venta.id,
        clienteId: cli.id,
        tipo: 'cuota',
        montoCentavos: 60_000,
        desglose: { capital: 60_000, recargo: 0, cargosExtra: 0 },
        estado: 'en_revision',
        revisarReembolso: true,
        motivoRevision: 'Devolución bancaria SPEI',
        createdAt: AHORA,
        updatedAt: AHORA,
      })
      .returning()
    const reembolsado = await resolverCobroRevision(contexto(db, admin), {
      cobroId: cobro3!.id,
      resolucion: 'marcar_reembolsado',
      nota: 'Reembolsado folio TR-9012',
    })
    expect(reembolsado.estado).toBe('reembolsado')

    const logs = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.tabla, 'cobros'), eq(auditLog.accion, 'resolucion_cobro_revision')))
      .orderBy(desc(auditLog.id))
    expect(logs.length).toBeGreaterThanOrEqual(3)
  })

  it('consulta job_runs, eventos_pasarela sin payload crudo y gestiona incidencias de migración con RBAC', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const contratos = await crearStaffDePrueba(db, 'contratos')
    const finanzas = await crearStaffDePrueba(db, 'finanzas')

    await db.insert(jobRuns).values([
      { job: 'vencer-apartados', estado: 'ok', iniciadoAt: AHORA, terminadoAt: AHORA, resumen: { alertados: 1 } },
      { job: 'conciliar-quentli', estado: 'error', iniciadoAt: AHORA, terminadoAt: AHORA, error: 'Timeout de red' },
    ])

    await db.insert(eventosPasarela).values({
      pasarela: 'quentli',
      eventoId: 'evt_secret_1',
      tipo: 'invoice.paid',
      payload: { object_id: 'inv_123', token_secreto_interno: 'NO_EXPONER' },
      firmaValida: false,
      recibidoAt: AHORA,
      error: 'Firma inválida',
    })

    const [inc] = await db
      .insert(migracionIncidencias)
      .values({
        corridaId: 'corrida-oleada3',
        tabla: 'pagos',
        idViejo: '999',
        severidad: 'cuarentena',
        motivo: 'Referencia alterada',
        detalle: { ref: 'inv#1' },
        resuelta: false,
        createdAt: AHORA,
      })
      .returning()

    // Finanzas y contratos no tienen ver_bitacora / administrar_usuarios
    await expect(listarJobRuns(contexto(db, finanzas))).rejects.toThrow(ErrorDePermiso)
    await expect(listarEventosPasarela(contexto(db, finanzas))).rejects.toThrow(ErrorDePermiso)
    await expect(listarIncidenciasMigracion(contexto(db, finanzas))).rejects.toThrow(ErrorDePermiso)
    await expect(
      marcarIncidenciaMigracionResuelta(contexto(db, contratos), { incidenciaId: inc!.id, resuelta: true }),
    ).rejects.toThrow(ErrorDePermiso)

    // Admin sí lee job_runs, eventos y migracion_incidencias (omitiendo payload completo) y resuelve incidencias
    const jobsError = await listarJobRuns(contexto(db, admin), { estado: 'error' })
    expect(jobsError).toHaveLength(1)
    expect(jobsError[0]?.job).toBe('conciliar-quentli')

    const eventos = await listarEventosPasarela(contexto(db, admin), { soloFallidos: true })
    expect(eventos).toHaveLength(1)
    expect(eventos[0]?.objetoId).toBe('inv_123')
    expect('payload' in eventos[0]!).toBe(false)

    const pendientes = await listarIncidenciasMigracion(contexto(db, admin), { soloPendientes: true })
    expect(pendientes).toHaveLength(1)

    // Admin resuelve incidencia de migración dejando bitácora
    const resuelta = await marcarIncidenciaMigracionResuelta(contexto(db, admin), {
      incidenciaId: inc!.id,
      resuelta: true,
      nota: 'Conciliado manualmente con estado de cuenta',
    })
    expect(resuelta.resuelta).toBe(true)

    const logs = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.tabla, 'migracion_incidencias'), eq(auditLog.accion, 'incidencia_migracion_resuelta')))
    expect(logs).toHaveLength(1)
  })

  it('exporta CSV de audiencia comercial (BOM UTF-8 + último consentimiento activo) protegiendo fórmulas CSV y RBAC', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const vendedor = await crearStaffDePrueba(db, 'vendedor')

    const cOk = await crearCliente(contexto(db, admin), {
      nombre: '=SUM(1,2) Lucía',
      apellidoPaterno: 'Torres',
      email: 'lucia@prueba.test',
    })
    const cRevocado = await crearCliente(contexto(db, admin), {
      nombre: 'Pedro',
      apellidoPaterno: 'Revocado',
      email: 'pedro@prueba.test',
    })
    const cInactivo = await crearCliente(contexto(db, admin), {
      nombre: 'Inactivo',
      apellidoPaterno: 'Anon',
      email: 'anon@prueba.test',
    })
    await db.update(clientes).set({ estado: 'anonimizado' }).where(eq(clientes.id, cInactivo.id))

    const masTarde = new Date(AHORA.getTime() + 60_000)
    await db.insert(consentimientos).values([
      {
        clienteId: cOk.id,
        avisoVersion: AVISO_PRIVACIDAD_ACTUAL.version,
        aceptaFinalidadesSecundarias: true,
        origen: 'invitacion',
        aceptadoAt: AHORA,
      },
      {
        clienteId: cRevocado.id,
        avisoVersion: AVISO_PRIVACIDAD_ACTUAL.version,
        aceptaFinalidadesSecundarias: true,
        origen: 'invitacion',
        aceptadoAt: AHORA,
      },
      {
        clienteId: cRevocado.id,
        avisoVersion: AVISO_PRIVACIDAD_ACTUAL.version,
        aceptaFinalidadesSecundarias: false,
        origen: 'actualizacion_aviso',
        aceptadoAt: masTarde,
      },
      {
        clienteId: cInactivo.id,
        avisoVersion: AVISO_PRIVACIDAD_ACTUAL.version,
        aceptaFinalidadesSecundarias: true,
        origen: 'papel',
        aceptadoAt: AHORA,
      },
    ])

    await expect(exportarAudienciaComercialCsv(contexto(db, vendedor))).rejects.toThrow(ErrorDePermiso)

    const { csv, total } = await exportarAudienciaComercialCsv(contexto(db, admin))
    expect(total).toBe(1)
    expect(csv.startsWith('\uFEFFcliente_id,nombre,email\r\n')).toBe(true)
    expect(csv).toContain(`"'=SUM(1,2) Lucía Torres",lucia@prueba.test`)
    expect(csv).not.toContain('pedro@prueba.test')
    expect(csv).not.toContain('anon@prueba.test')

    const logs = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.accion, 'exportar_audiencia_comercial'))
    expect(logs).toHaveLength(1)
  })
})
