/**
 * @module @ruiz/operaciones/privacidad/aviso
 * Definición del Aviso de Privacidad Integral vigente (`AVISO_PRIVACIDAD_ACTUAL`)
 * y generación de su constancia PDF sin metadatos personales (`obtenerPdfAvisoPrivacidad`).
 */

import { generarPdfAvisoPrivacidad } from '../infra/pdf/aviso-privacidad'

export const AVISO_PRIVACIDAD_ACTUAL = {
  version: 'JU-FO-001 REV 1',
  responsable: 'OTRU ASOCIADOS S.A. DE C.V.',
  domicilio: 'Calle Paseo Loma Norte #7806, Colonia Loma Dorada, C.P. 45402, Tonalá, Jalisco, México',
  correoArco: 'privacidad@ruizinmobiliaria.com',
  finalidadesPrimarias: [
    'Identificarle y autenticar su identidad en oficinas y en el portal de clientes.',
    'Integrar su expediente, gestionar contratos de promesa de compraventa, cesiones, convenios y devoluciones.',
    'Administrar cobranza, emisión de comprobantes, recargos y conciliación de pagos (propios y en pasarela).',
    'Cumplir con las obligaciones previstas en la LFPIORPI y demás disposiciones legales y fiscales aplicables.',
    'Contactar a su cónyuge o beneficiarios únicamente cuando resulte necesario para la administración o transmisión de derechos del contrato.',
  ],
  finalidadesSecundarias: [
    'Comunicaciones promocionales o informativas sobre nuevos desarrollos de Ruiz Inmobiliaria.',
    'Invitaciones a eventos corporativos y encuestas de satisfacción del servicio.',
  ],
  transferencias: [
    'Pasarela de pagos (Quentli): nombre, correo, teléfono, montos y referencia de cobro para procesar pagos en línea y recordatorios.',
    'Proveedores de infraestructura tecnológica (hosting de aplicaciones, base de datos, almacenamiento privado y correo transaccional) como encargados bajo medidas de confidencialidad y cifrado.',
  ],
} as const

export async function obtenerPdfAvisoPrivacidad(version: string = AVISO_PRIVACIDAD_ACTUAL.version): Promise<Uint8Array> {
  return generarPdfAvisoPrivacidad({ ...AVISO_PRIVACIDAD_ACTUAL, version })
}
