/**
 * @module @ruiz/operaciones/seed
 * Datos ficticios para local, e2e y staging. BORRA usuarios y catálogo, y deja:
 *   - un admin de prueba recién creado (sin 2FA y sin sesiones);
 *   - desarrollo DEMO con plano arquitectónico y 24 lotes (para E2E);
 *   - desarrollos con planimetría CAD real (Pueblos de la Barranca, Mirador 5B, Distrito Valle Sur).
 * NUNCA corre en producción.
 *
 * Uso: pnpm db:seed   (lee SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD de .env)
 */
import { createHash } from 'node:crypto'
import type { Actor } from '@ruiz/auth'
import { crearAuth, crearUsuarioConPassword } from '@ruiz/auth/servidor'
import { crearDb, esquema } from '@ruiz/db'
import { hoyMx, sumarDias } from '@ruiz/dominio'
import { eq, sql } from 'drizzle-orm'
import {
  AVISO_PRIVACIDAD_ACTUAL,
  apartarLote,
  bloquearLote,
  calcularHashContenidoAviso,
  crearAlmacenamientoLocal,
  crearCifrador,
  crearCliente,
  crearCotizacion,
  crearCuentaBancaria,
  crearDesarrollo,
  crearPlantillaContrato,
  envolverAlmacenamientoCifrado,
  formalizarVenta,
  generarContratoVenta,
  guardarMapaDesarrollo,
  importarLotes,
  listarLotes,
  registrarPagoCaja,
  resolverDirectorioAlmacenamiento,
  subirDocumento,
} from '../src'
import { enTransaccion } from '../src/transaccion'
import { cargarPlanoMirador5B, cargarPlanoPueblosBarranca, cargarPlanoValleSur } from './planos'

function exigir(nombre: string): string {
  const v = process.env[nombre]
  if (!v) throw new Error(`Falta ${nombre} (ver .env.example)`)
  return v
}

/**
 * Plano arquitectónico CAD para Jardines de Demostración:
 * conserva intactos los 24 lotes `m1-l1..m4-l6` y sus cifras exactas para E2E.
 */
function mapaDeDemostracion(): { svg: string; csv: string } {
  const figuras: string[] = [
    '<path id="cad-marco-demo" d="M 16,12 H 684 V 368 H 16 Z" />',
    '<path id="vialidad-boulevard" d="M 18,162 C 170,132 250,192 350,168 C 450,144 540,188 682,162 V 196 C 540,218 450,174 350,198 C 250,222 170,162 18,192 Z" />',
    '<path id="vialidad-eje-norte" d="M 332,12 H 368 V 368 H 332 Z" />',
    '<path id="zona-verde-demo" d="M 488,224 H 666 V 352 H 488 Z" />',
  ]
  const textos: string[] = [
    '<text x="115" y="182" font-size="9">BLVD. LOS JARDINES</text>',
    '<text x="535" y="292" font-size="9">ÁREA VERDE · PARQUE</text>',
  ]
  const filas = [
    'clavedesarrollo,manzana,nolote,superficie,preciopormt2,tipolote,duenio,linderonte,colindanciante,linderosur,colindanciasur,linderoote,colindanciaote,linderopte,colindanciapte,figuramapa',
  ]

  // Manzanas 1 y 2 al norte; Manzana 3 al suroeste; Manzana 4 mixta frente al parque
  const bloques = [
    { x0: 32, y0: 30, dx: 92, dy: 56, sesgo: -4 },
    { x0: 392, y0: 30, dx: 92, dy: 56, sesgo: 4 },
    { x0: 32, y0: 224, dx: 92, dy: 60, sesgo: 5 },
    { x0: 382, y0: 224, dx: 30, dy: 60, sesgo: -3, compacto: true },
  ] as const

  for (let m = 0; m < 4; m++) {
    const b = bloques[m]!
    textos.push(`<text x="${b.x0 + 8}" y="${b.y0 - 8}" font-size="9">Manzana ${m + 1}</text>`)
    for (let l = 0; l < 6; l++) {
      const col = l % 3
      const row = Math.floor(l / 3)
      const ancho = 'compacto' in b ? 78 : 84
      const alto = 50
      const x = b.x0 + col * (ancho + 8) + (m === 3 ? 4 : 0)
      const y = b.y0 + row * (alto + 8)
      const id = `m${m + 1}-l${l + 1}`

      // Esquinas con chaflán en lotes de extremo + trapecios en esquinas interiores
      let d: string
      if (col === 2 && row === 1 && m < 2) {
        d = `M ${x},${y} h ${ancho} v ${alto - 14} l -14,14 h ${-(ancho - 14)} Z`
      } else if (col === 0 && row === 0 && m === 2) {
        d = `M ${x + 12},${y} h ${ancho - 12} v ${alto} h ${-ancho} v ${-(alto - 12)} Z`
      } else {
        const off = row === 0 ? b.sesgo : -b.sesgo
        d = `M ${x},${y} L ${x + ancho},${y + off} L ${x + ancho - off},${y + alto} L ${x},${y + alto} Z`
      }

      if (m === 3) {
        // Manzana 4: 2 columnas × 3 filas limpias junto al parque (sin encimar ningún lote)
        const colM4 = l % 2
        const rowM4 = Math.floor(l / 2)
        const wM4 = 44
        const hM4 = 37
        const rx = 382 + colM4 * (wM4 + 8)
        const ry = 224 + rowM4 * (hM4 + 8)
        d =
          colM4 === 1 && rowM4 === 0
            ? `M ${rx},${ry} h ${wM4 - 8} l 8,8 v ${hM4 - 8} h ${-wM4} Z`
            : `M ${rx},${ry} h ${wM4} v ${hM4} h ${-wM4} Z`
        figuras.push(`<path id="${id}" d="${d}" />`)
        textos.push(`<text x="${rx + wM4 / 2 - 3}" y="${ry + hM4 / 2 + 3}" font-size="9">${l + 1}</text>`)
      } else {
        figuras.push(`<path id="${id}" d="${d}" />`)
        textos.push(`<text x="${x + ancho / 2 - 4}" y="${y + alto / 2 + 4}" font-size="10">${l + 1}</text>`)
      }

      const superficie = l % 3 === 2 ? '140.50' : '120.00'
      const frente = l % 3 === 2 ? '8.50' : '8.00'
      const fondo = l % 3 === 2 ? '16.53' : '15.00'
      filas.push(
        [
          'DEMO',
          String(m + 1),
          String(l + 1),
          superficie,
          `${2400 + m * 150}.00`,
          m === 3 ? 'Comercial' : 'Habitacional',
          'OTRU ASOCIADOS S.A. DE C.V.',
          frente,
          'Blvd. Los Jardines',
          frente,
          `Lote posterior M${m + 1}`,
          fondo,
          `Lote ${m + 1}-${l + 2}`,
          fondo,
          l > 0 ? `Lote ${m + 1}-${l}` : 'Área verde y vialidad',
          id,
        ].join(','),
      )
    }
  }
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 380">${figuras.join('')}${textos.join('')}</svg>`,
    csv: filas.join('\r\n'),
  }
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('El seed no corre en producción')
  const url = exigir('DATABASE_URL')
  const anfitrion = new URL(url).hostname
  if (!['localhost', '127.0.0.1'].includes(anfitrion) && process.env.SEED_PERMITIR_REMOTO !== 'si') {
    throw new Error(`La base (${anfitrion}) no es local. Para staging define SEED_PERMITIR_REMOTO=si`)
  }

  const email = exigir('SEED_ADMIN_EMAIL').toLowerCase()
  const emailCliente = (process.env.SEED_CLIENT_EMAIL ?? 'cliente@ruiz.test').toLowerCase()
  const passwordCliente = process.env.SEED_CLIENT_PASSWORD ?? 'PortalCliente2026Seguro!'
  const { db, cerrar } = crearDb(url, { max: 2 })
  const secretoAuth = exigir('BETTER_AUTH_SECRET')
  const auth = crearAuth({ db, app: 'admin', urlBase: exigir('ADMIN_URL'), secreto: secretoAuth })
  const authPortal = crearAuth({ db, app: 'portal', urlBase: process.env.PORTAL_URL ?? 'http://localhost:3001', secreto: secretoAuth })
  const cifrado = crearCifrador({
    llaves: exigir('LLAVES_CIFRADO').split(',').map((par) => par.trim().split(':') as [string, string]),
    llaveHmac: exigir('LLAVE_HMAC'),
  })
  const secretoStorage = process.env.STORAGE_URL_SECRET ?? createHash('sha256').update(`storage:${secretoAuth}`).digest('hex')
  const almacenamientoBase = crearAlmacenamientoLocal(
    resolverDirectorioAlmacenamiento(process.env.STORAGE_LOCAL_DIR ?? '.storage'),
    secretoStorage,
  )
  const almacenamiento =
    process.env.STORAGE_ENCRYPT_AT_REST === 'false'
      ? almacenamientoBase
      : envolverAlmacenamientoCifrado(almacenamientoBase, cifrado, secretoStorage)
  const sistema = { db, cifrado, actor: { tipo: 'sistema', proceso: 'migracion' } as const, ahora: new Date() }

  try {
    // Deja la base en blanco (la bitácora se conserva: es de solo inserción).
    await db.execute(
      sql`TRUNCATE migracion_incidencias, migracion_ids, cotizaciones, prospectos, mensajes_soporte, tickets_soporte, solicitudes_arco, consentimientos, invitaciones_portal, contratos, plantillas_contrato, documentos, traspasos, devolucion_parcialidades, devoluciones, ajustes, aplicaciones_pago, pagos, eventos_pasarela, cobros, cargos_extra, cuentas_bancarias, convenios, cuotas, ventas, beneficiarios, clientes, lotes, propietarios, desarrollos, perfiles_staff, sesiones, cuentas, verificaciones, dos_factores, usuarios, limites_peticiones RESTART IDENTITY CASCADE`,
    )

    const usuarioId = await crearUsuarioConPassword(auth, { nombre: 'Admin de Prueba', email, password: exigir('SEED_ADMIN_PASSWORD') })
    await enTransaccion(sistema, (tx) => tx.insert(esquema.perfilesStaff).values({ usuarioId, rol: 'admin' }))

    const admin: Actor = { tipo: 'staff', usuarioId, rol: 'admin', activo: true }
    const ctx = { db, cifrado, actor: admin, ahora: new Date() }
    const demo = mapaDeDemostracion()
    const desarrollo = await crearDesarrollo(ctx, {
      clave: 'DEMO',
      nombre: 'Jardines de Demostración',
      tipo: 'Habitacional',
      descripcion: 'Desarrollo ficticio para pruebas: los lotes, precios y propietarios no son reales.',
      ubicacion: 'Ubicación de ejemplo',
      montoApartado: '2000.00',
      engancheMinimo: '15000.00',
      diasToleranciaDefault: '5',
    })
    await guardarMapaDesarrollo(ctx, { desarrolloId: desarrollo.id, svg: demo.svg })
    const reporte = await importarLotes(ctx, { csv: demo.csv, aplicar: true })
    if (!reporte.aplicada) throw new Error(`El seed del catálogo falló: ${JSON.stringify(reporte.errores.slice(0, 3))}`)
    const lotes = await listarLotes(ctx, { desarrolloId: desarrollo.id })
    await bloquearLote(ctx, { loteId: lotes[4]!.id, motivo: 'Bloqueo de ejemplo', dias: '30' })

    const cuenta = await crearCuentaBancaria(ctx, {
      nombre: 'Cuenta Concentradora Demo',
      banco: 'BBVA',
      clabe: '012320001234567899',
      numeroCuenta: '0123456789',
      desarrolloId: desarrollo.id,
      activa: true,
    })

    await crearPlantillaContrato(ctx, {
      nombre: 'Promesa de Compraventa Estándar',
      tipo: 'venta',
      version: 1,
      titulo: 'CONTRATO DE PROMESA DE COMPRAVENTA',
      vendedorRepresentante: 'OTRU ASOCIADOS S.A. DE C.V. (RUIZ INMOBILIARIA)',
      vendedorDomicilio: 'Calle Paseo Loma Norte #7806, Col. Loma Dorada, Tonalá, Jalisco',
      vendedorEmail: 'ventas@ruizinmobiliaria.com',
      vendedorTelefono: '33 3502 1654',
      antecedentesPropiedad: [
        'EL PROMITENTE VENDEDOR manifiesta contar con las facultades legales para celebrar la presente promesa de compraventa.',
      ],
      clausulasAdicionales: [
        'CUARTA (CESIÓN). Toda cesión requiere autorización por escrito y estar al corriente de pagos.',
        'QUINTA (JURISDICCIÓN). Tribunales competentes del Primer Partido Judicial del Estado de Jalisco.',
      ],
    })

    const ana = await crearCliente(ctx, {
      nombre: 'Ana',
      apellidoPaterno: 'Ficticia',
      apellidoMaterno: 'De Prueba',
      email: 'ana.ficticia@ruiz.test',
      telefono: '33 5550 0101',
      estadoCivil: 'Soltera',
      lugarNacimiento: 'Guadalajara, Jalisco',
      curp: 'FIPA900101MJCCRN08',
      rfc: 'FIPA900101AB1',
      claveElector: 'FIPAAN90010114M200',
      domicilio: { calle: 'Calle Inventada', numeroExterior: '100', colonia: 'Centro', municipio: 'Guadalajara', estado: 'Jalisco', codigoPostal: '44100' },
    })
    const beto = await crearCliente(ctx, {
      nombre: 'Beto',
      apellidoPaterno: 'Ejemplo',
      apellidoMaterno: 'Prueba',
      email: emailCliente,
      telefono: '33 5550 0102',
      estadoCivil: 'Casado',
      regimenMatrimonial: 'Sociedad legal',
      conyugeNombre: 'María Ejemplo de Prueba',
      lugarNacimiento: 'Zapopan, Jalisco',
      curp: 'EEBJ880512HJCLRN04',
      rfc: 'EEBJ880512CD3',
      claveElector: 'EJPRBT88051214H100',
      domicilio: { calle: 'Av. del Mirador', numeroExterior: '420', colonia: 'Valle Real', municipio: 'Zapopan', estado: 'Jalisco', codigoPostal: '45019' },
    })
    const usuarioClienteId = await crearUsuarioConPassword(authPortal, {
      nombre: 'Beto Ejemplo',
      email: emailCliente,
      password: passwordCliente,
    })
    await enTransaccion(ctx, async (tx) => {
      await tx.update(esquema.clientes).set({ usuarioId: usuarioClienteId, updatedAt: ctx.ahora }).where(eq(esquema.clientes.id, beto.id))
      await tx.insert(esquema.beneficiarios).values({
        clienteId: beto.id,
        nombre: 'María Ejemplo de Prueba',
        parentesco: 'Cónyuge',
        porcentaje: '100.00',
        createdAt: ctx.ahora,
      })
      await tx.insert(esquema.consentimientos).values({
        clienteId: beto.id,
        usuarioId: usuarioClienteId,
        avisoVersion: AVISO_PRIVACIDAD_ACTUAL.version,
        avisoHash: calcularHashContenidoAviso(AVISO_PRIVACIDAD_ACTUAL),
        aceptaFinalidadesSecundarias: true,
        origen: 'invitacion',
        userAgent: 'Seed Local Ruiz Inmobiliaria',
        aceptadoAt: ctx.ahora,
      })
    })
    const cartaPdf = new Uint8Array(
      Buffer.from(
        '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n',
        'ascii',
      ),
    )
    await subirDocumento(
      ctx,
      almacenamiento,
      { entidad: 'cliente', entidadId: beto.id, tipo: 'comprobante_domicilio', nombreOriginal: 'carta-bienvenida-expediente.pdf' },
      cartaPdf,
      ['application/pdf'],
    )
    const formalizada = await apartarLote(ctx, { loteId: lotes[0]!.id, clienteId: ana.id })
    await formalizarVenta(ctx, { ventaId: formalizada.id, enganche: '15000.00', plazoMeses: '36', fechaPrimeraCuota: sumarDias(hoyMx(ctx.ahora), 30) })
    await registrarPagoCaja(ctx, {
      ventaId: formalizada.id,
      monto: '15000.00',
      formaPago: 'transferencia',
      cuentaBancariaId: cuenta.id,
      referenciaExterna: 'SPEI-SEED-001',
      notas: 'Apartado y enganche inicial de demostración',
    })
    await generarContratoVenta(ctx, almacenamiento, { ventaId: formalizada.id })
    await apartarLote(ctx, { loteId: lotes[1]!.id, clienteId: beto.id })

    // Desarrollos con planimetría CAD real exportada e importación de lotes reales.
    const extras = [
      {
        clave: 'PBAR',
        nombre: 'Pueblos de la Barranca',
        tipo: 'Residencial ecológico',
        descripcion: 'Traza orgánica sobre la barranca con 343 lotes reales en 36 sectores preferentes N, vialidades trazadas, áreas de donación y 5 zonas verdes.',
        ubicacion: 'Ixtlahuacán del Río, Jalisco',
        mapsUrl: 'https://maps.google.com/?q=Barranca+de+Huentitan,Jalisco',
        montoApartado: '4000.00',
        engancheMinimo: '30000.00',
        diasToleranciaDefault: '5',
        mapa: cargarPlanoPueblosBarranca('PBAR', 2650),
      },
      {
        clave: 'M5B',
        nombre: 'Mirador 5B · Colimilla',
        tipo: 'Residencial urbano',
        descripcion: 'Plano maestro trazado sobre Camino a Colimilla con 92 lotes reales, área verde central, circuito vial y descarga pluvial proyectada.',
        ubicacion: 'Tonalá, Jalisco',
        mapsUrl: 'https://maps.google.com/?q=Camino+a+Colimilla,Tonala,Jalisco',
        montoApartado: '3500.00',
        engancheMinimo: '25000.00',
        diasToleranciaDefault: '5',
        mapa: cargarPlanoMirador5B('M5B', 3100),
      },
      {
        clave: 'VSUR',
        nombre: 'Valle Sur Residencial',
        tipo: 'Mixto habitacional y comercial',
        descripcion: 'Circuitos pavimentados frente a parque lineal y casa club con lotes residenciales y esquinas comerciales.',
        ubicacion: 'Tlajomulco de Zúñiga, Jalisco',
        mapsUrl: 'https://maps.google.com/?q=Tlajomulco,Jalisco',
        montoApartado: '6500.00',
        engancheMinimo: '48000.00',
        diasToleranciaDefault: '7',
        mapa: cargarPlanoValleSur('VSUR', 3850),
      },
    ] as const

    for (const ex of extras) {
      const desExtra = await crearDesarrollo(ctx, {
        clave: ex.clave,
        nombre: ex.nombre,
        tipo: ex.tipo,
        descripcion: ex.descripcion,
        ubicacion: ex.ubicacion,
        mapsUrl: ex.mapsUrl,
        montoApartado: ex.montoApartado,
        engancheMinimo: ex.engancheMinimo,
        diasToleranciaDefault: ex.diasToleranciaDefault,
      })
      await guardarMapaDesarrollo(ctx, { desarrolloId: desExtra.id, svg: ex.mapa.svg })
      const repExtra = await importarLotes(ctx, { csv: ex.mapa.csv, aplicar: true })
      if (!repExtra.aplicada) throw new Error(`Falló seed de ${ex.clave}: ${JSON.stringify(repExtra.errores.slice(0, 3))}`)

      if (ex.clave === 'PBAR') {
        const lotesPbar = await listarLotes(ctx, { desarrolloId: desExtra.id })
        const loteBetoPbar = lotesPbar.find((l) => l.estado === 'disponible')
        if (loteBetoPbar) {
          const ventaBeto = await apartarLote(ctx, { loteId: loteBetoPbar.id, clienteId: beto.id })
          await formalizarVenta(ctx, {
            ventaId: ventaBeto.id,
            enganche: '30000.00',
            plazoMeses: '36',
            fechaPrimeraCuota: sumarDias(hoyMx(ctx.ahora), 15),
          })
          await registrarPagoCaja(ctx, {
            ventaId: ventaBeto.id,
            monto: '30000.00',
            formaPago: 'transferencia',
            cuentaBancariaId: cuenta.id,
            referenciaExterna: 'SPEI-SEED-002',
            notas: 'Apartado y enganche inicial · Portal Demo',
          })
          await generarContratoVenta(ctx, almacenamiento, { ventaId: ventaBeto.id })
        }
      }

      if (ex.clave === 'VSUR') {
        const lotesVsur = await listarLotes(ctx, { desarrolloId: desExtra.id })
        const loteVsurDisp = lotesVsur.find((l) => l.estado === 'disponible')
        if (loteVsurDisp) {
          await crearCotizacion(ctx, {
            loteId: loteVsurDisp.id,
            porcentajeEnganche: 20,
            plazoMeses: 48,
            nombreCliente: 'Roberto',
            apellidoPaternoCliente: 'Mendoza',
            apellidoMaternoCliente: 'Silva',
            telefonoCliente: '33 5550 0199',
            emailCliente: 'roberto.mendoza@ruiz.test',
            notas: 'Cotización inicial de demostración en Valle Sur Residencial',
          })
        }
      }
    }

    console.log(
      `Seed listo: admin ${email}, cliente portal ${emailCliente}; desarrollo DEMO con ${reporte.filas} lotes y ${extras.length} desarrollos adicionales; 2 clientes y 3 ventas`,
    )
  } finally {
    await cerrar()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
