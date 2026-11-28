import type { ClienteExpediente } from '@ruiz/operaciones'
import { Campo, Entrada } from '@ruiz/ui'

const DOMICILIO = [
  ['calle', 'Calle', 120],
  ['numeroExterior', 'Núm. exterior', 20],
  ['numeroInterior', 'Núm. interior', 20],
  ['colonia', 'Colonia', 120],
  ['municipio', 'Municipio', 120],
  ['estado', 'Estado', 60],
  ['codigoPostal', 'Código postal', 5],
] as const

function Domicilio({ grupo, titulo, valor }: { grupo: 'domicilio' | 'domicilioCobro'; titulo: string; valor?: ClienteExpediente['domicilio'] }) {
  return (
    <fieldset className="col-span-full grid gap-3 sm:grid-cols-4">
      <legend className="mb-1 text-sm font-medium">{titulo}</legend>
      {DOMICILIO.map(([campo, etiqueta, max]) => (
        <Entrada key={campo} name={`${grupo}_${campo}`} aria-label={`${titulo}: ${etiqueta}`} placeholder={etiqueta} maxLength={max} defaultValue={valor?.[campo] ?? ''} className={campo === 'calle' ? 'sm:col-span-2' : undefined} />
      ))}
    </fieldset>
  )
}

export interface ValoresInicialesCliente {
  nombre?: string
  apellidoPaterno?: string
  apellidoMaterno?: string
  email?: string
  telefono?: string
}

/**
 * Campos del expediente. CURP, RFC y clave de elector NUNCA se precargan: si ya existen
 * se indica, y dejarlos vacíos conserva lo guardado.
 */
export function CamposCliente({ c, valoresIniciales }: { c?: ClienteExpediente; valoresIniciales?: ValoresInicialesCliente }) {
  const restringido = (tiene: boolean | undefined) => (tiene ? 'Ya capturado. Déjalo vacío para conservarlo.' : 'Se guarda cifrado.')
  return (
    <>
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <Campo etiqueta="Nombre(s)" htmlFor="nombre">
        <Entrada id="nombre" name="nombre" required maxLength={80} defaultValue={c?.nombre ?? valoresIniciales?.nombre} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Apellido paterno" htmlFor="apellidoPaterno">
        <Entrada id="apellidoPaterno" name="apellidoPaterno" required maxLength={80} defaultValue={c?.apellidoPaterno ?? valoresIniciales?.apellidoPaterno} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Apellido materno" htmlFor="apellidoMaterno">
        <Entrada id="apellidoMaterno" name="apellidoMaterno" maxLength={80} defaultValue={c?.apellidoMaterno ?? valoresIniciales?.apellidoMaterno ?? ''} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Correo" htmlFor="email">
        <Entrada id="email" name="email" type="email" maxLength={254} defaultValue={c?.email ?? valoresIniciales?.email ?? ''} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Teléfono" htmlFor="telefono">
        <Entrada id="telefono" name="telefono" inputMode="tel" maxLength={20} defaultValue={c?.telefono ?? valoresIniciales?.telefono ?? ''} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Teléfono alterno" htmlFor="telefonoAlt">
        <Entrada id="telefonoAlt" name="telefonoAlt" inputMode="tel" maxLength={20} defaultValue={c?.telefonoAlt ?? ''} autoComplete="off" />
      </Campo>
      <Campo etiqueta="CURP" htmlFor="curp" ayuda={restringido(c?.tieneCurp)}>
        <Entrada id="curp" name="curp" maxLength={18} autoComplete="off" className="uppercase" />
      </Campo>
      <Campo etiqueta="RFC" htmlFor="rfc" ayuda={restringido(c?.tieneRfc)}>
        <Entrada id="rfc" name="rfc" maxLength={13} autoComplete="off" className="uppercase" />
      </Campo>
      <Campo etiqueta="Clave de elector" htmlFor="claveElector" ayuda={restringido(c?.tieneClaveElector)}>
        <Entrada id="claveElector" name="claveElector" maxLength={18} autoComplete="off" className="uppercase" />
      </Campo>
      <Campo etiqueta="Estado civil" htmlFor="estadoCivil">
        <Entrada id="estadoCivil" name="estadoCivil" maxLength={40} defaultValue={c?.estadoCivil ?? ''} />
      </Campo>
      <Campo etiqueta="Régimen matrimonial" htmlFor="regimenMatrimonial">
        <Entrada id="regimenMatrimonial" name="regimenMatrimonial" maxLength={60} defaultValue={c?.regimenMatrimonial ?? ''} />
      </Campo>
      <Campo etiqueta="Nombre del cónyuge" htmlFor="conyugeNombre">
        <Entrada id="conyugeNombre" name="conyugeNombre" maxLength={160} defaultValue={c?.conyugeNombre ?? ''} autoComplete="off" />
      </Campo>
      <Campo etiqueta="Lugar de nacimiento" htmlFor="lugarNacimiento">
        <Entrada id="lugarNacimiento" name="lugarNacimiento" maxLength={120} defaultValue={c?.lugarNacimiento ?? ''} />
      </Campo>
      <Domicilio grupo="domicilio" titulo="Domicilio" valor={c?.domicilio} />
      <Domicilio grupo="domicilioCobro" titulo="Domicilio de cobro (si es distinto)" valor={c?.domicilioCobro} />
    </>
  )
}
