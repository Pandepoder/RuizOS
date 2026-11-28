/**
 * @module @ruiz/operaciones/infra/pdf/contrato-venta
 * Plantilla React-PDF del Contrato de Promesa de Compraventa (`C-08`), ensamblando
 * declaraciones, antecedentes, linderos y corrida de pagos mediante `<Text>` seguro.
 */

import 'server-only'
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'
import { type Centavos, centavosALetrasMxn, formatearMxn } from '@ruiz/dominio'

const estilos = StyleSheet.create({
  pagina: { padding: 40, fontSize: 9.5, fontFamily: 'Helvetica', color: '#111827', lineHeight: 1.45 },
  titulo: { fontSize: 13, fontWeight: 'bold', textAlign: 'center', marginBottom: 12 },
  subtitulo: { fontSize: 10.5, fontWeight: 'bold', textAlign: 'center', marginTop: 12, marginBottom: 6 },
  parrafo: { marginBottom: 8, textAlign: 'justify' },
  tabla: { borderWidth: 1, borderColor: '#374151', marginVertical: 8 },
  fila: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#d1d5db' },
  celdaEtiqueta: { width: '28%', padding: 4, backgroundColor: '#f3f4f6', fontWeight: 'bold' },
  celdaValor: { width: '72%', padding: 4 },
  cuotaHeader: { flexDirection: 'row', backgroundColor: '#f3f4f6', borderBottomWidth: 1, borderBottomColor: '#374151', padding: 4, fontWeight: 'bold', fontSize: 8.5 },
  cuotaFila: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#e5e7eb', padding: 4, fontSize: 8.5 },
  firmas: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 32 },
  cajaFirma: { width: '44%', borderTopWidth: 1, borderTopColor: '#111827', paddingTop: 4, textAlign: 'center', fontSize: 9 },
})

export interface DatosContratoPdf {
  contratoId: number
  ventaId: number
  fechaContrato: string
  plantillaTitulo: string
  plantillaVersion: number
  vendedorRepresentante: string
  vendedorDomicilio: string
  vendedorEmail: string
  vendedorTelefono: string
  antecedentesPropiedad: string[]
  clausulasAdicionales: string[]
  cliente: {
    nombreCompleto: string
    domicilioTexto: string
    email: string | null
    telefono: string | null
    curp: string | null
    rfc: string | null
    claveElector: string | null
    beneficiariosTexto: string | null
  }
  lote: {
    desarrolloNombre: string
    clave: string
    manzana: string
    numero: string
    superficieM2: string
    precioM2Centavos: Centavos
    linderos: { punto: string; descripcion: string }[]
  }
  condiciones: {
    precioCentavos: Centavos
    engancheCentavos: Centavos
    apartadoCentavos: Centavos
    saldoFinanciadoCentavos: Centavos
    plazoMeses: number
    mensualidadBaseCentavos: Centavos
    fechaPrimeraCuota: string
    recargoTarifaCentavos: Centavos
    recargoPeriodoDias: number
    diasTolerancia: number
  }
  cuotas: { concepto: string; fechaVencimiento: string; montoCentavos: Centavos }[]
}

/**
 * Contrato de promesa de compraventa generado en el servidor con React-PDF.
 * Cada dato del cliente entra como texto plano de React (<Text>), nunca como HTML (C-08).
 */
export async function generarPdfContratoVenta(d: DatosContratoPdf): Promise<Uint8Array> {
  const doc = (
    <Document title={`Contrato Venta #${d.ventaId}`} creator="Ruiz Inmobiliaria" producer="Ruiz Inmobiliaria">
      <Page size="LETTER" style={estilos.pagina}>
        <Text style={estilos.titulo}>{d.plantillaTitulo}</Text>
        <Text style={estilos.parrafo}>
          Contrato folio #{d.contratoId} (Venta #{d.ventaId}, plantilla v{d.plantillaVersion}) celebrado el día {d.fechaContrato}, entre {d.vendedorRepresentante} (en lo sucesivo EL PROMITENTE VENDEDOR) y {d.cliente.nombreCompleto} (en lo sucesivo EL PROMITENTE COMPRADOR).
        </Text>

        <Text style={estilos.subtitulo}>DECLARACIONES</Text>
        <Text style={estilos.parrafo}>
          I. EL PROMITENTE VENDEDOR señala como domicilio para oír y recibir notificaciones el ubicado en {d.vendedorDomicilio}, correo {d.vendedorEmail} y teléfono {d.vendedorTelefono}.
        </Text>
        <Text style={estilos.parrafo}>
          II. EL PROMITENTE COMPRADOR, {d.cliente.nombreCompleto}, señala como domicilio {d.cliente.domicilioTexto || 'el registrado en su expediente'}, correo {d.cliente.email ?? 'no proporcionado'}, teléfono {d.cliente.telefono ?? 'no proporcionado'}, CURP {d.cliente.curp ?? 'no capturada'}, RFC {d.cliente.rfc ?? 'no capturado'} y clave de elector {d.cliente.claveElector ?? 'no capturada'}.
        </Text>
        {d.cliente.beneficiariosTexto ? <Text style={estilos.parrafo}>III. Beneficiarios designados: {d.cliente.beneficiariosTexto}.</Text> : null}

        {d.antecedentesPropiedad.length > 0 ? (
          <>
            <Text style={estilos.subtitulo}>ANTECEDENTES DE PROPIEDAD</Text>
            {d.antecedentesPropiedad.map((a, i) => (
              <Text key={i} style={estilos.parrafo}>
                {a}
              </Text>
            ))}
          </>
        ) : null}

        <Text style={estilos.subtitulo}>CLÁUSULAS</Text>
        <Text style={estilos.parrafo}>
          PRIMERA (OBJETO). EL PROMITENTE VENDEDOR promete vender a EL PROMITENTE COMPRADOR el lote identificado en el cuadro siguiente, ubicado en el desarrollo {d.lote.desarrolloNombre}:
        </Text>

        <View style={estilos.tabla}>
          {[
            ['Desarrollo', d.lote.desarrolloNombre],
            ['Lote / Clave', `${d.lote.clave} (Manzana ${d.lote.manzana}, Lote ${d.lote.numero})`],
            ['Superficie', `${d.lote.superficieM2} m² (Precio por m²: ${formatearMxn(d.lote.precioM2Centavos)})`],
            ...d.lote.linderos.map((l) => [`Lindero ${l.punto}`, l.descripcion] as [string, string]),
          ].map(([k, v]) => (
            <View key={k} style={estilos.fila}>
              <Text style={estilos.celdaEtiqueta}>{k}</Text>
              <Text style={estilos.celdaValor}>{v}</Text>
            </View>
          ))}
        </View>

        <Text style={estilos.parrafo}>
          SEGUNDA (PRECIO Y FORMA DE PAGO). El precio total pactado es de {formatearMxn(d.condiciones.precioCentavos)} ({centavosALetrasMxn(d.condiciones.precioCentavos)}), cubierto mediante un enganche total de {formatearMxn(d.condiciones.engancheCentavos)} ({centavosALetrasMxn(d.condiciones.engancheCentavos)}, que incluye apartado por {formatearMxn(d.condiciones.apartadoCentavos)}) y un saldo financiado sin interés de {formatearMxn(d.condiciones.saldoFinanciadoCentavos)} ({centavosALetrasMxn(d.condiciones.saldoFinanciadoCentavos)}) en {d.condiciones.plazoMeses} mensualidades a partir del {d.condiciones.fechaPrimeraCuota}, con mensualidad base de {formatearMxn(d.condiciones.mensualidadBaseCentavos)}.
        </Text>

        <Text style={estilos.parrafo}>
          TERCERA (MORA). Cada mensualidad cuenta con {d.condiciones.diasTolerancia} días de tolerancia. Pasada la tolerancia, se generará un recargo moratorio de {formatearMxn(d.condiciones.recargoTarifaCentavos)} por cada periodo de {d.condiciones.recargoPeriodoDias} días de atraso.
        </Text>

        {d.clausulasAdicionales.map((c, i) => (
          <Text key={i} style={estilos.parrafo}>
            {c}
          </Text>
        ))}

        <View style={estilos.firmas}>
          <View style={estilos.cajaFirma}>
            <Text>EL PROMITENTE VENDEDOR</Text>
            <Text>{d.vendedorRepresentante}</Text>
          </View>
          <View style={estilos.cajaFirma}>
            <Text>EL PROMITENTE COMPRADOR</Text>
            <Text>{d.cliente.nombreCompleto}</Text>
          </View>
        </View>
      </Page>

      <Page size="LETTER" style={estilos.pagina}>
        <Text style={estilos.titulo}>ANEXO DE CORRIDA FINANCIERA · VENTA #{d.ventaId}</Text>
        <View style={estilos.cuotaHeader}>
          <Text style={{ width: '45%' }}>Concepto</Text>
          <Text style={{ width: '30%' }}>Vencimiento</Text>
          <Text style={{ width: '25%', textAlign: 'right' }}>Monto</Text>
        </View>
        {d.cuotas.map((c, i) => (
          <View key={i} style={estilos.cuotaFila}>
            <Text style={{ width: '45%' }}>{c.concepto}</Text>
            <Text style={{ width: '30%' }}>{c.fechaVencimiento}</Text>
            <Text style={{ width: '25%', textAlign: 'right' }}>{formatearMxn(c.montoCentavos)}</Text>
          </View>
        ))}
      </Page>
    </Document>
  )
  return new Uint8Array(await renderToBuffer(doc))
}
