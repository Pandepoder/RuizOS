/**
 * F-13 (docs/hallazgos-revision-independiente-2026-11.md): un error de base de datos trae en su
 * mensaje los parámetros de la consulta (`Failed query: … params: …`). Los envoltorios de las apps,
 * los crons y `job_runs.error` registraban `${e.name}: ${e.message}`, así que correos, teléfonos o
 * nombres terminaban en los logs. La redacción de Pino trabaja por nombre de campo y no revisa ese texto.
 *
 * Folio de error (petición del usuario, 30 nov 2026): cada error inesperado se registra con un folio
 * corto que se le muestra al usuario, para que lo anote en su ticket y se encuentre en el log.
 */
import { Writable } from 'node:stream'
import { esquema } from '@ruiz/db'
import { eq, sql } from 'drizzle-orm'
import pino from 'pino'
import { describe, expect, it, vi } from 'vitest'
import {
  crearFolioError,
  crearOpcionesLogger,
  describirErrorSeguro,
  ejecutarJob,
  logger,
  protegerConsolaDeErrores,
  registrarErrorInesperado,
} from '../src'
import { contexto, usarBase } from './apoyo'

const { db } = usarBase()
const CORREO = 'ana.privada@ruiz.test'
const TELEFONO = '5512345678'
const actorCron = { tipo: 'sistema', proceso: 'cron' } as const

/** Un error real de PostgreSQL cuya consulta lleva un correo como parámetro. */
async function errorDeBaseConCorreo(): Promise<Error> {
  try {
    await db.execute(sql`select ${CORREO}::int`)
  } catch (e) {
    return e as Error
  }
  throw new Error('Se esperaba un error de la base de datos')
}

function loggerCapturado() {
  const trozos: string[] = []
  const destino = new Writable({
    write(trozo, _codificacion, listo) {
      trozos.push(String(trozo))
      listo()
    },
  })
  return { log: pino(crearOpcionesLogger('info'), destino), salida: () => trozos.join('') }
}

describe('F-13: los errores de base de datos no escriben datos personales en los logs', () => {
  it('el mensaje de un error de la base trae el correo de los parámetros (así llegaba al log)', async () => {
    const e = await errorDeBaseConCorreo()
    expect(`${e.name}: ${e.message}`).toContain(CORREO)
  })

  it('describirErrorSeguro conserva el tipo y el SQLSTATE, sin el dato personal', async () => {
    const d = describirErrorSeguro(await errorDeBaseConCorreo())
    expect(JSON.stringify(d)).not.toContain(CORREO)
    expect(d).toMatchObject({ sqlstate: '22P02' })
  })

  it('el logger no escribe el correo ni el teléfono, se le pase el error o su mensaje', async () => {
    const e = await errorDeBaseConCorreo()
    const { log, salida } = loggerCapturado()
    log.error({ err: e }, 'error como objeto')
    log.error({ err: e.message }, 'solo el mensaje')
    log.error({ error: `${e.name}: ${e.message}` }, 'nombre y mensaje')
    log.warn({ err: `No se pudo avisar a ${CORREO} al ${TELEFONO}` }, 'texto libre')
    const s = salida()
    expect(s).not.toContain(CORREO)
    expect(s).not.toContain(TELEFONO)
    expect(s).toContain('22P02')
  })

  it('la salida de errores de Next.js (console.error) también se limpia en producción', async () => {
    const e = await errorDeBaseConCorreo()
    Object.assign(e, { digest: '3550099710' })
    const escrito: unknown[][] = []
    const consola = { error: (...args: unknown[]) => void escrito.push(args) }
    protegerConsolaDeErrores(consola)
    protegerConsolaDeErrores(consola) // envolver dos veces no duplica la limpieza ni la salida
    consola.error(' ⨯', e)
    consola.error(`Error: Failed query: select $1::int\nparams: ${CORREO}`)
    const s = JSON.stringify(escrito)
    expect(escrito).toHaveLength(2)
    expect(s).not.toContain(CORREO)
    expect(s).toContain('22P02')
    expect(s).toContain('3550099710')
  })

  it('job_runs no guarda el correo cuando la tarea falla con un error de la base', async () => {
    await expect(
      ejecutarJob(contexto(db, actorCron), 'prueba-f13', async () => {
        await db.execute(sql`select ${CORREO}::int`)
        return {}
      }),
    ).rejects.toThrow()
    const [fila] = await db.select().from(esquema.jobRuns).where(eq(esquema.jobRuns.job, 'prueba-f13'))
    expect(fila?.estado).toBe('error')
    expect(fila?.error).not.toContain(CORREO)
    expect(fila?.error).toContain('22P02')
  })
})

describe('Folio de error para tickets', () => {
  it('cada error inesperado se registra con un folio que se le puede mostrar al usuario', () => {
    const espia = vi.spyOn(logger, 'error')
    try {
      const folio = registrarErrorInesperado(new Error('falla interna'), { app: 'admin', origen: 'accion' })
      expect(folio).toMatch(/^E-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6}$/)
      expect(espia).toHaveBeenCalledWith(expect.objectContaining({ folio, app: 'admin', origen: 'accion' }), expect.any(String))
    } finally {
      espia.mockRestore()
    }
  })

  it('los folios no se repiten', () => {
    const folios = new Set(Array.from({ length: 500 }, () => crearFolioError()))
    expect(folios.size).toBe(500)
  })
})
