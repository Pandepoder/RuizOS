/**
 * @module @ruiz/migracion/tipos
 * Interfaces estructurales que describen el snapshot extraído de la base de datos heredada.
 */
export interface DesarrolloViejo {
  desarrolloid: number
  clavedesarrollo: string
  nombre: string
  descripcion: string | null
  estatus: string | null
  montominimoapartado: string | number | null
  enganche: string | number | null
  ubicacion: string | null
}

export interface DuenioViejo {
  duenioid: number
  nombre: string
  contacto: string | null
}

export interface LoteViejo {
  loteid: number
  desarrolloid: number
  duenioid: number | null
  coto: string | null
  manzana: string
  nolote: string
  clavelote: string | null
  tipolote: string | null
  superficie: string | number
  preciopormt2: string | number
  preciolote: string | number
  estatus: string | null
  comentarios: string | null
  mapaPathId: string | null
}

export interface ClienteViejo {
  clienteid: number
  nombre: string
  email: string | null
  telefonocelular: string | null
  telefono2: string | null
  calle: string | null
  numeroExterior: string | null
  colonia: string | null
  municipio: string | null
  estado: string | null
  cp: string | null
  estadocivil: string | null
  regimenmatrimonial: string | null
  nombreconyuge: string | null
  beneficiarios: string | null
  curp: string | null
  rfc: string | null
  claveelector: string | null
}

export interface VentaVieja {
  ventaid: number
  loteid: number
  clienteid: number
  estatus: string | null
  preciolote: string | number
  enganche: string | number | null
  plazo: number | null
  fechaprimeramensualidad: string | null
  fechacontrato: string | null
  vendedor: string | null
  dias_tolerancia: number | null
  quentli_apartado_session_id: string | null
  quentli_enganche_session_id: string | null
}

export interface CorridaVieja {
  corridafinancieraid: number
  ventaid: number
  nopago: number
  fecha: string
  mensualidad: string | number
}

export interface PagoViejo {
  pagoid: number
  corridafinancieraid: number | null
  fechapago: string
  montopagado: string | number
  recargo: string | number | null
  servicios_extra: string | number | null
  formapago: number | string | null
  estatus: string | null
  referencia: string | null
  comentario: string | null
}

export interface CargoExtraViejo {
  cargoid: number
  loteid: number
  concepto: string
  monto: string | number
  fecha: string
  fecha_fin: string | null
  estatus: string | null
}

export interface CuentaBancariaVieja {
  cuenta_bancaria_id: number
  nombre: string
  banco: string
  clabe: string
  numero_cuenta: string | null
  desarrolloid: number | null
  activa: boolean | null
}

export interface ConvenioViejo {
  convenioid: number
  ventaid: number
  fecha: string
  motivo: string
  estatus: string | null
  recargo_original: string | number
  recargo_acordado: string | number
  meses_convenio: number
  deuda_mensualidades: string | number
  monto_convenio_mensual: string | number
  fecha_fin_estimada: string
}

export interface DevolucionVieja {
  devolucionid: number
  ventaid: number
  monto_total: string | number
  motivo: string
  estatus: string | null
}

export interface TraspasoViejo {
  traspasoid: number
  ventaid: number
  clienteid_anterior: number
  clienteid_nuevo: number
  fecha: string
  notas: string | null
}

export interface FuenteSistemaViejo {
  desarrollos: DesarrolloViejo[]
  duenios: DuenioViejo[]
  lotes: LoteViejo[]
  clientes: ClienteViejo[]
  emailsStaff: string[]
  ventas: VentaVieja[]
  corridas: CorridaVieja[]
  pagos: PagoViejo[]
  cargosExtra: CargoExtraViejo[]
  cuentasBancarias: CuentaBancariaVieja[]
  convenios: ConvenioViejo[]
  devoluciones: DevolucionVieja[]
  traspasos: TraspasoViejo[]
}
