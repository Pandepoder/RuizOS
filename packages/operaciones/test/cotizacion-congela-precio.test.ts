/**
 * F-20 (docs/hallazgos-revision-independiente-2026-11.md): convertir una cotización en apartado creaba
 * la venta con el precio ACTUAL del lote y sin el descuento cotizado. Al formalizar, el descuento
 * volvía a 0 si quien formalizaba no lo capturaba otra vez (y solo el admin puede capturarlo).
 *
 * Decisión D3 (29 nov 2026): una cotización vigente congela el precio de lista y el descuento; la
 * venta respeta lo que dice el PDF de la cotización.
 */
import { esquema } from '@ruiz/db'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { convertirCotizacionEnApartado, crearCotizacion, formalizarVenta } from '../src'
import { contexto, crearDesarrolloDePrueba, crearLoteDePrueba, crearStaffDePrueba, usarBase } from './apoyo'

const { db } = usarBase()
const { lotes, ventas } = esquema

/**
 * El admin cotiza un lote de $500,000 con $25,000 de descuento (precio final $475,000) y, dentro de
 * la vigencia, el precio por m² sube a $5,500 (el lote pasa a $550,000). Luego se convierte en apartado.
 */
async function cotizacionConDescuentoYPrecioQueSube() {
  const admin = await crearStaffDePrueba(db, 'admin')
  const contratos = await crearStaffDePrueba(db, 'contratos')
  const des = await crearDesarrolloDePrueba(db, admin, { montoApartado: '2,000.00', engancheMinimo: '15,000.00' })
  const lote = await crearLoteDePrueba(db, admin, des.id, { superficie: '100.00', precioM2: '5,000.00' })
  const cot = await crearCotizacion(contexto(db, admin), {
    loteId: lote.id,
    enganche: '95,000.00',
    plazoMeses: 12,
    descuento: '25,000.00',
    nombreCliente: 'Rosa',
    apellidoPaternoCliente: 'Cotizada',
    telefonoCliente: '33 4444 5555',
  })
  await db.update(lotes).set({ precioM2Centavos: 550_000, precioCentavos: 55_000_000 }).where(eq(lotes.id, lote.id))
  const conv = await convertirCotizacionEnApartado(contexto(db, admin), { cotizacionId: cot.id })
  return { admin, contratos, cot, ventaId: conv.venta.id }
}

async function venta(id: number) {
  const [v] = await db.select().from(ventas).where(eq(ventas.id, id))
  return v!
}

describe('F-20: la cotización congela precio y descuento (D3)', () => {
  it('al convertir, la venta conserva el precio de lista y el descuento cotizados aunque el lote haya subido', async () => {
    const { admin, cot, ventaId } = await cotizacionConDescuentoYPrecioQueSube()
    const v = await venta(ventaId)
    expect(v).toMatchObject({
      precioListaCentavos: 50_000_000,
      descuentoCentavos: 2_500_000,
      precioCentavos: 47_500_000,
      descuentoAutorizadoPor: admin.usuarioId,
    })
    expect(v.descuentoMotivo).toContain(`#${cot.id}`)
  })

  it('al formalizar, quien no puede autorizar descuentos conserva el de la cotización y el contrato queda en $475,000', async () => {
    const { admin, contratos, ventaId } = await cotizacionConDescuentoYPrecioQueSube()
    const r = await formalizarVenta(contexto(db, contratos), { ventaId, enganche: '95,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-15' })
    expect(r.plan.precio).toBe(47_500_000)
    expect(await venta(ventaId)).toMatchObject({ precioCentavos: 47_500_000, descuentoCentavos: 2_500_000, descuentoAutorizadoPor: admin.usuarioId })
  })

  it('cambiar o quitar el descuento cotizado al formalizar sigue requiriendo autorización', async () => {
    const { admin, contratos, ventaId } = await cotizacionConDescuentoYPrecioQueSube()
    const base = { ventaId, enganche: '95,000.00', plazoMeses: 12, fechaPrimeraCuota: '2026-12-15' }
    await expect(formalizarVenta(contexto(db, contratos), { ...base, descuento: '0' })).rejects.toMatchObject({ name: 'ErrorDePermiso' })
    await expect(formalizarVenta(contexto(db, contratos), { ...base, descuento: '10,000.00', descuentoMotivo: 'Otro descuento' })).rejects.toMatchObject({
      name: 'ErrorDePermiso',
    })

    const r = await formalizarVenta(contexto(db, admin), { ...base, descuento: '30,000.00', descuentoMotivo: 'Ajuste autorizado por dirección' })
    expect(r.plan.precio).toBe(47_000_000)
    expect(await venta(ventaId)).toMatchObject({ descuentoCentavos: 3_000_000, descuentoMotivo: 'Ajuste autorizado por dirección', descuentoAutorizadoPor: admin.usuarioId })
  })
})
