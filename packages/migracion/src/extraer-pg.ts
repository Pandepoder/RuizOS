/**
 * @module @ruiz/migracion/extraer-pg
 * Conector de extracción en modo estrictamente solo lectura sobre la base heredada.
 */
import 'server-only'
import postgres from 'postgres'
import type { FuenteSistemaViejo } from './tipos'

/**
 * Extrae datos en modo SOLO LECTURA desde un dump restaurado o réplica del sistema actual.
 * Usa transacción explícita `READ ONLY` + `REPEATABLE READ` para asegurar snapshot consistente
 * y evitar cualquier mutación en la base origen (principio 1 de migracion-datos-ruiz).
 */
export async function extraerFuenteDesdePostgres(urlOrigenSoloLectura: string): Promise<FuenteSistemaViejo> {
  const sql = postgres(urlOrigenSoloLectura, { max: 2, onnotice: () => {} })
  try {
    return await sql.begin('READ ONLY ISOLATION LEVEL REPEATABLE READ', async (tx) => {
      const [
        desarrollos,
        duenios,
        lotes,
        clientes,
        emailsStaffRows,
        ventas,
        corridas,
        pagos,
        cargosExtra,
        cuentasBancarias,
        convenios,
        devoluciones,
        traspasos,
      ] = await Promise.all([
        tx`SELECT desarrolloid, clavedesarrollo, nombre, descripcion, estatus, montominimoapartado, enganche, ubicacion FROM desarrollo ORDER BY desarrolloid`,
        tx`SELECT duenioid, nombre, contacto FROM duenio ORDER BY duenioid`,
        tx`SELECT l.loteid, l.desarrolloid, l.duenioid, l.coto, l.manzana, l.nolote, l.clavelote, l.tipolote, l.superficie, l.preciopormt2, l.preciolote, l.estatus, l.comentarios, lm.path_id AS "mapaPathId" FROM lote l LEFT JOIN LATERAL (SELECT path_id FROM lote_mapa WHERE lote_id = l.loteid ORDER BY path_id ASC LIMIT 1) lm ON true ORDER BY l.loteid`,
        tx`SELECT clienteid, nombre, email, telefonocelular, telefono2, calle, numeroexterior AS "numeroExterior", colonia, municipio, estado, cp, estadocivil, regimenmatrimonial, nombreconyuge, beneficiarios, curp, rfc, claveelector FROM cliente ORDER BY clienteid`,
        tx`SELECT DISTINCT lower(u.email) AS email FROM user_roles ur JOIN auth.users u ON u.id = ur.user_id WHERE u.email IS NOT NULL`.catch(() => [] as { email: string }[]),
        tx`SELECT ventaid, loteid, clienteid, estatus, preciolote, enganche, plazo, fechaprimeramensualidad::text, fechacontrato::text, vendedor, dias_tolerancia, quentli_apartado_session_id, quentli_enganche_session_id FROM venta ORDER BY ventaid`,
        tx`SELECT corridafinancieraid, ventaid, nopago, fecha::text, mensualidad FROM corridafinanciera ORDER BY corridafinancieraid`,
        tx`SELECT pagoid, corridafinancieraid, fechapago::text, montopagado, recargo, servicios_extra, formapago, estatus, referencia, comentario FROM pagos ORDER BY pagoid`,
        tx`SELECT cargoid, loteid, concepto, monto, fecha::text, NULL::text AS fecha_fin, estatus FROM cargos_extra ORDER BY cargoid`,
        tx`SELECT cuenta_bancaria_id, nombre, banco, clabe, numero_cuenta, desarrolloid, activa FROM cuentas_bancarias ORDER BY cuenta_bancaria_id`,
        tx`SELECT convenioid, ventaid, fecha::text, motivo, estatus, recargo_original, recargo_acordado, meses_convenio, deuda_mensualidades, monto_convenio_mensual, fecha_fin_estimada::text FROM convenios ORDER BY convenioid`,
        tx`SELECT devolucionid, ventaid, monto_total, motivo, estatus FROM devoluciones ORDER BY devolucionid`,
        tx`SELECT traspasoid, ventaid, clienteid_anterior, clienteid_nuevo, fecha::text, notas FROM traspasos ORDER BY traspasoid`,
      ])

      return {
        desarrollos: desarrollos as unknown as FuenteSistemaViejo['desarrollos'],
        duenios: duenios as unknown as FuenteSistemaViejo['duenios'],
        lotes: lotes as unknown as FuenteSistemaViejo['lotes'],
        clientes: clientes as unknown as FuenteSistemaViejo['clientes'],
        emailsStaff: (emailsStaffRows as unknown as { email: string }[]).map((r) => r.email),
        ventas: ventas as unknown as FuenteSistemaViejo['ventas'],
        corridas: corridas as unknown as FuenteSistemaViejo['corridas'],
        pagos: pagos as unknown as FuenteSistemaViejo['pagos'],
        cargosExtra: cargosExtra as unknown as FuenteSistemaViejo['cargosExtra'],
        cuentasBancarias: cuentasBancarias as unknown as FuenteSistemaViejo['cuentasBancarias'],
        convenios: convenios as unknown as FuenteSistemaViejo['convenios'],
        devoluciones: devoluciones as unknown as FuenteSistemaViejo['devoluciones'],
        traspasos: traspasos as unknown as FuenteSistemaViejo['traspasos'],
      }
    })
  } finally {
    await sql.end()
  }
}
