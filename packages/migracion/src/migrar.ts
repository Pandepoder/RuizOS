/**
 * @module @ruiz/migracion/migrar
 * Orquestador transaccional, idempotente y simulable (`--simular`) de carga hacia `ruiz-v2`
 * con cifrado AES-256-GCM de PII, cuarentena preventiva de restricciones SQL y cuadre al centavo.
 */
import { type Db, esquema } from '@ruiz/db'
import { normalizarClaveElector, normalizarCurp, normalizarRfc } from '@ruiz/dominio'
import { type Cifrador, enTransaccion } from '@ruiz/operaciones'
import { and, eq, sql } from 'drizzle-orm'
import {
  contieneHtmlSospechoso,
  convertirCentavos,
  mapearEstadoConvenio,
  mapearEstadoDesarrollo,
  mapearEstadoDevolucion,
  mapearEstadoLote,
  mapearEstadoPago,
  mapearEstadoVenta,
  mapearFormaPago,
  normalizarFechaIso,
  normalizarReferencia,
  referenciaSospechosaPasarela,
} from './mapeo'
import type { FuenteSistemaViejo } from './tipos'

const {
  aplicacionesPago,
  beneficiarios,
  cargosExtra,
  clientes,
  convenios,
  cuentasBancarias,
  cuotas,
  desarrollos,
  devoluciones,
  lotes,
  migracionIds,
  migracionIncidencias,
  pagos,
  propietarios,
  traspasos,
  ventas,
} = esquema

export interface ReporteMigracionTabla {
  tabla: string
  leidos: number
  migrados: number
  omitidosYaMigrados: number
  advertencias: number
  cuarentena: number
}

export interface ReporteValidacionMigracion {
  cuadraAlCentavo: boolean
  diferenciasPorVenta: { ventaid: number; viejoCentavos: number; nuevoCentavos: number }[]
  pagosDescuadrados: number
  lotesVendidosSinVenta: number
  ventasActivasSinCuotas: number
}

export interface ResultadoMigracion {
  corridaId: string
  simulado: boolean
  tablas: ReporteMigracionTabla[]
  validacion: ReporteValidacionMigracion
}

type Executor = Pick<Db, 'select' | 'execute'>

class RollbackSimulacion extends Error {
  constructor(readonly resultado: ResultadoMigracion) {
    super('SIMULACION_ROLLBACK')
  }
}

/**
 * Ejecuta la migración idempotente del sistema viejo al esquema v2 (Fase 8):
 * - Guarda equivalencias en `migracion_ids` (correr dos veces da el mismo resultado).
 * - Todo dato inválido o sospechoso de hallazgo (C-01, C-06, C-07, C-08, M-02, M-04) va a `migracion_incidencias`.
 * - Previene violaciones a `lotes_bloqueo_coherente`, `clientes_curp_unica`, `ventas_un_lote_vigente`,
 *   `devoluciones_venta_unica` y `aplicaciones_sin_sobrepago_capital_chk`.
 * - Soporta `simular: true` (dry-run con `SET CONSTRAINTS ALL IMMEDIATE` y rollback garantizado).
 */
export async function ejecutarMigracion(
  p: {
    db: Db
    cifrado: Cifrador
    ahora?: Date
    corridaId: string
    responsableSistemaId?: string | null
    simular?: boolean
  },
  fuente: FuenteSistemaViejo,
): Promise<ResultadoMigracion> {
  const ahora = p.ahora ?? new Date()
  const simular = Boolean(p.simular)
  const ctx = { db: p.db, cifrado: p.cifrado, actor: { tipo: 'sistema', proceso: 'migracion' } as const, ahora }
  const reportes = new Map<string, ReporteMigracionTabla>()
  const stat = (tabla: string, total: number) => {
    if (!reportes.has(tabla)) reportes.set(tabla, { tabla, leidos: total, migrados: 0, omitidosYaMigrados: 0, advertencias: 0, cuarentena: 0 })
    return reportes.get(tabla)!
  }

  try {
    return await enTransaccion(ctx, async (tx) => {
      const prevIds = await tx.select().from(migracionIds)
      const mapaIds = new Map<string, number>(prevIds.map((r) => [`${r.tabla}:${r.idViejo}`, r.idNuevo]))
      const getId = (tabla: string, idViejo: number | string) => mapaIds.get(`${tabla}:${idViejo}`)
      const setId = async (tabla: string, idViejo: number | string, idNuevo: number) => {
        const k = `${tabla}:${idViejo}`
        mapaIds.set(k, idNuevo)
        await tx
          .insert(migracionIds)
          .values({ tabla, idViejo: String(idViejo), idNuevo, corridaId: p.corridaId, createdAt: ahora })
          .onConflictDoNothing()
      }

      const prevIncidenciasRows = await tx
        .select({
          tabla: migracionIncidencias.tabla,
          idViejo: migracionIncidencias.idViejo,
          severidad: migracionIncidencias.severidad,
          motivo: migracionIncidencias.motivo,
        })
        .from(migracionIncidencias)
        .where(eq(migracionIncidencias.resuelta, false))
      const incidenciasRegistradas = new Set(prevIncidenciasRows.map((r) => `${r.tabla}:${r.idViejo}:${r.severidad}:${r.motivo}`))

      const incidencia = async (
        tabla: string,
        idViejo: number | string,
        severidad: 'advertencia' | 'cuarentena',
        motivo: string,
        detalle: Record<string, unknown> = {},
      ) => {
        const s = reportes.get(tabla)
        if (s) {
          if (severidad === 'advertencia') s.advertencias++
          else s.cuarentena++
        }
        const clave = `${tabla}:${idViejo}:${severidad}:${motivo}`
        if (incidenciasRegistradas.has(clave)) return
        incidenciasRegistradas.add(clave)
        await tx
          .insert(migracionIncidencias)
          .values({ corridaId: p.corridaId, tabla, idViejo: String(idViejo), severidad, motivo, detalle, createdAt: ahora })
      }

      // 1. Desarrollos
      const clavesDesUsadas = new Set(
        (await tx.select({ clave: desarrollos.clave }).from(desarrollos)).map((r) => r.clave.trim().toLowerCase()),
      )
      const sDes = stat('desarrollo', fuente.desarrollos.length)
      for (const d of fuente.desarrollos) {
        if (getId('desarrollo', d.desarrolloid)) {
          sDes.omitidosYaMigrados++
          continue
        }
        const claveTrim = d.clavedesarrollo.trim().toUpperCase()
        const nombreTrim = d.nombre.trim()
        const estado = mapearEstadoDesarrollo(d.estatus)
        const apartado = convertirCentavos(d.montominimoapartado)
        const enganche = convertirCentavos(d.enganche ?? 0)
        if (!claveTrim || !nombreTrim || !estado || !apartado.ok || apartado.centavos <= 0 || !enganche.ok || enganche.centavos < 0) {
          await incidencia(
            'desarrollo',
            d.desarrolloid,
            'cuarentena',
            !apartado.ok ? 'montominimoapartado nulo o inválido (M-02)' : 'Estatus, clave o enganche inválido',
          )
          continue
        }
        if (clavesDesUsadas.has(claveTrim.toLowerCase())) {
          await incidencia('desarrollo', d.desarrolloid, 'cuarentena', 'Clave de desarrollo duplicada con catálogo existente', { clave: claveTrim })
          continue
        }
        clavesDesUsadas.add(claveTrim.toLowerCase())
        const [creado] = await tx
          .insert(desarrollos)
          .values({
            clave: claveTrim,
            nombre: nombreTrim,
            descripcion: d.descripcion,
            estado,
            montoApartadoCentavos: apartado.centavos,
            engancheMinimoCentavos: enganche.centavos,
            ubicacion: d.ubicacion,
            createdAt: ahora,
            updatedAt: ahora,
          })
          .returning({ id: desarrollos.id })
        await setId('desarrollo', d.desarrolloid, creado!.id)
        sDes.migrados++
      }

      // 2. Propietarios
      const sDue = stat('duenio', fuente.duenios.length)
      for (const du of fuente.duenios) {
        if (getId('duenio', du.duenioid)) {
          sDue.omitidosYaMigrados++
          continue
        }
        const nombre = du.nombre.trim()
        if (!nombre) {
          await incidencia('duenio', du.duenioid, 'cuarentena', 'Nombre de propietario vacío')
          continue
        }
        const [existente] = await tx
          .select({ id: propietarios.id })
          .from(propietarios)
          .where(sql`lower(${propietarios.nombre}) = lower(${nombre})`)
        if (existente) {
          await setId('duenio', du.duenioid, existente.id)
          sDue.migrados++
          continue
        }
        const [creado] = await tx.insert(propietarios).values({ nombre, contacto: du.contacto, createdAt: ahora }).returning({ id: propietarios.id })
        await setId('duenio', du.duenioid, creado!.id)
        sDue.migrados++
      }

      // 3. Lotes
      const lotesPrevios = await tx
        .select({ id: lotes.id, desarrolloId: lotes.desarrolloId, clave: lotes.clave, mapaPathId: lotes.mapaPathId })
        .from(lotes)
      const clavesLoteUsadas = new Set(lotesPrevios.map((r) => `${r.desarrolloId}:${r.clave.trim().toLowerCase()}`))
      const figurasLoteUsadas = new Set(lotesPrevios.filter((r) => r.mapaPathId).map((r) => `${r.desarrolloId}:${r.mapaPathId!}`))
      const sLot = stat('lote', fuente.lotes.length)
      for (const l of fuente.lotes) {
        if (getId('lote', l.loteid)) {
          sLot.omitidosYaMigrados++
          continue
        }
        const desarrolloId = getId('desarrollo', l.desarrolloid)
        const estado = mapearEstadoLote(l.estatus)
        const pm2 = convertirCentavos(l.preciopormt2)
        const ptotal = convertirCentavos(l.preciolote)
        const supNum = Number(l.superficie)
        const manzana = l.manzana.trim()
        const numero = l.nolote.trim()
        const claveLote = (l.clavelote ?? `${manzana}-${numero}`).trim()
        if (
          !desarrolloId ||
          !estado ||
          !pm2.ok ||
          pm2.centavos <= 0 ||
          !ptotal.ok ||
          ptotal.centavos <= 0 ||
          !Number.isFinite(supNum) ||
          supNum <= 0 ||
          !manzana ||
          !numero ||
          !claveLote
        ) {
          await incidencia('lote', l.loteid, 'cuarentena', 'Desarrollo faltante, estatus inválido o medidas/montos inválidos')
          continue
        }
        const claveUnica = `${desarrolloId}:${claveLote.toLowerCase()}`
        if (clavesLoteUsadas.has(claveUnica)) {
          await incidencia('lote', l.loteid, 'cuarentena', 'Clave de lote duplicada en el desarrollo', { clave: claveLote })
          continue
        }
        clavesLoteUsadas.add(claveUnica)

        let mapaPathId = l.mapaPathId?.trim() || null
        if (mapaPathId) {
          const figUnica = `${desarrolloId}:${mapaPathId}`
          if (figurasLoteUsadas.has(figUnica)) {
            await incidencia('lote', l.loteid, 'advertencia', 'Figura SVG duplicada en origen; lote migrado sin vínculo al plano', { mapaPathId })
            mapaPathId = null
          } else {
            figurasLoteUsadas.add(figUnica)
          }
        }

        if (estado === 'bloqueado') {
          await incidencia('lote', l.loteid, 'advertencia', 'Lote bloqueado migrado sin responsable explícito; pasado a no_disponible')
        }
        const [creado] = await tx
          .insert(lotes)
          .values({
            desarrolloId,
            propietarioId: l.duenioid ? (getId('duenio', l.duenioid) ?? null) : null,
            coto: l.coto,
            manzana,
            numero,
            clave: claveLote,
            tipo: l.tipolote?.trim() || 'Habitacional',
            superficieM2: supNum.toFixed(2),
            precioM2Centavos: pm2.centavos,
            precioCentavos: ptotal.centavos,
            estado: estado === 'bloqueado' ? 'no_disponible' : estado,
            comentariosInternos: l.comentarios,
            mapaPathId,
            createdAt: ahora,
            updatedAt: ahora,
          })
          .returning({ id: lotes.id })
        await setId('lote', l.loteid, creado!.id)
        sLot.migrados++
      }

      // 4. Clientes
      const sCli = stat('cliente', fuente.clientes.length)
      const staffEmails = new Set(fuente.emailsStaff.map((e) => e.trim().toLowerCase()))
      const ventasPorCliente = new Set(fuente.ventas.map((v) => v.clienteid))
      const clientesDb = await tx
        .select({ email: clientes.email, curpIndice: clientes.curpIndice, estado: clientes.estado })
        .from(clientes)
      const emailsUsados = new Set(
        clientesDb.filter((c) => c.estado === 'activo' && c.email).map((c) => c.email!.trim().toLowerCase()),
      )
      const curpsUsados = new Set(
        clientesDb.filter((c) => c.estado !== 'anonimizado' && c.curpIndice).map((c) => c.curpIndice!),
      )

      for (const c of fuente.clientes) {
        if (getId('cliente', c.clienteid)) {
          sCli.omitidosYaMigrados++
          continue
        }
        const emailNorm = c.email?.trim().toLowerCase() || null
        if (emailNorm && staffEmails.has(emailNorm) && !ventasPorCliente.has(c.clienteid)) {
          await incidencia('cliente', c.clienteid, 'cuarentena', 'Cuenta de staff sin ventas excluida (M-04)', { email: emailNorm })
          continue
        }
        if (contieneHtmlSospechoso(c.nombre)) {
          await incidencia('cliente', c.clienteid, 'cuarentena', 'Nombre con caracteres HTML sospechosos (C-08)')
          continue
        }
        let emailFinal = emailNorm
        if (emailNorm && emailsUsados.has(emailNorm)) {
          await incidencia('cliente', c.clienteid, 'advertencia', 'Correo duplicado entre clientes: migrado sin correo para revisión', { email: emailNorm })
          emailFinal = null
        } else if (emailNorm) {
          emailsUsados.add(emailNorm)
        }

        let curpCifrado: string | null = null
        let curpIndice: string | null = null
        if (c.curp?.trim()) {
          try {
            const norm = normalizarCurp(c.curp)
            const ind = p.cifrado.indice(norm)
            if (curpsUsados.has(ind)) {
              await incidencia('cliente', c.clienteid, 'advertencia', 'CURP duplicada entre clientes: migrado sin CURP para revisión')
            } else {
              curpCifrado = p.cifrado.cifrar(norm)
              curpIndice = ind
              curpsUsados.add(ind)
            }
          } catch {
            await incidencia('cliente', c.clienteid, 'advertencia', 'CURP histórica con formato inválido omitida del cifrado')
          }
        }

        let rfcCifrado: string | null = null
        let rfcIndice: string | null = null
        if (c.rfc?.trim()) {
          try {
            const norm = normalizarRfc(c.rfc)
            rfcCifrado = p.cifrado.cifrar(norm)
            rfcIndice = p.cifrado.indice(norm)
          } catch {
            await incidencia('cliente', c.clienteid, 'advertencia', 'RFC histórico con formato inválido omitido del cifrado')
          }
        }

        let claveElectorCifrada: string | null = null
        if (c.claveelector?.trim()) {
          try {
            claveElectorCifrada = p.cifrado.cifrar(normalizarClaveElector(c.claveelector))
          } catch {
            await incidencia('cliente', c.clienteid, 'advertencia', 'Clave de elector histórica inválida omitida')
          }
        }

        const partesNombre = c.nombre.trim().split(/\s+/).filter(Boolean)
        const nombre = partesNombre.length >= 4 ? partesNombre.slice(0, -2).join(' ') : (partesNombre[0] ?? 'SinNombre')
        const apellidoPaterno = partesNombre.length >= 4 ? partesNombre[partesNombre.length - 2]! : (partesNombre[1] ?? '.')
        const apellidoMaterno =
          partesNombre.length >= 4 ? partesNombre[partesNombre.length - 1]! : partesNombre.length === 3 ? partesNombre[2]! : null
        const conyugeLimpio = c.nombreconyuge && contieneHtmlSospechoso(c.nombreconyuge) ? null : c.nombreconyuge

        const [creado] = await tx
          .insert(clientes)
          .values({
            nombre,
            apellidoPaterno,
            apellidoMaterno,
            email: emailFinal,
            telefono: c.telefonocelular,
            telefonoAlt: c.telefono2,
            domicilio: c.calle
              ? {
                  calle: c.calle,
                  numeroExterior: c.numeroExterior,
                  colonia: c.colonia,
                  municipio: c.municipio,
                  estado: c.estado,
                  codigoPostal: c.cp,
                }
              : null,
            estadoCivil: c.estadocivil,
            regimenMatrimonial: c.regimenmatrimonial,
            conyugeNombre: conyugeLimpio,
            curpCifrado,
            curpIndice,
            rfcCifrado,
            rfcIndice,
            claveElectorCifrada,
            createdAt: ahora,
            updatedAt: ahora,
          })
          .returning({ id: clientes.id })
        await setId('cliente', c.clienteid, creado!.id)

        if (c.beneficiarios?.trim()) {
          if (contieneHtmlSospechoso(c.beneficiarios)) {
            await incidencia('cliente', c.clienteid, 'advertencia', 'Beneficiario con caracteres HTML omitido para revisión')
          } else {
            await tx.insert(beneficiarios).values({
              clienteId: creado!.id,
              nombre: c.beneficiarios.trim().slice(0, 160),
              parentesco: 'Migrado (revisar)',
              porcentaje: '100.00',
              createdAt: ahora,
            })
            await incidencia('cliente', c.clienteid, 'advertencia', 'Beneficiario en texto libre migrado al 100% para revisión')
          }
        }
        sCli.migrados++
      }

      // 5. Ventas
      const sVen = stat('venta', fuente.ventas.length)
      const lotesConVentaVigente = new Set(
        (
          await tx
            .select({ loteId: ventas.loteId })
            .from(ventas)
            .where(sql`${ventas.estado} IN ('apartada', 'en_enganche', 'activa', 'liquidada')`)
        ).map((r) => r.loteId),
      )
      const ventaPorSession = new Map<string, number>()

      for (const v of fuente.ventas) {
        const ventaExistenteId = getId('venta', v.ventaid)
        if (ventaExistenteId) {
          const apSes = v.quentli_apartado_session_id?.trim()
          const enSes = v.quentli_enganche_session_id?.trim()
          if (apSes) ventaPorSession.set(apSes, ventaExistenteId)
          if (enSes) ventaPorSession.set(enSes, ventaExistenteId)
          sVen.omitidosYaMigrados++
          continue
        }
        const loteId = getId('lote', v.loteid)
        const clienteId = getId('cliente', v.clienteid)
        const estado = mapearEstadoVenta(v.estatus)
        const precio = convertirCentavos(v.preciolote)
        const enganche = v.enganche !== null ? convertirCentavos(v.enganche) : { ok: true as const, centavos: 0 }
        if (!loteId || !clienteId || !estado || !precio.ok || precio.centavos <= 0 || !enganche.ok || enganche.centavos < 0) {
          await incidencia('venta', v.ventaid, 'cuarentena', 'Referencias o montos inválidos en venta')
          continue
        }
        if (estado !== 'cancelada' && lotesConVentaVigente.has(loteId)) {
          await incidencia('venta', v.ventaid, 'cuarentena', 'Lote ya tiene una venta vigente o liquidada (C-06)', { loteId })
          continue
        }

        const des = fuente.desarrollos.find((d) => d.desarrolloid === fuente.lotes.find((l) => l.loteid === v.loteid)?.desarrolloid)
        const apartado = convertirCentavos(des?.montominimoapartado ?? 2000)
        const apartadoCentavos = apartado.ok && apartado.centavos > 0 ? apartado.centavos : 200_000
        const engancheEfectivo = Math.max(apartadoCentavos, enganche.centavos)
        const fechaPrimera = normalizarFechaIso(v.fechaprimeramensualidad)
        const fechaContrato = normalizarFechaIso(v.fechacontrato) ?? fechaPrimera
        const diasTolerancia = v.dias_tolerancia !== null ? Math.max(0, v.dias_tolerancia) : 0
        const intentabaFormalizar = v.plazo !== null && v.plazo > 0 && fechaPrimera !== null
        const formalizada =
          intentabaFormalizar &&
          v.plazo! >= 1 &&
          v.plazo! <= 360 &&
          Boolean(p.responsableSistemaId) &&
          engancheEfectivo < precio.centavos

        if (intentabaFormalizar && !formalizada) {
          await incidencia(
            'venta',
            v.ventaid,
            'advertencia',
            'Venta migrada sin términos de formalización completos por enganche >= precio, plazo fuera de rango o falta de responsableSistemaId',
          )
        }

        const [creada] = await tx
          .insert(ventas)
          .values({
            loteId,
            clienteId,
            estado,
            origen: 'staff',
            precioListaCentavos: precio.centavos,
            precioCentavos: precio.centavos,
            apartadoCentavos,
            apartadoVenceAt: ahora,
            ...(formalizada
              ? {
                  engancheCentavos: engancheEfectivo,
                  plazoMeses: v.plazo!,
                  fechaPrimeraCuota: fechaPrimera!,
                  diasTolerancia,
                  recargoTarifaCentavos: 15_000,
                  recargoPeriodoDias: 7,
                  fechaContrato: fechaContrato!,
                  formalizadaAt: ahora,
                  formalizadaPor: p.responsableSistemaId!,
                }
              : {}),
            ...(estado === 'cancelada' ? { canceladaAt: ahora, motivoCancelacion: 'Cancelada antes de migración' } : {}),
            createdAt: ahora,
            updatedAt: ahora,
          })
          .returning({ id: ventas.id })

        if (estado !== 'cancelada') lotesConVentaVigente.add(loteId)
        await setId('venta', v.ventaid, creada!.id)
        const apSes = v.quentli_apartado_session_id?.trim()
        const enSes = v.quentli_enganche_session_id?.trim()
        if (apSes) ventaPorSession.set(apSes, creada!.id)
        if (enSes) ventaPorSession.set(enSes, creada!.id)
        sVen.migrados++
      }

      // Reconciliación inventario-ventas: política estricta -> solo personal libera terrenos.
      // Cualquier lote apartado/vendido en origen sin venta vigente o liquidada pasa a `no_disponible`, nunca `disponible`.
      const ventasVigentesDb = await tx
        .select({ loteId: ventas.loteId, estado: ventas.estado })
        .from(ventas)
        .where(sql`${ventas.estado} IN ('apartada', 'en_enganche', 'activa', 'liquidada')`)
      const estadoVentaPorLoteNuevo = new Map(ventasVigentesDb.map((r) => [r.loteId, r.estado]))
      const lotesActuales = await tx.select({ id: lotes.id, estado: lotes.estado }).from(lotes)
      const estadoActualPorLoteNuevo = new Map(lotesActuales.map((r) => [r.id, r.estado]))

      for (const l of fuente.lotes) {
        const loteNuevoId = getId('lote', l.loteid)
        if (!loteNuevoId) continue
        const estLote = estadoActualPorLoteNuevo.get(loteNuevoId)
        const estVenta = estadoVentaPorLoteNuevo.get(loteNuevoId)
        if ((estLote === 'vendido' || estLote === 'apartado') && !estVenta) {
          await tx.update(lotes).set({ estado: 'no_disponible', updatedAt: ahora }).where(eq(lotes.id, loteNuevoId))
          estadoActualPorLoteNuevo.set(loteNuevoId, 'no_disponible')
          await incidencia(
            'lote',
            l.loteid,
            'advertencia',
            'Lote apartado/vendido en origen sin venta vigente o liquidada: movido a no_disponible para revisión de personal',
          )
        } else if (estVenta && (estLote === 'disponible' || estLote === 'no_disponible')) {
          const destino = estVenta === 'apartada' ? 'apartado' : 'vendido'
          await tx.update(lotes).set({ estado: destino, updatedAt: ahora }).where(eq(lotes.id, loteNuevoId))
          estadoActualPorLoteNuevo.set(loteNuevoId, destino)
          await incidencia(
            'lote',
            l.loteid,
            'advertencia',
            `Estado del lote alineado automáticamente a ${destino} por venta vigente migrada`,
          )
        }
      }

      // 6. Cuotas (corrida histórica sin modificar fechas originales A-04)
      const sCor = stat('corridafinanciera', fuente.corridas.length)
      const cuotasExistentes = await tx
        .select({ id: cuotas.id, ventaId: cuotas.ventaId, tipo: cuotas.tipo, numero: cuotas.numero, montoCentavos: cuotas.montoCentavos, estado: cuotas.estado })
        .from(cuotas)
      const cuotasNumeroUsado = new Set(
        cuotasExistentes.filter((c) => c.estado === 'vigente').map((c) => `${c.ventaId}:${c.tipo}:${c.numero}`),
      )
      const cuotaInfoPorId = new Map(cuotasExistentes.map((c) => [c.id, { ventaId: c.ventaId, tipo: c.tipo, montoCentavos: c.montoCentavos }]))
      const cuotasVigentesPorVenta = new Map<
        number,
        { id: number; tipo: (typeof cuotas.$inferSelect)['tipo']; numero: number; montoCentavos: number }[]
      >()
      for (const ce of cuotasExistentes) {
        if (ce.estado !== 'vigente') continue
        const lista = cuotasVigentesPorVenta.get(ce.ventaId) ?? []
        lista.push({ id: ce.id, tipo: ce.tipo, numero: ce.numero, montoCentavos: ce.montoCentavos })
        cuotasVigentesPorVenta.set(ce.ventaId, lista)
      }
      const corridaAVenta = new Map<number, { ventaNuevaId: number; cuotaNuevaId: number }>()

      for (const cf of fuente.corridas) {
        const cuotaExistenteId = getId('corridafinanciera', cf.corridafinancieraid)
        if (cuotaExistenteId) {
          const ventaNuevaId = getId('venta', cf.ventaid)
          if (ventaNuevaId) corridaAVenta.set(cf.corridafinancieraid, { ventaNuevaId, cuotaNuevaId: cuotaExistenteId })
          sCor.omitidosYaMigrados++
          continue
        }
        const ventaId = getId('venta', cf.ventaid)
        const monto = convertirCentavos(cf.mensualidad)
        const fechaVenc = normalizarFechaIso(cf.fecha)
        if (!ventaId || !monto.ok || monto.centavos <= 0 || !fechaVenc || cf.nopago < 0) {
          await incidencia('corridafinanciera', cf.corridafinancieraid, 'cuarentena', 'Venta faltante, fecha o monto de cuota inválido')
          continue
        }
        const esEnganche = cf.nopago === 0
        const tipoCuota = esEnganche ? 'enganche' : 'mensualidad'
        const numeroCuota = esEnganche ? 1 : cf.nopago
        const claveUnica = `${ventaId}:${tipoCuota}:${numeroCuota}`
        if (cuotasNumeroUsado.has(claveUnica)) {
          await incidencia('corridafinanciera', cf.corridafinancieraid, 'cuarentena', 'Número de cuota duplicado para la misma venta')
          continue
        }
        cuotasNumeroUsado.add(claveUnica)

        const [creada] = await tx
          .insert(cuotas)
          .values({
            ventaId,
            tipo: tipoCuota,
            numero: numeroCuota,
            fechaVencimiento: fechaVenc,
            montoCentavos: monto.centavos,
            createdAt: ahora,
          })
          .returning({ id: cuotas.id })
        await setId('corridafinanciera', cf.corridafinancieraid, creada!.id)
        cuotaInfoPorId.set(creada!.id, { ventaId, tipo: tipoCuota, montoCentavos: monto.centavos })
        const listaCuotasVenta = cuotasVigentesPorVenta.get(ventaId) ?? []
        listaCuotasVenta.push({ id: creada!.id, tipo: tipoCuota, numero: numeroCuota, montoCentavos: monto.centavos })
        cuotasVigentesPorVenta.set(ventaId, listaCuotasVenta)
        corridaAVenta.set(cf.corridafinancieraid, { ventaNuevaId: ventaId, cuotaNuevaId: creada!.id })
        sCor.migrados++
      }

      // 7. Cuentas bancarias y cargos extra
      const clabesExistentes = new Set(
        (await tx.select({ clabe: cuentasBancarias.clabe }).from(cuentasBancarias)).map((r) => r.clabe.trim()),
      )
      const sCb = stat('cuentas_bancarias', fuente.cuentasBancarias.length)
      for (const cb of fuente.cuentasBancarias) {
        if (getId('cuentas_bancarias', cb.cuenta_bancaria_id)) {
          sCb.omitidosYaMigrados++
          continue
        }
        const clabeLimpia = cb.clabe.trim()
        if (!/^\d{18}$/.test(clabeLimpia)) {
          await incidencia('cuentas_bancarias', cb.cuenta_bancaria_id, 'cuarentena', 'CLABE inválida (C-10)')
          continue
        }
        if (clabesExistentes.has(clabeLimpia)) {
          await incidencia('cuentas_bancarias', cb.cuenta_bancaria_id, 'cuarentena', 'CLABE duplicada con cuenta bancaria ya registrada (C-10)')
          continue
        }
        clabesExistentes.add(clabeLimpia)
        const [creada] = await tx
          .insert(cuentasBancarias)
          .values({
            nombre: cb.nombre,
            banco: cb.banco,
            clabe: clabeLimpia,
            numeroCuenta: cb.numero_cuenta,
            desarrolloId: cb.desarrolloid ? (getId('desarrollo', cb.desarrolloid) ?? null) : null,
            activa: cb.activa ?? true,
            createdAt: ahora,
            updatedAt: ahora,
          })
          .returning({ id: cuentasBancarias.id })
        await setId('cuentas_bancarias', cb.cuenta_bancaria_id, creada!.id)
        await incidencia('cuentas_bancarias', cb.cuenta_bancaria_id, 'advertencia', 'Verificar cuenta bancaria con finanzas (tabla estuvo expuesta C-10)')
        sCb.migrados++
      }

      const sCe = stat('cargos_extra', fuente.cargosExtra.length)
      for (const ce of fuente.cargosExtra) {
        if (getId('cargos_extra', ce.cargoid)) {
          sCe.omitidosYaMigrados++
          continue
        }
        const loteId = getId('lote', ce.loteid)
        const monto = convertirCentavos(ce.monto)
        const fechaInicio = normalizarFechaIso(ce.fecha)
        const fechaFin = ce.fecha_fin ? normalizarFechaIso(ce.fecha_fin) : null
        if (!loteId || !monto.ok || monto.centavos <= 0 || !fechaInicio || (ce.fecha_fin && !fechaFin) || (fechaFin && fechaFin < fechaInicio)) {
          await incidencia('cargos_extra', ce.cargoid, 'cuarentena', 'Lote, fechas o monto inválido en cargo extra')
          continue
        }
        const [creado] = await tx
          .insert(cargosExtra)
          .values({
            loteId,
            concepto: ce.concepto,
            montoCentavos: monto.centavos,
            fechaInicio,
            fechaFin,
            estado: ce.estatus === 'X' ? 'cancelado' : 'activo',
            createdAt: ahora,
          })
          .returning({ id: cargosExtra.id })
        await setId('cargos_extra', ce.cargoid, creado!.id)
        sCe.migrados++
      }

      // 8. Pagos + aplicaciones (cuarentena para C-01 / C-07 / sobrepago capital)
      const sPag = stat('pagos', fuente.pagos.length)
      const conteoRefVigentes = new Map<string, number>()
      const refsYaEnDb = await tx
        .select({ ref: pagos.referenciaExterna })
        .from(pagos)
        .where(and(eq(pagos.estado, 'vigente'), eq(pagos.origen, 'migracion')))
      const refsEnDbSet = new Set(refsYaEnDb.filter((r) => r.ref).map((r) => r.ref!.trim().toLowerCase()))

      for (const pg of fuente.pagos) {
        if (pg.estatus === 'P') {
          const r = normalizarReferencia(pg.referencia)
          if (r) {
            const k = r.toLowerCase()
            conteoRefVigentes.set(k, (conteoRefVigentes.get(k) ?? 0) + 1)
          }
        }
      }

      const capRows = await tx.execute<{ cuota_id: number; total_centavos: string }>(sql`
        SELECT ap.cuota_id, COALESCE(sum(ap.monto_centavos), 0)::text AS total_centavos
        FROM aplicaciones_pago ap
        INNER JOIN pagos p ON p.id = ap.pago_id
        WHERE ap.cuota_id IS NOT NULL
          AND p.estado = 'vigente'
          AND ap.concepto IN ('apartado', 'enganche', 'capital')
        GROUP BY ap.cuota_id
      `)
      const capitalAplicadoPorCuota = new Map<number, number>(capRows.map((r) => [Number(r.cuota_id), Number(r.total_centavos)]))

      const ordenTipoCuota: Record<(typeof cuotas.$inferSelect)['tipo'], number> = {
        apartado: 0,
        enganche: 1,
        mensualidad: 2,
        convenio: 3,
      }
      for (const lista of cuotasVigentesPorVenta.values()) {
        lista.sort((a, b) => ordenTipoCuota[a.tipo] - ordenTipoCuota[b.tipo] || a.numero - b.numero || a.id - b.id)
      }

      // Procesar primero pagos con corrida explícita y después pagos sueltos por session_id
      // para asignar estos últimos únicamente al capital disponible sin desplazar corridas ligadas.
      const pagosOrdenados = [
        ...fuente.pagos.filter((pg) => pg.corridafinancieraid !== null),
        ...fuente.pagos.filter((pg) => pg.corridafinancieraid === null),
      ]

      for (const pg of pagosOrdenados) {
        if (getId('pagos', pg.pagoid)) {
          sPag.omitidosYaMigrados++
          continue
        }
        const estado = mapearEstadoPago(pg.estatus)
        const formaPago = mapearFormaPago(pg.formapago)
        const monto = convertirCentavos(pg.montopagado)
        const recargo = convertirCentavos(pg.recargo ?? 0)
        const servicios = convertirCentavos(pg.servicios_extra ?? 0)
        const fechaPago = normalizarFechaIso(pg.fechapago)
        if (
          !estado ||
          !formaPago ||
          !fechaPago ||
          !monto.ok ||
          !recargo.ok ||
          !servicios.ok ||
          monto.centavos < 0 ||
          recargo.centavos < 0 ||
          servicios.centavos < 0 ||
          monto.centavos + servicios.centavos <= 0
        ) {
          await incidencia('pagos', pg.pagoid, 'cuarentena', 'Estatus, fecha, forma de pago o montos inválidos')
          continue
        }

        const ref = normalizarReferencia(pg.referencia)
        if (
          estado === 'vigente' &&
          ref &&
          (referenciaSospechosaPasarela(ref) || (conteoRefVigentes.get(ref.toLowerCase()) ?? 0) > 1 || refsEnDbSet.has(ref.toLowerCase()))
        ) {
          await incidencia('pagos', pg.pagoid, 'cuarentena', 'Referencia de pago sospechosa (#, /, .. o repetida — C-01)', { referencia: ref })
          continue
        }

        let ventaNuevaId: number
        let cuotaNuevaId: number | null = null
        if (pg.corridafinancieraid) {
          const rel = corridaAVenta.get(pg.corridafinancieraid)
          if (!rel) {
            await incidencia('pagos', pg.pagoid, 'cuarentena', 'Corrida financiera no encontrada o en cuarentena')
            continue
          }
          ventaNuevaId = rel.ventaNuevaId
          cuotaNuevaId = rel.cuotaNuevaId
        } else {
          // C-07: nunca buscar "Venta N" en comentario; solo coincidencia exacta por session_id.
          const porSes = ref ? (ventaPorSession.get(ref) ?? null) : null
          if (!porSes) {
            await incidencia('pagos', pg.pagoid, 'cuarentena', 'Pago suelto sin corrida ni coincidencia exacta en sesión Quentli (C-07)')
            continue
          }
          ventaNuevaId = porSes
        }

        const recApp = Math.min(recargo.centavos, monto.centavos)
        const capApp = monto.centavos - recApp
        if (estado === 'vigente' && cuotaNuevaId !== null && capApp > 0) {
          const infoCuota = cuotaInfoPorId.get(cuotaNuevaId)
          const previo = capitalAplicadoPorCuota.get(cuotaNuevaId) ?? 0
          if (infoCuota && previo + capApp > infoCuota.montoCentavos) {
            await incidencia('pagos', pg.pagoid, 'cuarentena', 'Pago supera el capital programado de la cuota (sobrepago heredado)', {
              cuotaNuevaId,
              programadoCentavos: infoCuota.montoCentavos,
              acumuladoPrevioCentavos: previo,
              intentoCentavos: capApp,
            })
            continue
          }
        }

        const [ventaRow] = await tx.select({ clienteId: ventas.clienteId }).from(ventas).where(eq(ventas.id, ventaNuevaId))
        const totalCentavos = monto.centavos + servicios.centavos

        const [creado] = await tx
          .insert(pagos)
          .values({
            ventaId: ventaNuevaId,
            clienteId: ventaRow!.clienteId,
            fechaPago,
            montoCentavos: totalCentavos,
            formaPago,
            origen: 'migracion',
            llaveIdempotencia: `migracion:${pg.pagoid}`,
            referenciaExterna: ref,
            notas: pg.comentario,
            estado,
            ...(estado === 'cancelado' ? { canceladoAt: ahora, canceladoMotivo: 'Cancelado antes de migración' } : {}),
            createdAt: ahora,
          })
          .returning({ id: pagos.id })

        const apps: (typeof aplicacionesPago.$inferInsert)[] = []
        const capitalPorAsignar: { cuotaId: number; montoCentavos: number }[] = []

        if (cuotaNuevaId !== null || estado !== 'vigente') {
          if (recApp > 0) apps.push({ pagoId: creado!.id, cuotaId: cuotaNuevaId, concepto: 'recargo', montoCentavos: recApp, createdAt: ahora })
          if (capApp > 0) {
            const infoCuota = cuotaNuevaId ? cuotaInfoPorId.get(cuotaNuevaId) : undefined
            const conceptoCap =
              infoCuota?.tipo === 'apartado' ? 'apartado' : infoCuota?.tipo === 'enganche' ? 'enganche' : 'capital'
            apps.push({ pagoId: creado!.id, cuotaId: cuotaNuevaId, concepto: conceptoCap, montoCentavos: capApp, createdAt: ahora })
            if (estado === 'vigente' && cuotaNuevaId !== null) {
              capitalPorAsignar.push({ cuotaId: cuotaNuevaId, montoCentavos: capApp })
            }
          }
        } else {
          // Pago vigente ligado por session_id sin corrida explícita: asignar contra cuotas con capital disponible
          // para que efectivamente reduzca el saldo calculado en obtenerEstadoCuentaVenta.
          const cuotasVenta = cuotasVigentesPorVenta.get(ventaNuevaId) ?? []
          let restanteCap = capApp
          let primeraCuotaAsignada: number | null = null
          for (const c of cuotasVenta) {
            if (restanteCap <= 0) break
            const previo = capitalAplicadoPorCuota.get(c.id) ?? 0
            const disponible = Math.max(0, c.montoCentavos - previo)
            if (disponible <= 0) continue
            const tomar = Math.min(restanteCap, disponible)
            const conceptoCap = c.tipo === 'apartado' ? 'apartado' : c.tipo === 'enganche' ? 'enganche' : 'capital'
            apps.push({ pagoId: creado!.id, cuotaId: c.id, concepto: conceptoCap, montoCentavos: tomar, createdAt: ahora })
            capitalPorAsignar.push({ cuotaId: c.id, montoCentavos: tomar })
            primeraCuotaAsignada ??= c.id
            restanteCap -= tomar
          }
          if (recApp > 0) {
            apps.push({
              pagoId: creado!.id,
              cuotaId: primeraCuotaAsignada ?? cuotasVenta[0]?.id ?? null,
              concepto: 'recargo',
              montoCentavos: recApp,
              createdAt: ahora,
            })
          }
          if (restanteCap > 0) {
            apps.push({ pagoId: creado!.id, cuotaId: null, concepto: 'capital', montoCentavos: restanteCap, createdAt: ahora })
            await incidencia(
              'pagos',
              pg.pagoid,
              'advertencia',
              'Pago por session_id excede el capital disponible en las cuotas vigentes; el remanente quedó sin cuota para revisión manual',
              { ventaNuevaId, remanenteCentavos: restanteCap },
            )
          }
        }

        if (servicios.centavos > 0) apps.push({ pagoId: creado!.id, cuotaId: null, concepto: 'servicios', montoCentavos: servicios.centavos, createdAt: ahora })

        await tx.insert(aplicacionesPago).values(apps)
        for (const asig of capitalPorAsignar) {
          capitalAplicadoPorCuota.set(asig.cuotaId, (capitalAplicadoPorCuota.get(asig.cuotaId) ?? 0) + asig.montoCentavos)
        }
        if (estado === 'vigente' && ref) refsEnDbSet.add(ref.toLowerCase())
        await setId('pagos', pg.pagoid, creado!.id)
        sPag.migrados++
      }

      // 9. Convenios, devoluciones y traspasos
      const sConv = stat('convenios', fuente.convenios.length)
      for (const cv of fuente.convenios) {
        if (getId('convenios', cv.convenioid)) {
          sConv.omitidosYaMigrados++
          continue
        }
        const ventaId = getId('venta', cv.ventaid)
        const est = mapearEstadoConvenio(cv.estatus)
        const deuda = convertirCentavos(cv.deuda_mensualidades)
        const recO = convertirCentavos(cv.recargo_original)
        const recA = convertirCentavos(cv.recargo_acordado)
        const men = convertirCentavos(cv.monto_convenio_mensual)
        const fechaInicio = normalizarFechaIso(cv.fecha)
        const fechaFinEstimada = normalizarFechaIso(cv.fecha_fin_estimada)
        if (
          !ventaId ||
          !est ||
          !fechaInicio ||
          !fechaFinEstimada ||
          cv.meses_convenio < 1 ||
          cv.meses_convenio > 60 ||
          !deuda.ok ||
          deuda.centavos <= 0 ||
          !recO.ok ||
          recO.centavos < 0 ||
          !recA.ok ||
          recA.centavos < 0 ||
          !men.ok ||
          men.centavos <= 0 ||
          !p.responsableSistemaId
        ) {
          await incidencia('convenios', cv.convenioid, 'cuarentena', 'Datos, fechas, plazos o responsable faltante en convenio')
          continue
        }
        const recAcordadoFinal = Math.min(recA.centavos, recO.centavos)
        if (recA.centavos > recO.centavos) {
          await incidencia('convenios', cv.convenioid, 'advertencia', 'recargo_acordado mayor a recargo_original en origen; acotado a recargo_original')
        }
        const [creado] = await tx
          .insert(convenios)
          .values({
            ventaId,
            estado: est.estado,
            fechaInicio,
            meses: cv.meses_convenio,
            deudaCuotasCentavos: deuda.centavos,
            recargoOriginalCentavos: recO.centavos,
            recargoAcordadoCentavos: recAcordadoFinal,
            montoMensualCentavos: men.centavos,
            fechaFinEstimada,
            motivo: cv.motivo,
            autorizadoPor: p.responsableSistemaId,
            ...(est.estado === 'cancelado' ? { canceladoAt: ahora, canceladoMotivo: 'Cancelado antes de migración' } : {}),
            createdAt: ahora,
            updatedAt: ahora,
          })
          .returning({ id: convenios.id })
        await setId('convenios', cv.convenioid, creado!.id)
        if (est.requiereRevision) {
          await incidencia('convenios', cv.convenioid, 'advertencia', 'Convenio estatus X: revisar si fue incumplido o cancelado (A-16)')
        }
        sConv.migrados++
      }

      const ventasConDevolucion = new Set((await tx.select({ ventaId: devoluciones.ventaId }).from(devoluciones)).map((r) => r.ventaId))
      const sDev = stat('devoluciones', fuente.devoluciones.length)
      for (const dv of fuente.devoluciones) {
        if (getId('devoluciones', dv.devolucionid)) {
          sDev.omitidosYaMigrados++
          continue
        }
        const ventaId = getId('venta', dv.ventaid)
        const monto = convertirCentavos(dv.monto_total)
        if (!ventaId || !monto.ok || monto.centavos <= 0 || !p.responsableSistemaId) {
          await incidencia('devoluciones', dv.devolucionid, 'cuarentena', 'Datos inválidos en devolución')
          continue
        }
        if (ventasConDevolucion.has(ventaId)) {
          await incidencia('devoluciones', dv.devolucionid, 'cuarentena', 'Ya existe una devolución registrada para la venta')
          continue
        }
        ventasConDevolucion.add(ventaId)
        const estadoDev = mapearEstadoDevolucion(dv.estatus)
        const [creada] = await tx
          .insert(devoluciones)
          .values({
            ventaId,
            montoTotalCentavos: monto.centavos,
            reglaAplicada: 'v1: migrada desde historial previo',
            estado: estadoDev.estado,
            motivo: dv.motivo,
            autorizadoPor: p.responsableSistemaId,
            createdAt: ahora,
            updatedAt: ahora,
          })
          .returning({ id: devoluciones.id })
        await setId('devoluciones', dv.devolucionid, creada!.id)
        if (estadoDev.requiereRevision) {
          await incidencia('devoluciones', dv.devolucionid, 'advertencia', 'Estatus de devolución heredado desconocido; cargada como pendiente')
        }
        sDev.migrados++
      }

      const sTras = stat('traspasos', fuente.traspasos.length)
      for (const tr of fuente.traspasos) {
        if (getId('traspasos', tr.traspasoid)) {
          sTras.omitidosYaMigrados++
          continue
        }
        const ventaId = getId('venta', tr.ventaid)
        const antId = getId('cliente', tr.clienteid_anterior)
        const nvoId = getId('cliente', tr.clienteid_nuevo)
        const fecha = normalizarFechaIso(tr.fecha)
        if (!ventaId || !antId || !nvoId || antId === nvoId || !fecha || !p.responsableSistemaId) {
          await incidencia('traspasos', tr.traspasoid, 'cuarentena', 'Titulares, fecha o venta faltante en traspaso')
          continue
        }
        const [creado] = await tx
          .insert(traspasos)
          .values({
            ventaId,
            clienteAnteriorId: antId,
            clienteNuevoId: nvoId,
            fecha,
            notas: tr.notas ?? 'Migrado del sistema anterior',
            registradoPor: p.responsableSistemaId,
            createdAt: ahora,
          })
          .returning({ id: traspasos.id })
        await setId('traspasos', tr.traspasoid, creado!.id)
        sTras.migrados++
      }

      const validacion = await validarMigracionEnTx(tx, fuente, p.corridaId)
      const resultado: ResultadoMigracion = {
        corridaId: p.corridaId,
        simulado: simular,
        tablas: [...reportes.values()],
        validacion,
      }
      if (simular) {
        await tx.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`)
        throw new RollbackSimulacion(resultado)
      }
      return resultado
    })
  } catch (err) {
    if (err instanceof RollbackSimulacion) {
      return err.resultado
    }
    throw err
  }
}

/**
 * Ejecuta la validación post-migración de cuadre contable e integridad referencial
 * sobre una base de datos ya migrada.
 */
export async function validarMigracion(
  db: Executor,
  fuente: FuenteSistemaViejo,
  corridaId?: string,
): Promise<ReporteValidacionMigracion> {
  return validarMigracionEnTx(db, fuente, corridaId)
}

async function validarMigracionEnTx(tx: Executor, fuente: FuenteSistemaViejo, _corridaId?: string): Promise<ReporteValidacionMigracion> {
  const cuarentenaPagos = new Set(
    (
      await tx
        .select({ idViejo: migracionIncidencias.idViejo })
        .from(migracionIncidencias)
        .where(and(eq(migracionIncidencias.tabla, 'pagos'), eq(migracionIncidencias.severidad, 'cuarentena'), eq(migracionIncidencias.resuelta, false)))
    ).map((r) => Number(r.idViejo)),
  )

  const corridaAVenta = new Map(fuente.corridas.map((c) => [c.corridafinancieraid, c.ventaid]))
  const sessionAVenta = new Map<string, number>()
  for (const v of fuente.ventas) {
    const apSes = v.quentli_apartado_session_id?.trim()
    const enSes = v.quentli_enganche_session_id?.trim()
    if (apSes) sessionAVenta.set(apSes, v.ventaid)
    if (enSes) sessionAVenta.set(enSes, v.ventaid)
  }
  const esperadoPorVenta = new Map<number, number>()
  for (const pg of fuente.pagos) {
    if (pg.estatus !== 'P' || cuarentenaPagos.has(pg.pagoid)) continue
    const ref = normalizarReferencia(pg.referencia)
    const ventaid = pg.corridafinancieraid
      ? corridaAVenta.get(pg.corridafinancieraid)
      : ref
        ? sessionAVenta.get(ref)
        : undefined
    if (!ventaid) continue
    const m = convertirCentavos(pg.montopagado)
    const s = convertirCentavos(pg.servicios_extra ?? 0)
    if (m.ok && s.ok && m.centavos >= 0 && s.centavos >= 0) {
      esperadoPorVenta.set(ventaid, (esperadoPorVenta.get(ventaid) ?? 0) + m.centavos + s.centavos)
    }
  }

  const filasNuevas = await tx.execute<{ id_viejo: string; pagado_centavos: string }>(sql`
    SELECT m.id_viejo, COALESCE(sum(p.monto_centavos), 0)::text AS pagado_centavos
    FROM pagos p
    JOIN migracion_ids m ON m.tabla = 'venta' AND m.id_nuevo = p.venta_id
    WHERE p.estado = 'vigente' AND p.origen = 'migracion'
    GROUP BY m.id_viejo
  `)
  const realPorVenta = new Map(filasNuevas.map((f) => [Number(f.id_viejo), Number(f.pagado_centavos)]))
  const todasVentas = new Set([...esperadoPorVenta.keys(), ...realPorVenta.keys()])
  const diferenciasPorVenta: ReporteValidacionMigracion['diferenciasPorVenta'] = []
  for (const vid of todasVentas) {
    const v = esperadoPorVenta.get(vid) ?? 0
    const n = realPorVenta.get(vid) ?? 0
    if (v !== n) diferenciasPorVenta.push({ ventaid: vid, viejoCentavos: v, nuevoCentavos: n })
  }

  const descuadrados = await tx.execute<{ id: number }>(sql`
    SELECT p.id FROM pagos p JOIN aplicaciones_pago a ON a.pago_id = p.id
    GROUP BY p.id, p.monto_centavos HAVING sum(a.monto_centavos) <> p.monto_centavos
  `)
  const lotesSinVenta = await tx.execute<{ id: number }>(sql`
    SELECT l.id FROM lotes l WHERE l.estado = 'vendido'
    AND NOT EXISTS (SELECT 1 FROM ventas v WHERE v.lote_id = l.id AND v.estado IN ('apartada', 'en_enganche', 'activa', 'liquidada'))
  `)
  const ventasSinCuotas = await tx.execute<{ id: number }>(sql`
    SELECT v.id FROM ventas v WHERE v.estado = 'activa'
    AND NOT EXISTS (SELECT 1 FROM cuotas c WHERE c.venta_id = v.id AND c.tipo = 'mensualidad')
  `)

  return {
    cuadraAlCentavo: diferenciasPorVenta.length === 0 && descuadrados.length === 0,
    diferenciasPorVenta,
    pagosDescuadrados: descuadrados.length,
    lotesVendidosSinVenta: lotesSinVenta.length,
    ventasActivasSinCuotas: ventasSinCuotas.length,
  }
}
