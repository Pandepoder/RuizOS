/**
 * @module @ruiz/operaciones/infra/pdf/recibo-pago
 * Plantilla React-PDF para comprobantes de pago foliados (`C-08`), mostrando origen,
 * forma de pago, referencia, aplicación desglosada y marca visual si fue cancelado.
 */

import 'server-only'
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import { type Centavos, formatearMxn } from '@ruiz/dominio'

const estilos = StyleSheet.create({
  pagina: { padding: 36, fontSize: 10, fontFamily: 'Helvetica', color: '#1f2937' },
  encabezado: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: 2, borderBottomColor: '#1f5e48', paddingBottom: 10, marginBottom: 16 },
  marca: { fontSize: 16, fontWeight: 'bold', color: '#1f5e48' },
  sub: { fontSize: 8, color: '#6b7280', marginTop: 2 },
  tituloDerecha: { textAlign: 'right' },
  folio: { fontSize: 12, fontWeight: 'bold' },
  seccion: { marginTop: 14, marginBottom: 6, fontSize: 11, fontWeight: 'bold', color: '#111827' },
  filaDato: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#e5e7eb', paddingVertical: 4 },
  etiqueta: { width: '38%', color: '#6b7280' },
  valor: { width: '62%', fontWeight: 'bold' },
  tablaHeader: { flexDirection: 'row', backgroundColor: '#f3f4f6', borderBottomWidth: 1, borderBottomColor: '#d1d5db', padding: 6, fontWeight: 'bold', fontSize: 9 },
  tablaFila: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#e5e7eb', padding: 6, fontSize: 9 },
  colConcepto: { width: '70%' },
  colMonto: { width: '30%', textAlign: 'right' },
  total: { flexDirection: 'row', borderTopWidth: 2, borderTopColor: '#111827', padding: 6, marginTop: 2, fontWeight: 'bold' },
  pie: { marginTop: 24, fontSize: 8, color: '#6b7280', borderTopWidth: 1, borderTopColor: '#e5e7eb', paddingTop: 8 },
})

export interface DatosReciboPdf {
  pagoId: number
  fechaPago: string
  estado: 'vigente' | 'cancelado'
  formaPago: string
  origen: string
  referencia: string | null
  montoCentavos: Centavos
  clienteNombre: string
  desarrolloNombre: string
  loteClave: string
  ventaId: number
  aplicaciones: { descripcion: string; montoCentavos: Centavos }[]
  contacto: { telefono: string; email: string }
  marca?: { nombreComercial: string; razonSocial: string }
  selloDigital?: string
  marcaCustodia?: string
}

/**
 * Genera el comprobante/recibo PDF en el servidor con React-PDF (sin HTML concatenado ni
 * metadatos de autor personales: C-08, privacidad-datos-ruiz).
 */
export async function generarPdfReciboPago(d: DatosReciboPdf): Promise<Uint8Array> {
  const nombreComercial = d.marca?.nombreComercial ?? 'Ruiz Inmobiliaria'
  const doc = (
    <Document title={`Recibo de pago #${d.pagoId}`} creator={nombreComercial} producer={nombreComercial}>
      <Page size="LETTER" style={estilos.pagina}>
        <View style={estilos.encabezado}>
          <View>
            <Text style={estilos.marca}>{nombreComercial}</Text>
            <Text style={estilos.sub}>Comprobante de pago · No es un comprobante fiscal</Text>
          </View>
          <View style={estilos.tituloDerecha}>
            <Text style={estilos.folio}>Folio #{d.pagoId}</Text>
            <Text style={estilos.sub}>Fecha: {d.fechaPago}</Text>
            {d.estado === 'cancelado' ? <Text style={{ color: '#b91c1c', fontSize: 9, fontWeight: 'bold', marginTop: 2 }}>CANCELADO</Text> : null}
          </View>
        </View>

        <Text style={estilos.seccion}>Datos de la operación</Text>
        <View>
          {[
            ['Cliente', d.clienteNombre],
            ['Desarrollo', d.desarrolloNombre],
            ['Lote', d.loteClave],
            ['Venta', `#${d.ventaId}`],
            ['Forma de pago', d.formaPago],
            ['Origen', d.origen],
            ['Referencia', d.referencia ?? '—'],
          ].map(([k, v]) => (
            <View key={k} style={estilos.filaDato}>
              <Text style={estilos.etiqueta}>{k}</Text>
              <Text style={estilos.valor}>{v}</Text>
            </View>
          ))}
        </View>

        <Text style={estilos.seccion}>Aplicación del pago</Text>
        <View style={estilos.tablaHeader}>
          <Text style={estilos.colConcepto}>Concepto</Text>
          <Text style={estilos.colMonto}>Monto</Text>
        </View>
        {d.aplicaciones.map((a, i) => (
          <View key={i} style={estilos.tablaFila}>
            <Text style={estilos.colConcepto}>{a.descripcion}</Text>
            <Text style={estilos.colMonto}>{formatearMxn(a.montoCentavos)}</Text>
          </View>
        ))}
        <View style={estilos.total}>
          <Text style={estilos.colConcepto}>Total pagado</Text>
          <Text style={estilos.colMonto}>{formatearMxn(d.montoCentavos)}</Text>
        </View>

        <Text style={estilos.pie}>
          Este comprobante acredita la recepción del pago registrado en {nombreComercial}. Dudas o aclaraciones: {d.contacto.telefono} · {d.contacto.email}.
          {d.selloDigital ? `\nSello digital HMAC (Folio #${d.pagoId}): ${d.selloDigital}` : ''}
          {d.marcaCustodia ? `\n${d.marcaCustodia}` : ''}
        </Text>
      </Page>
    </Document>
  )
  return new Uint8Array(await renderToBuffer(doc))
}
