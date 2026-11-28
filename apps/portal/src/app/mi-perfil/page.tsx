import type { Metadata } from 'next'
import { listarMisContratosPortal, obtenerMiPerfilPortal } from '@ruiz/operaciones'
import { Campo, Entrada, Insignia, SelloSeguridad, Tarjeta } from '@ruiz/ui'
import Link from 'next/link'
import { actualizarMiContactoPortalAccion } from '@/acciones/portal'
import { FormularioAccion } from '@/componentes/formulario-accion'
import { contextoDe, requerirCliente } from '@/servidor/auth'
import { FormularioCambiarPasswordPortal } from './cambiar-password'

export const metadata: Metadata = {
  title: 'Mi perfil y bóveda',
  robots: { index: false, follow: false },
}

const fecha = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Mexico_City' })

function formatearTamano(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export default async function PaginaMiPerfil() {
  const { actor } = await requerirCliente()
  const ctx = await contextoDe(actor)
  const [perfil, contratos] = await Promise.all([obtenerMiPerfilPortal(ctx), listarMisContratosPortal(ctx)])
  const nombreCompleto = [perfil.nombre, perfil.apellidoPaterno, perfil.apellidoMaterno].filter(Boolean).join(' ')
  const dom = perfil.domicilio
  const domCobro = perfil.domicilioCobro
  const idsFirmados = new Set(contratos.map((c) => c.firmadoDocumentoId).filter((id): id is number => id !== null))
  // Los ejemplares firmados ya se enlazan junto a su contrato para evitar filas duplicadas en la bóveda.
  const documentosBoveda = perfil.documentos.filter((d) => !idsFirmados.has(d.id))

  return (
    <main className="mx-auto grid max-w-5xl gap-6 px-4 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-oscuro-suave bg-oscuro p-6 text-sobre-marca">
        <div>
          <p className="text-xs font-bold tracking-widest text-acento uppercase">Expediente titular · #{perfil.id}</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight text-sobre-marca">{nombreCompleto}</h1>
          <p className="mt-1 text-sm text-sobre-marca/80">
            {perfil.email ?? 'Sin correo registrado'} · Alta del expediente: {fecha.format(perfil.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Insignia tono={perfil.tieneCurp ? 'exito' : 'neutro'}>CURP {perfil.tieneCurp ? 'resguardada' : 'pendiente'}</Insignia>
          <Insignia tono={perfil.tieneRfc ? 'exito' : 'neutro'}>RFC {perfil.tieneRfc ? 'resguardado' : 'pendiente'}</Insignia>
          <Insignia tono={perfil.tieneClaveElector ? 'exito' : 'neutro'}>INE {perfil.tieneClaveElector ? 'resguardada' : 'pendiente'}</Insignia>
          <SelloSeguridad texto="Cifrado AES-256-GCM" className="border-sobre-marca/25 bg-oscuro-suave text-sobre-marca" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <Tarjeta className="grid gap-4 rounded-none">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-borde pb-3">
            <div>
              <h2 className="text-lg font-semibold">Datos de contacto y domicilio</h2>
              <p className="text-xs text-tenue">
                Mantén actualizados tus teléfonos y domicilio. Para rectificar nombre, CURP o RFC utiliza{' '}
                <Link href="/privacidad" className="font-medium text-editorial underline-offset-4 hover:underline">
                  Privacidad y ARCO
                </Link>
                .
              </p>
            </div>
          </div>

          <FormularioAccion accion={actualizarMiContactoPortalAccion} textoBoton="Guardar cambios de contacto" textoEnviando="Guardando…" className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo etiqueta="Teléfono principal" htmlFor="telefono">
                <Entrada id="telefono" name="telefono" inputMode="tel" maxLength={20} defaultValue={perfil.telefono ?? ''} />
              </Campo>
              <Campo etiqueta="Teléfono alterno" htmlFor="telefonoAlt">
                <Entrada id="telefonoAlt" name="telefonoAlt" inputMode="tel" maxLength={20} defaultValue={perfil.telefonoAlt ?? ''} />
              </Campo>
              <Campo etiqueta="Estado civil" htmlFor="estadoCivil">
                <Entrada id="estadoCivil" name="estadoCivil" maxLength={40} defaultValue={perfil.estadoCivil ?? ''} />
              </Campo>
            </div>

            <fieldset className="grid gap-3 border-t border-borde pt-4 sm:grid-cols-3">
              <legend className="text-xs font-semibold tracking-wider text-tenue uppercase">Domicilio de notificación</legend>
              <Campo etiqueta="Calle" htmlFor="calle">
                <Entrada id="calle" name="calle" maxLength={120} defaultValue={dom?.calle ?? ''} />
              </Campo>
              <Campo etiqueta="Número exterior" htmlFor="numeroExterior">
                <Entrada id="numeroExterior" name="numeroExterior" maxLength={20} defaultValue={dom?.numeroExterior ?? ''} />
              </Campo>
              <Campo etiqueta="Número interior" htmlFor="numeroInterior">
                <Entrada id="numeroInterior" name="numeroInterior" maxLength={20} defaultValue={dom?.numeroInterior ?? ''} />
              </Campo>
              <Campo etiqueta="Colonia" htmlFor="colonia">
                <Entrada id="colonia" name="colonia" maxLength={120} defaultValue={dom?.colonia ?? ''} />
              </Campo>
              <Campo etiqueta="Municipio" htmlFor="municipio">
                <Entrada id="municipio" name="municipio" maxLength={120} defaultValue={dom?.municipio ?? ''} />
              </Campo>
              <Campo etiqueta="Estado" htmlFor="estado">
                <Entrada id="estado" name="estado" maxLength={60} defaultValue={dom?.estado ?? ''} />
              </Campo>
              <Campo etiqueta="Código postal" htmlFor="codigoPostal">
                <Entrada id="codigoPostal" name="codigoPostal" inputMode="numeric" maxLength={5} pattern="[0-9]{5}" defaultValue={dom?.codigoPostal ?? ''} />
              </Campo>
            </fieldset>

            <fieldset className="grid gap-3 border-t border-borde pt-4 sm:grid-cols-3">
              <legend className="text-xs font-semibold tracking-wider text-tenue uppercase">Domicilio de cobro (opcional, si es distinto)</legend>
              <Campo etiqueta="Calle de cobro" htmlFor="cobro_calle">
                <Entrada id="cobro_calle" name="cobro_calle" maxLength={120} defaultValue={domCobro?.calle ?? ''} />
              </Campo>
              <Campo etiqueta="Núm. exterior cobro" htmlFor="cobro_numeroExterior">
                <Entrada id="cobro_numeroExterior" name="cobro_numeroExterior" maxLength={20} defaultValue={domCobro?.numeroExterior ?? ''} />
              </Campo>
              <Campo etiqueta="Núm. interior cobro" htmlFor="cobro_numeroInterior">
                <Entrada id="cobro_numeroInterior" name="cobro_numeroInterior" maxLength={20} defaultValue={domCobro?.numeroInterior ?? ''} />
              </Campo>
              <Campo etiqueta="Colonia cobro" htmlFor="cobro_colonia">
                <Entrada id="cobro_colonia" name="cobro_colonia" maxLength={120} defaultValue={domCobro?.colonia ?? ''} />
              </Campo>
              <Campo etiqueta="Municipio cobro" htmlFor="cobro_municipio">
                <Entrada id="cobro_municipio" name="cobro_municipio" maxLength={120} defaultValue={domCobro?.municipio ?? ''} />
              </Campo>
              <Campo etiqueta="Estado cobro" htmlFor="cobro_estado">
                <Entrada id="cobro_estado" name="cobro_estado" maxLength={60} defaultValue={domCobro?.estado ?? ''} />
              </Campo>
              <Campo etiqueta="Código postal cobro" htmlFor="cobro_codigoPostal">
                <Entrada id="cobro_codigoPostal" name="cobro_codigoPostal" inputMode="numeric" maxLength={5} pattern="[0-9]{5}" defaultValue={domCobro?.codigoPostal ?? ''} />
              </Campo>
            </fieldset>
          </FormularioAccion>

          {(perfil.conyugeNombre || perfil.regimenMatrimonial || perfil.lugarNacimiento) ? (
            <dl className="grid gap-3 border-t border-borde pt-3 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-tenue">Lugar de nacimiento</dt>
                <dd className="font-medium text-texto">{perfil.lugarNacimiento ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-tenue">Régimen matrimonial</dt>
                <dd className="font-medium text-texto">{perfil.regimenMatrimonial ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-tenue">Cónyuge registrado</dt>
                <dd className="font-medium text-texto">{perfil.conyugeNombre ?? '—'}</dd>
              </div>
            </dl>
          ) : null}
        </Tarjeta>

        <Tarjeta className="grid content-start gap-4 rounded-none">
          <div className="border-b border-borde pb-3">
            <h2 className="text-lg font-semibold">Seguridad y contraseña</h2>
            <p className="text-xs text-tenue">Cambia tu clave de acceso sin cerrar tu sesión actual.</p>
          </div>
          <FormularioCambiarPasswordPortal />
        </Tarjeta>
      </div>

      <Tarjeta className="overflow-x-auto p-0 rounded-none">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borde px-4 py-3.5">
          <div>
            <h2 className="font-semibold">Beneficiarios designados</h2>
            <p className="text-xs text-tenue">Personas registradas para transmisión de derechos en caso de fallecimiento.</p>
          </div>
          <Link href="/soporte?asunto=Actualizaci%C3%B3n%20de%20beneficiarios" className="text-xs font-semibold text-editorial underline-offset-4 hover:underline">
            Solicitar cambio de beneficiarios →
          </Link>
        </div>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Beneficiarios designados</caption>
          <thead className="border-b border-borde bg-superficie-tenue/60 text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Nombre completo</th>
              <th scope="col" className="px-4 py-3 font-medium">Parentesco</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Porcentaje</th>
            </tr>
          </thead>
          <tbody>
            {perfil.beneficiarios.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-4 py-5 text-center text-tenue">
                  Aún no tienes beneficiarios registrados en tu expediente. Solicita su alta en soporte.
                </td>
              </tr>
            ) : (
              perfil.beneficiarios.map((b) => (
                <tr key={b.id} className="border-b border-borde last:border-0">
                  <td className="px-4 py-2.5 font-medium">{b.nombre}</td>
                  <td className="px-4 py-2.5 text-tenue">{b.parentesco ?? '—'}</td>
                  <td className="cifra px-4 py-2.5 text-right font-semibold">{b.porcentaje}%</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Tarjeta>

      <Tarjeta className="overflow-x-auto p-0 rounded-none">
        <div className="border-b border-borde px-4 py-3.5">
          <h2 className="font-semibold">Bóveda documental y contratos</h2>
          <p className="text-xs text-tenue">Descarga tus contratos PDF y documentos verificados con enlaces firmados temporales (vigencia de 5 minutos).</p>
        </div>
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Bóveda documental y contratos</caption>
          <thead className="border-b border-borde bg-superficie-tenue/60 text-xs text-tenue uppercase">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Documento</th>
              <th scope="col" className="px-4 py-3 font-medium">Origen</th>
              <th scope="col" className="px-4 py-3 font-medium">Fecha</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Descarga</th>
            </tr>
          </thead>
          <tbody>
            {contratos.map((c) => (
              <tr key={`ct-${c.contratoId}`} className="border-b border-borde last:border-0">
                <td className="px-4 py-2.5 font-medium">
                  Contrato de promesa · {c.desarrolloNombre} (Lote {c.loteClave}, v{c.plantillaVersion})
                </td>
                <td className="px-4 py-2.5">
                  <Insignia tono={c.estado === 'firmado' ? 'exito' : 'neutro'}>{c.estado}</Insignia>
                </td>
                <td className="px-4 py-2.5 text-tenue">{fecha.format(c.createdAt)}</td>
                <td className="px-4 py-2.5 text-right">
                  <div className="inline-flex flex-wrap justify-end gap-3">
                    <a href={`/api/contratos/${c.contratoId}/pdf`} className="font-semibold text-editorial underline-offset-4 hover:underline">
                      Contrato PDF
                    </a>
                    {c.firmadoDocumentoId ? (
                      <a href={`/api/mis-documentos/${c.firmadoDocumentoId}`} className="font-semibold text-exito underline-offset-4 hover:underline">
                        Ejemplar firmado
                      </a>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {documentosBoveda.map((d) => (
              <tr key={`doc-${d.id}`} className="border-b border-borde last:border-0">
                <td className="px-4 py-2.5 font-medium">{d.nombreOriginal}</td>
                <td className="px-4 py-2.5 text-tenue">
                  <span className="capitalize">{d.tipo.replaceAll('_', ' ')}</span> · {formatearTamano(d.tamanoBytes)}
                </td>
                <td className="px-4 py-2.5 text-tenue">{fecha.format(d.createdAt)}</td>
                <td className="px-4 py-2.5 text-right">
                  <a href={`/api/mis-documentos/${d.id}`} className="font-semibold text-editorial underline-offset-4 hover:underline">
                    Descargar archivo
                  </a>
                </td>
              </tr>
            ))}
            {contratos.length === 0 && documentosBoveda.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-5 text-center text-tenue">
                  Aún no hay contratos o archivos adjuntos disponibles en tu bóveda.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </Tarjeta>
    </main>
  )
}
