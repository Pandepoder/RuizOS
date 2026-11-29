import { esquema } from '@ruiz/db'
import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  type FuenteSistemaViejo,
  convertirCentavos,
  ejecutarMigracion,
  mapearEstadoDevolucion,
  mapearFormaPago,
  normalizarFechaIso,
  parsearArgsCliMigracion,
  perfilarFuenteVieja,
  referenciaSospechosaPasarela,
  textoAyudaCliMigracion,
  validarEntornoCliMigracion,
  validarMigracion,
} from '../src'
import { AHORA, LLAVE_PRUEBA_HMAC, LLAVE_PRUEBA_V1, cifrado, crearStaffDePrueba, usarBase } from '../../operaciones/test/apoyo'

const { aplicacionesPago, clientes, convenios, devoluciones, lotes, migracionIds, migracionIncidencias, pagos, ventas } = esquema
const { db } = usarBase()

function fuenteDePrueba(): FuenteSistemaViejo {
  return {
    desarrollos: [
      {
        desarrolloid: 1,
        clavedesarrollo: 'JDF',
        nombre: 'Jardines del Valle',
        descripcion: 'Etapa 1',
        estatus: 'A',
        montominimoapartado: '2000.00',
        enganche: '15000.00',
        ubicacion: 'Jalisco',
      },
    ],
    duenios: [{ duenioid: 1, nombre: 'Propietario Uno', contacto: '3311112222' }],
    lotes: [
      {
        loteid: 10,
        desarrolloid: 1,
        duenioid: 1,
        coto: null,
        manzana: '1',
        nolote: '1',
        clavelote: '1-1',
        tipolote: 'regular',
        superficie: '120.00',
        preciopormt2: '2500.00',
        preciolote: '300000.00',
        estatus: 'V',
        comentarios: null,
        mapaPathId: null,
      },
      {
        loteid: 11,
        desarrolloid: 1,
        duenioid: 1,
        coto: null,
        manzana: '1',
        nolote: '2',
        clavelote: '1-2',
        tipolote: 'regular',
        superficie: '120.00',
        preciopormt2: '2500.00',
        preciolote: '300000.00',
        estatus: 'D',
        comentarios: null,
        mapaPathId: null,
      },
    ],
    clientes: [
      {
        clienteid: 100,
        nombre: 'Ana Migrada Pérez',
        email: 'ana@viejo.test',
        telefonocelular: '3355500001',
        telefono2: null,
        calle: 'Roble',
        numeroExterior: '42',
        colonia: 'Centro',
        municipio: 'Tonalá',
        estado: 'Jalisco',
        cp: '45400',
        estadocivil: 'soltero',
        regimenmatrimonial: null,
        nombreconyuge: null,
        beneficiarios: 'Luis Pérez (Hijo) 100%',
        curp: 'PEAN900101HJCRRN01',
        rfc: 'PEAN900101ABC',
        claveelector: null,
      },
      // M-04: cuenta de staff sin ventas
      {
        clienteid: 101,
        nombre: 'Admin Staff Viejo',
        email: 'staff@ruiz.test',
        telefonocelular: null,
        telefono2: null,
        calle: null,
        numeroExterior: null,
        colonia: null,
        municipio: null,
        estado: null,
        cp: null,
        estadocivil: null,
        regimenmatrimonial: null,
        nombreconyuge: null,
        beneficiarios: null,
        curp: null,
        rfc: null,
        claveelector: null,
      },
      // C-08: nombre con payload HTML sospechoso -> advertencia/cuarentena pero registrado sanitizado
      {
        clienteid: 102,
        nombre: 'Sospechoso <img onerror=alert(1)>',
        email: 'sos@viejo.test',
        telefonocelular: null,
        telefono2: null,
        calle: null,
        numeroExterior: null,
        colonia: null,
        municipio: null,
        estado: null,
        cp: null,
        estadocivil: null,
        regimenmatrimonial: null,
        nombreconyuge: null,
        beneficiarios: null,
        curp: null,
        rfc: null,
        claveelector: null,
      },
    ],
    emailsStaff: ['staff@ruiz.test'],
    ventas: [
      {
        ventaid: 200,
        loteid: 10,
        clienteid: 100,
        estatus: 'A',
        preciolote: '300000.00',
        enganche: '30000.00',
        plazo: 24,
        fechaprimeramensualidad: '2026-01-01',
        fechacontrato: '2025-12-15',
        vendedor: null,
        dias_tolerancia: 5,
        quentli_apartado_session_id: null,
        quentli_enganche_session_id: null,
      },
    ],
    corridas: [
      { corridafinancieraid: 300, ventaid: 200, nopago: 0, fecha: '2025-12-15', mensualidad: '30000.00' },
      { corridafinancieraid: 301, ventaid: 200, nopago: 1, fecha: '2026-01-01', mensualidad: '11250.00' },
    ],
    pagos: [
      {
        pagoid: 400,
        corridafinancieraid: 300,
        fechapago: '2025-12-15',
        montopagado: '30000.00',
        recargo: '0',
        servicios_extra: '0',
        formapago: 2,
        estatus: 'P',
        referencia: 'SPEI-MIG-1',
        comentario: 'Enganche inicial',
      },
      // C-01: referencia maliciosa con `#` o `/` debe ir a cuarentena
      {
        pagoid: 401,
        corridafinancieraid: 301,
        fechapago: '2026-01-02',
        montopagado: '11250.00',
        recargo: '0',
        servicios_extra: '0',
        formapago: 3,
        estatus: 'P',
        referencia: 'inv_X#1/reused',
        comentario: 'Referencia alterada',
      },
      // C-07: pago suelto sin corridafinancieraid debe ir a cuarentena
      {
        pagoid: 402,
        corridafinancieraid: null,
        fechapago: '2026-01-03',
        montopagado: '500.00',
        recargo: '0',
        servicios_extra: '0',
        formapago: 1,
        estatus: 'P',
        referencia: null,
        comentario: null,
      },
    ],
    cargosExtra: [
      { cargoid: 500, loteid: 10, concepto: 'Mantenimiento', monto: '500.00', fecha: '2026-01-01', fecha_fin: null, estatus: 'A' },
    ],
    cuentasBancarias: [
      { cuenta_bancaria_id: 1, nombre: 'BBVA Ruiz', banco: 'BBVA', clabe: '012345678901234567', numero_cuenta: '1234', desarrolloid: 1, activa: true },
    ],
    convenios: [],
    devoluciones: [],
    traspasos: [],
  }
}

describe('migración del sistema anterior al esquema v2 (Fase 8)', () => {
  it('perfila datos sucios antes de migrar (M-04, C-01, C-07, C-08)', () => {
    const perfil = perfilarFuenteVieja(fuenteDePrueba())
    expect(perfil.clientesDeStaffSinVentas).toEqual([101])
    expect(perfil.clientesConHtml).toEqual([102])
    expect(perfil.pagosSinCorrida).toEqual([402])
    expect(perfil.referenciasSospechosas).toEqual([401])
  })

  it('migra idempotentemente, cuadra al centavo, cifra sensibles y manda anomalías a cuarentena', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const fuente = fuenteDePrueba()

    const r1 = await ejecutarMigracion({ db, cifrado, ahora: AHORA, corridaId: 'mig-test-1', responsableSistemaId: admin.usuarioId }, fuente)
    expect(r1.validacion.cuadraAlCentavo).toBe(true)
    expect(r1.validacion.lotesVendidosSinVenta).toBe(0)
    expect(r1.validacion.ventasActivasSinCuotas).toBe(0)

    // M-04: staff sin ventas no fue migrado a `clientes`; C-08 HTML tampoco se queda crudo sin incidencia
    const clientesMig = await db.select().from(clientes)
    expect(clientesMig).toHaveLength(1)
    expect(clientesMig[0]?.curpCifrado).not.toBeNull()
    expect(cifrado.descifrar(clientesMig[0]!.curpCifrado!)).toBe('PEAN900101HJCRRN01')

    // Solo el pago limpio 400 entró a `pagos`; 401 (C-01) y 402 (C-07) quedaron en cuarentena
    const pagosMig = await db.select().from(pagos)
    expect(pagosMig).toHaveLength(1)
    expect(pagosMig[0]?.montoCentavos).toBe(3_000_000)

    const incidencias = await db.select().from(migracionIncidencias).where(eq(migracionIncidencias.corridaId, 'mig-test-1'))
    expect(incidencias.some((i) => i.tabla === 'pagos' && i.idViejo === '401' && i.severidad === 'cuarentena')).toBe(true)
    expect(incidencias.some((i) => i.tabla === 'pagos' && i.idViejo === '402' && i.severidad === 'cuarentena')).toBe(true)
    expect(incidencias.some((i) => i.tabla === 'cliente' && i.idViejo === '102')).toBe(true)
    expect(incidencias.some((i) => i.tabla === 'cliente' && i.idViejo === '101')).toBe(true)

    // Segunda corrida idempotente: omite todo lo ya migrado y no duplica lotes/ventas/pagos
    const r2 = await ejecutarMigracion({ db, cifrado, ahora: AHORA, corridaId: 'mig-test-2', responsableSistemaId: admin.usuarioId }, fuente)
    expect(r2.simulado).toBe(false)
    expect(r2.validacion.cuadraAlCentavo).toBe(true)
    expect(await db.select().from(lotes)).toHaveLength(2)
    expect(await db.select().from(ventas)).toHaveLength(1)
    expect(await db.select().from(pagos)).toHaveLength(1)
    // No duplica incidencias no resueltas entre corridas
    const incSegunda = await db.select().from(migracionIncidencias).where(eq(migracionIncidencias.corridaId, 'mig-test-2'))
    expect(incSegunda).toHaveLength(0)

    const valIndep = await validarMigracion(db, fuente)
    expect(valIndep.cuadraAlCentavo).toBe(true)
  })

  it('mapea formatos heredados de forma de pago, devoluciones, fechas y referencias sospechosas', () => {
    expect(convertirCentavos('1,250.50')).toEqual({ ok: true, centavos: 125_050 })
    expect(convertirCentavos('10.123').ok).toBe(false)
    expect(mapearFormaPago('2')).toBe('transferencia')
    expect(mapearFormaPago('ruta_cobranza')).toBe('ruta_cobranza')
    expect(mapearFormaPago('')).toBeNull()
    expect(mapearEstadoDevolucion('G')).toEqual({ estado: 'pagada', requiereRevision: false })
    expect(mapearEstadoDevolucion('desconocido')).toEqual({ estado: 'pendiente', requiereRevision: true })
    expect(normalizarFechaIso('2026-03-15T10:20:00Z')).toBe('2026-03-15')
    expect(normalizarFechaIso('15/03/2026')).toBeNull()
    expect(referenciaSospechosaPasarela('ref..1')).toBe(true)
  })

  it('envía a cuarentena sobrepago de capital (aplicaciones_sin_sobrepago_capital_chk), montos negativos y refs duplicadas sin abortar', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const base = fuenteDePrueba()
    base.pagos.push(
      // Sobrepaga la mensualidad #301 (de 11250.00): 9000 + 5000 = 14000 > 11250 -> el segundo va a cuarentena
      {
        pagoid: 410,
        corridafinancieraid: 301,
        fechapago: '2026-01-05',
        montopagado: '9000.00',
        recargo: '0',
        servicios_extra: '0',
        formapago: 2,
        estatus: 'P',
        referencia: 'REF-UNICA-410',
        comentario: null,
      },
      {
        pagoid: 411,
        corridafinancieraid: 301,
        fechapago: '2026-01-06',
        montopagado: '5000.00',
        recargo: '0',
        servicios_extra: '0',
        formapago: 2,
        estatus: 'P',
        referencia: 'REF-UNICA-411',
        comentario: null,
      },
      // Referencias duplicadas case-insensitive -> ambos a cuarentena
      {
        pagoid: 412,
        corridafinancieraid: 301,
        fechapago: '2026-01-07',
        montopagado: '100.00',
        recargo: '0',
        servicios_extra: '0',
        formapago: 1,
        estatus: 'P',
        referencia: 'Ref-Dup',
        comentario: null,
      },
      {
        pagoid: 413,
        corridafinancieraid: 301,
        fechapago: '2026-01-08',
        montopagado: '100.00',
        recargo: '0',
        servicios_extra: '0',
        formapago: 1,
        estatus: 'P',
        referencia: 'ref-dup',
        comentario: null,
      },
      // Recargo negativo -> cuarentena
      {
        pagoid: 414,
        corridafinancieraid: 301,
        fechapago: '2026-01-09',
        montopagado: '500.00',
        recargo: '-10.00',
        servicios_extra: '0',
        formapago: 1,
        estatus: 'P',
        referencia: 'REF-NEG',
        comentario: null,
      },
    )

    const perfil = perfilarFuenteVieja(base)
    expect(perfil.pagosConSobreaplicacionCapital).toContain(411)
    expect(perfil.pagosConSobreaplicacionCapital).toContain(414)
    expect(perfil.referenciasRepetidas).toContain('ref-dup')

    const res = await ejecutarMigracion({ db, cifrado, ahora: AHORA, corridaId: 'mig-sobrepago', responsableSistemaId: admin.usuarioId }, base)
    expect(res.validacion.cuadraAlCentavo).toBe(true)
    const idsPagos = await db.select({ idViejo: migracionIds.idViejo }).from(migracionIds).where(eq(migracionIds.tabla, 'pagos'))
    expect(idsPagos.map((x) => x.idViejo).sort()).toEqual(['400', '410'])

    const cuar = await db
      .select({ idViejo: migracionIncidencias.idViejo })
      .from(migracionIncidencias)
      .where(and(eq(migracionIncidencias.corridaId, 'mig-sobrepago'), eq(migracionIncidencias.tabla, 'pagos'), eq(migracionIncidencias.severidad, 'cuarentena')))
    const cuarIds = cuar.map((x) => x.idViejo)
    expect(cuarIds).toEqual(expect.arrayContaining(['401', '402', '411', '412', '413', '414']))
  })

  it('reconcilia lotes sin venta a no_disponible (nunca disponible) y evita colisiones de unicidad', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const base = fuenteDePrueba()
    // Lote 12 marcado vendido en origen sin venta -> debe pasar a no_disponible, nunca disponible
    base.lotes.push({
      loteid: 12,
      desarrolloid: 1,
      duenioid: 1,
      coto: null,
      manzana: '1',
      nolote: '3',
      clavelote: '1-3',
      tipolote: 'regular',
      superficie: '120.00',
      preciopormt2: '2500.00',
      preciolote: '300000.00',
      estatus: 'V',
      comentarios: null,
      mapaPathId: null,
    })
    // Cliente con CURP duplicada respecto a cliente 100
    base.clientes.push({
      clienteid: 103,
      nombre: 'Hermano Duplicado',
      email: 'otro@viejo.test',
      telefonocelular: '3355500099',
      telefono2: null,
      calle: null,
      numeroExterior: null,
      colonia: null,
      municipio: null,
      estado: null,
      cp: null,
      estadocivil: null,
      regimenmatrimonial: null,
      nombreconyuge: null,
      beneficiarios: null,
      curp: 'PEAN900101HJCRRN01',
      rfc: null,
      claveelector: null,
    })
    // Segunda venta activa en el mismo lote 10 (C-06)
    base.ventas.push({
      ventaid: 201,
      loteid: 10,
      clienteid: 103,
      estatus: 'A',
      preciolote: '300000.00',
      enganche: '30000.00',
      plazo: 12,
      fechaprimeramensualidad: '2026-02-01',
      fechacontrato: '2026-01-15',
      vendedor: null,
      dias_tolerancia: 0,
      quentli_apartado_session_id: null,
      quentli_enganche_session_id: null,
    })
    base.convenios.push({
      convenioid: 600,
      ventaid: 200,
      fecha: '2026-01-10',
      motivo: 'Ajuste acordado',
      estatus: 'V',
      recargo_original: '100.00',
      recargo_acordado: '150.00',
      meses_convenio: 6,
      deuda_mensualidades: '10000.00',
      monto_convenio_mensual: '1666.67',
      fecha_fin_estimada: '2026-07-10',
    })
    base.devoluciones.push(
      { devolucionid: 700, ventaid: 200, monto_total: '5000.00', motivo: 'Parcialidad', estatus: 'P' },
      { devolucionid: 701, ventaid: 200, monto_total: '1000.00', motivo: 'Duplicada', estatus: 'P' },
    )

    const res = await ejecutarMigracion({ db, cifrado, ahora: AHORA, corridaId: 'mig-unicidad', responsableSistemaId: admin.usuarioId }, base)
    expect(res.validacion.lotesVendidosSinVenta).toBe(0)
    expect(res.validacion.cuadraAlCentavo).toBe(true)

    const [lote12] = await db.select().from(lotes).where(eq(lotes.clave, '1-3'))
    expect(lote12?.estado).toBe('no_disponible')
    expect(await db.select().from(clientes)).toHaveLength(2)
    expect(await db.select().from(ventas)).toHaveLength(1)
    expect(await db.select().from(devoluciones)).toHaveLength(1)
    const [conv] = await db.select().from(convenios)
    expect(conv?.recargoAcordadoCentavos).toBe(10_000)
  })

  it('ejecuta modo simular (dry-run) validando constraints con rollback íntegro y corrida incremental por sesión Quentli', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const base = fuenteDePrueba()
    base.ventas[0]!.quentli_apartado_session_id = 'cs_mig_sesion_200'

    // 1) Simular = rollback total, cero filas escritas
    const sim = await ejecutarMigracion(
      { db, cifrado, ahora: AHORA, corridaId: 'mig-sim', responsableSistemaId: admin.usuarioId, simular: true },
      base,
    )
    expect(sim.simulado).toBe(true)
    expect(sim.validacion.cuadraAlCentavo).toBe(true)
    expect(await db.select().from(lotes)).toHaveLength(0)
    expect(await db.select().from(ventas)).toHaveLength(0)
    expect(await db.select().from(pagos)).toHaveLength(0)
    expect(await db.select().from(migracionIncidencias)).toHaveLength(0)

    // 2) Carga real r1 + pago tardío r2 referenciando sesión Quentli de venta ya migrada
    await ejecutarMigracion({ db, cifrado, ahora: AHORA, corridaId: 'mig-inc-1', responsableSistemaId: admin.usuarioId }, base)
    base.pagos.push({
      pagoid: 499,
      corridafinancieraid: null,
      fechapago: '2026-01-10',
      montopagado: '2000.00',
      recargo: '0',
      servicios_extra: '0',
      formapago: 4,
      estatus: 'P',
      referencia: 'cs_mig_sesion_200',
      comentario: null,
    })
    const inc2 = await ejecutarMigracion({ db, cifrado, ahora: AHORA, corridaId: 'mig-inc-2', responsableSistemaId: admin.usuarioId }, base)
    expect(inc2.validacion.cuadraAlCentavo).toBe(true)
    expect(await db.select().from(pagos)).toHaveLength(2)

    // El pago tardío 499 (corridafinancieraid=null ligado por session_id) debe asignarse a una cuota real
    // con capital disponible (cuota 301) para que efectivamente reduzca el saldo calculado.
    const [pagoTardio] = await db.select().from(pagos).where(eq(pagos.referenciaExterna, 'cs_mig_sesion_200'))
    expect(pagoTardio).toBeDefined()
    const appsTardio = await db.select().from(aplicacionesPago).where(eq(aplicacionesPago.pagoId, pagoTardio!.id))
    expect(appsTardio).toHaveLength(1)
    expect(appsTardio[0]?.cuotaId).not.toBeNull()
    expect(appsTardio[0]?.concepto).toBe('capital')
    expect(appsTardio[0]?.montoCentavos).toBe(200_000)
  })

  it('parsea argumentos y protege NODE_ENV=production en CLI de migración', () => {
    const ayuda = parsearArgsCliMigracion(['--ayuda'])
    expect(ayuda.ayuda).toBe(true)
    expect(textoAyudaCliMigracion()).toContain('--simular')

    const defDry = parsearArgsCliMigracion(['--origen', 'postgres://user:pass@localhost:5432/legado'])
    expect(defDry.simular).toBe(true)
    expect(defDry.ejecutar).toBe(false)

    expect(() =>
      validarEntornoCliMigracion(
        { NODE_ENV: 'production' },
        parsearArgsCliMigracion(['--origen', 'postgres://u:p@h:5432/legado', '--ejecutar']),
      ),
    ).toThrow(/--confirmar-produccion/)

    expect(() =>
      validarEntornoCliMigracion(
        {
          NODE_ENV: 'production',
          DATABASE_URL: 'postgres://u:p@h:5432/ruiz',
          BETTER_AUTH_SECRET: 'secreto-produccion-muy-largo-1234567890',
          ADMIN_URL: 'https://admin.ruiz.example',
          PORTAL_URL: 'https://portal.ruiz.example',
          CRON_SECRET: 'cron-produccion-muy-largo-123456789012',
          QUENTLI_API_URL: 'https://api.quentli.example',
          QUENTLI_API_KEY: 'live_key',
          QUENTLI_WEBHOOK_SECRET: 'whsec_live_1234567890',
          RESEND_API_KEY: 're_live_123',
          LLAVES_CIFRADO: 'v1:cnVpei1kZW1vLWxvY2FsLWNpcGhlci1rZXktMDAwMDE=',
          LLAVE_HMAC: LLAVE_PRUEBA_HMAC,
        },
        parsearArgsCliMigracion(['--origen', 'postgres://u:p@h:5432/legado', '--ejecutar', '--confirmar-produccion']),
      ),
    ).toThrow(/llave demo/)

    const validado = validarEntornoCliMigracion(
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgres://u:p@h:5432/ruiz',
        BETTER_AUTH_SECRET: 'secreto-produccion-muy-largo-1234567890',
        ADMIN_URL: 'https://admin.ruiz.example',
        PORTAL_URL: 'https://portal.ruiz.example',
        CRON_SECRET: 'cron-produccion-muy-largo-123456789012',
        QUENTLI_API_URL: 'https://api.quentli.example',
        QUENTLI_API_KEY: 'live_key',
        QUENTLI_WEBHOOK_SECRET: 'whsec_live_1234567890',
        RESEND_API_KEY: 're_live_123',
        LLAVES_CIFRADO: `v1:${LLAVE_PRUEBA_V1}`,
        LLAVE_HMAC: LLAVE_PRUEBA_HMAC,
      },
      parsearArgsCliMigracion(['--origen', 'postgres://u:p@h:5432/legado', '--ejecutar', '--confirmar-produccion']),
    )
    expect(validado.esProduccion).toBe(true)
  })
})
