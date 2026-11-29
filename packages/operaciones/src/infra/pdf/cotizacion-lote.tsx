/**
 * @module @ruiz/operaciones/infra/pdf/cotizacion-lote
 * Plantilla React-PDF para emitir en servidor cotizaciones formales de lotes con
 * desglose financiero al centavo, calendario ilustrativo y sello digital HMAC (`C-08`).
 */

import 'server-only'
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import { type Centavos, formatearMxn } from '@ruiz/dominio'

const estilos = StyleSheet.create({
  pagina: { padding: 34, fontSize: 9.5, fontFamily: 'Helvetica', color: '#1f2937' },
  encabezado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 2,
    borderBottomColor: '#292c36',
    paddingBottom: 10,
    marginBottom: 14,
  },
  marca: { fontSize: 15, fontWeight: 'bold', color: '#292c36' },
  sub: { fontSize: 8, color: '#5c5c5c', marginTop: 2 },
  tituloDerecha: { textAlign: 'right' },
  folio: { fontSize: 12, fontWeight: 'bold', color: '#292c36' },
  resumenGrid: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  kpi: { flex: 1, borderWidth: 1, borderColor: '#e2e8f0', padding: 8, backgroundColor: '#f8fafc' },
  kpiLabel: { fontSize: 7.5, color: '#5c5c5c', textTransform: 'uppercase' },
  kpiVal: { fontSize: 10.5, fontWeight: 'bold', color: '#000000', marginTop: 3 },
  seccion: { marginTop: 12, marginBottom: 6, fontSize: 10.5, fontWeight: 'bold', color: '#292c36' },
  filaDato: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#e5e7eb', paddingVertical: 3.5 },
  etiqueta: { width: '34%', color: '#5c5c5c' },
  valor: { width: '66%', fontWeight: 'bold' },
  tablaHeader: {
    flexDirection: 'row',
    backgroundColor: '#292c36',
    color: '#ffffff',
    paddingHorizontal: 6,
    paddingVertical: 5,
    fontWeight: 'bold',
    fontSize: 8,
  },
  tablaFila: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#e5e7eb', paddingHorizontal: 6, paddingVertical: 4, fontSize: 8.5 },
  colNum: { width: '16%' },
  colConcepto: { width: '36%' },
  colFecha: { width: '24%' },
  colMonto: { width: '24%', textAlign: 'right', fontWeight: 'bold' },
  nota: { marginTop: 8, padding: 8, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0', fontSize: 8.5, color: '#374151' },
  pie: { marginTop: 16, fontSize: 7.5, color: '#5c5c5c', borderTopWidth: 1, borderTopColor: '#e5e7eb', paddingTop: 8 },
})

export interface DatosCotizacionPdf {
  cotizacionId: number
  fechaEmision: string
  vigenciaHasta: string
  estadoEtiqueta: string
  desarrolloNombre: string
  loteClave: string
  manzana: string
  numero: string
  superficieM2: string
  precioM2Centavos: Centavos
  precioListaCentavos: Centavos
  descuentoCentavos: Centavos
  precioFinalCentavos: Centavos
  apartadoCentavos: Centavos
  engancheCentavos: Centavos
  complementoEngancheCentavos: Centavos
  saldoFinanciadoCentavos: Centavos
  plazoMeses: number
  mensualidadBaseCentavos: Centavos
  ultimaMensualidadCentavos: Centavos
  fechaPrimeraCuota: string
  clienteNombre: string
  clienteTelefono: string
  clienteEmail: string | null
  asesorNombre: string
  notas: string | null
  primerasMensualidades: { numero: number; fechaVencimiento: string; montoCentavos: Centavos }[]
  contacto: { telefono: string; email: string }
  marca?: { nombreComercial: string; razonSocial: string }
  selloDigital: string
  marcaCustodia?: string
}

/**
 * Genera el documento PDF oficial de cotización de lote en el servidor usando React-PDF,
 * sin metadatos personales ni HTML interpretado (`C-08`).
 */
export async function generarPdfCotizacionLote(d: DatosCotizacionPdf): Promise<Uint8Array> {
  const nombreComercial = d.marca?.nombreComercial ?? 'Ruiz Inmobiliaria'
  const razonSocial = d.marca?.razonSocial ?? 'OTRU ASOCIADOS S.A. DE C.V.'
  const filasGenerales: [string, string][] = [
    ['Cliente interesado', d.clienteNombre],
    ['Teléfono de contacto', d.clienteTelefono],
    ['Correo electrónico', d.clienteEmail ?? 'No proporcionado'],
    ['Asesor comercial', d.asesorNombre],
    ['Desarrollo y lote', `${d.desarrolloNombre} · Lote ${d.loteClave} (Mz. ${d.manzana} · #${d.numero})`],
    ['Superficie y valor / m²', `${d.superficieM2} m² · ${formatearMxn(d.precioM2Centavos)} / m²`],
    ['Precio de lista', formatearMxn(d.precioListaCentavos)],
    ...(d.descuentoCentavos > 0 ? ([['Descuento aplicado', `-${formatearMxn(d.descuentoCentavos)}`] as [string, string]]) : []),
    ['Apartado inicial', `${formatearMxn(d.apartadoCentavos)} (incluido como parte del enganche)`],
    ['Complemento de enganche', formatearMxn(d.complementoEngancheCentavos)],
    ['Inicio de mensualidades', d.fechaPrimeraCuota],
  ]

  const doc = (
    <Document title={`Cotización #${d.cotizacionId} · Lote ${d.loteClave}`} creator={nombreComercial} producer={nombreComercial}>
      <Page size="LETTER" style={estilos.pagina}>
        <View style={estilos.encabezado}>
          <View>
            <Text style={estilos.marca}>{nombreComercial}</Text>
            <Text style={estilos.sub}>{razonSocial} · Propuesta comercial de financiamiento</Text>
          </View>
          <View style={estilos.tituloDerecha}>
            <Text style={estilos.folio}>Cotización #{d.cotizacionId}</Text>
            <Text style={estilos.sub}>Emitida: {d.fechaEmision} · Vigente al: {d.vigenciaHasta}</Text>
            <Text style={estilos.sub}>Estatus: {d.estadoEtiqueta}</Text>
          </View>
        </View>

        <View style={estilos.resumenGrid}>
          <View style={estilos.kpi}>
            <Text style={estilos.kpiLabel}>Precio final</Text>
            <Text style={estilos.kpiVal}>{formatearMxn(d.precioFinalCentavos)}</Text>
          </View>
          <View style={estilos.kpi}>
            <Text style={estilos.kpiLabel}>Enganche total</Text>
            <Text style={estilos.kpiVal}>{formatearMxn(d.engancheCentavos)}</Text>
          </View>
          <View style={estilos.kpi}>
            <Text style={estilos.kpiLabel}>Saldo financiado (0 %)</Text>
            <Text style={estilos.kpiVal}>{formatearMxn(d.saldoFinanciadoCentavos)}</Text>
          </View>
          <View style={estilos.kpi}>
            <Text style={estilos.kpiLabel}>Mensualidad ({d.plazoMeses} m)</Text>
            <Text style={estilos.kpiVal}>{formatearMxn(d.mensualidadBaseCentavos)}</Text>
          </View>
        </View>

        <Text style={estilos.seccion}>Datos de la propuesta</Text>
        <View>
          {filasGenerales.map(([k, v]) => (
            <View key={k} style={estilos.filaDato}>
              <Text style={estilos.etiqueta}>{k}</Text>
              <Text style={estilos.valor}>{v}</Text>
            </View>
          ))}
        </View>

        {d.notas ? (
          <View style={estilos.nota}>
            <Text>Notas del asesor: {d.notas}</Text>
          </View>
        ) : null}

        <Text style={estilos.seccion}>
          Calendario proyectado ({d.primerasMensualidades.length} de {d.plazoMeses} mensualidades mostradas)
        </Text>
        <View style={estilos.tablaHeader}>
          <Text style={estilos.colNum}>Parcialidad</Text>
          <Text style={estilos.colConcepto}>Concepto</Text>
          <Text style={estilos.colFecha}>Fecha estimada</Text>
          <Text style={estilos.colMonto}>Monto</Text>
        </View>
        {d.primerasMensualidades.map((m) => (
          <View key={m.numero} style={estilos.tablaFila} wrap={false}>
            <Text style={estilos.colNum}>#{m.numero}</Text>
            <Text style={estilos.colConcepto}>Mensualidad sin intereses</Text>
            <Text style={estilos.colFecha}>{m.fechaVencimiento}</Text>
            <Text style={estilos.colMonto}>{formatearMxn(m.montoCentavos)}</Text>
          </View>
        ))}

        {d.ultimaMensualidadCentavos !== d.mensualidadBaseCentavos ? (
          <Text style={estilos.sub}>
            Nota de ajuste final: la mensualidad #{d.plazoMeses} será de {formatearMxn(d.ultimaMensualidadCentavos)} para liquidar el saldo exacto al centavo.
          </Text>
        ) : null}

        <Text style={estilos.pie}>
          Cotización informativa sujeta a disponibilidad del lote al momento del apartado. Vigencia hasta el {d.vigenciaHasta}. Atención: {d.contacto.telefono} · {d.contacto.email}.
          {`\nSello digital HMAC (Cotización #${d.cotizacionId}): ${d.selloDigital}`}
          {d.marcaCustodia ? `\n${d.marcaCustodia}` : ''}
        </Text>
      </Page>
    </Document>
  )

  return new Uint8Array(await renderToBuffer(doc))
}
