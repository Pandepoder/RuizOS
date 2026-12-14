import { permanentRedirect } from 'next/navigation'

/** Alias compatible con la URL original `/contacto` de `webRi`. */
export default function RedireccionContacto() {
  permanentRedirect('/soporte')
}
