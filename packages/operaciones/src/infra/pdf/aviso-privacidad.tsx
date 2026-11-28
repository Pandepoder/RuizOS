/**
 * @module @ruiz/operaciones/infra/pdf/aviso-privacidad
 * Plantilla React-PDF para generar en servidor la constancia del Aviso de Privacidad
 * Integral (LFPDPPP) sin metadatos de autor personal.
 */

import 'server-only'
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer'

const estilos = StyleSheet.create({
  pagina: { padding: 40, fontSize: 9.5, fontFamily: 'Helvetica', color: '#111827', lineHeight: 1.4 },
  titulo: { fontSize: 14, fontWeight: 'bold', color: '#1f5e48', marginBottom: 4 },
  version: { fontSize: 9, color: '#6b7280', marginBottom: 14 },
  subtitulo: { fontSize: 10.5, fontWeight: 'bold', marginTop: 10, marginBottom: 4 },
  parrafo: { marginBottom: 6, textAlign: 'justify' },
  item: { marginLeft: 12, marginBottom: 3 },
})

export interface ContenidoAvisoPrivacidad {
  version: string
  responsable: string
  domicilio: string
  correoArco: string
  finalidadesPrimarias: readonly string[]
  finalidadesSecundarias: readonly string[]
  transferencias: readonly string[]
}

/** PDF del Aviso de Privacidad Integral sin metadatos personales de autor (privacidad-datos-ruiz). */
export async function generarPdfAvisoPrivacidad(c: ContenidoAvisoPrivacidad): Promise<Uint8Array> {
  const doc = (
    <Document title={`Aviso de Privacidad ${c.version}`} creator="Ruiz Inmobiliaria" producer="Ruiz Inmobiliaria">
      <Page size="LETTER" style={estilos.pagina}>
        <Text style={estilos.titulo}>Aviso de Privacidad Integral</Text>
        <Text style={estilos.version}>Versión {c.version}</Text>

        <Text style={estilos.subtitulo}>1. Identidad y domicilio del responsable</Text>
        <Text style={estilos.parrafo}>
          {c.responsable} (RUIZ INMOBILIARIA), con domicilio en {c.domicilio}, es responsable del tratamiento de sus datos personales conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP).
        </Text>

        <Text style={estilos.subtitulo}>2. Datos personales que recabamos</Text>
        <Text style={estilos.parrafo}>
          Recabamos datos de identificación y contacto (incluyendo CURP, RFC y clave de elector cifrados para validación e integración contractual), domicilio, datos patrimoniales y financieros (precio, historial de pagos, atrasos y convenios por dificultad económica) y datos de terceros (cónyuge y beneficiarios designados por el titular).
        </Text>

        <Text style={estilos.subtitulo}>3. Finalidades primarias</Text>
        <View>
          {c.finalidadesPrimarias.map((f, i) => (
            <Text key={i} style={estilos.item}>
              {i + 1}. {f}
            </Text>
          ))}
        </View>

        <Text style={estilos.subtitulo}>4. Finalidades secundarias</Text>
        <View>
          {c.finalidadesSecundarias.map((f, i) => (
            <Text key={i} style={estilos.item}>
              • {f}
            </Text>
          ))}
        </View>

        <Text style={estilos.subtitulo}>5. Remisiones y transferencias tecnológicas</Text>
        <View>
          {c.transferencias.map((t, i) => (
            <Text key={i} style={estilos.item}>
              • {t}
            </Text>
          ))}
        </View>

        <Text style={estilos.subtitulo}>6. Derechos ARCO y revocación del consentimiento</Text>
        <Text style={estilos.parrafo}>
          Usted puede ejercer sus derechos de Acceso, Rectificación, Cancelación y Oposición, así como revocar su consentimiento, enviando solicitud al correo {c.correoArco} o directamente en nuestras oficinas.
        </Text>

        <Text style={estilos.subtitulo}>7. Almacenamiento local y rastreo</Text>
        <Text style={estilos.parrafo}>
          El portal utiliza únicamente cookies técnicas estrictamente necesarias de sesión (httpOnly) para su autenticación y no utiliza fuentes, analíticas ni rastreadores de terceros.
        </Text>
      </Page>
    </Document>
  )
  return new Uint8Array(await renderToBuffer(doc))
}
