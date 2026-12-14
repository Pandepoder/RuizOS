import { permanentRedirect } from 'next/navigation'

/** Alias compatible con la URL original `/conoce-ri` de `webRi`. */
export default function RedireccionConoceRi() {
  permanentRedirect('/nosotros')
}
