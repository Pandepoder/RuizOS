'use client'

/**
 * @module portal/componentes/campos-antispam
 * Defensa anti-spam no intrusiva para formularios públicos (M-44):
 * campo trampa (honeypot) oculto visual y semánticamente + marca de tiempo de apertura.
 */

import { useEffect, useState } from 'react'

export function CamposAntispam({ prefijo, iniciadoMs }: { prefijo: string; iniciadoMs?: number }) {
  const [marcaLocal, setMarcaLocal] = useState<string>('')

  useEffect(() => {
    if (iniciadoMs === undefined) {
      setMarcaLocal(String(Date.now()))
    }
  }, [iniciadoMs])

  const valorMarca = iniciadoMs !== undefined ? String(iniciadoMs) : marcaLocal

  return (
    <>
      <div className="sr-only" aria-hidden="true">
        <label htmlFor={`${prefijo}_sitio_web`}>Sitio web</label>
        <input
          id={`${prefijo}_sitio_web`}
          name="sitioWeb"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
      </div>
      {valorMarca ? <input type="hidden" name="formularioIniciadoMs" value={valorMarca} /> : null}
    </>
  )
}
