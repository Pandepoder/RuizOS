import { permanentRedirect } from 'next/navigation'

/** Alias compatible con la URL original `/proyectos` de `webRi`. */
export default function RedireccionProyectos() {
  permanentRedirect('/desarrollos')
}
