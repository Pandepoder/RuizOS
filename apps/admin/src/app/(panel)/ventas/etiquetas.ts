import type { EstadoVenta } from '@ruiz/dominio'

export const ETIQUETA_ESTADO_VENTA: Record<EstadoVenta, string> = {
  apartada: 'Apartada',
  en_enganche: 'En enganche',
  activa: 'Activa',
  liquidada: 'Liquidada',
  cancelada: 'Cancelada',
}

export const ETIQUETA_TIPO_CUOTA = { apartado: 'Apartado', enganche: 'Enganche', mensualidad: 'Mensualidad', convenio: 'Convenio' } as const

const fechaLarga = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' })

/** Una fecha de calendario ("2027-01-31") se muestra tal cual, sin moverla de día por la zona horaria. */
export function formatearFecha(fecha: string): string {
  return fechaLarga.format(new Date(`${fecha}T00:00:00Z`))
}
