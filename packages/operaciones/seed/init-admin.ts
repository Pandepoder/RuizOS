/**
 * @module @ruiz/operaciones/init-admin
 * Alta idempotente y NO destructiva del primer usuario administrador para servidores limpios
 * (incluyendo `NODE_ENV=production`). Nunca borra tablas ni reemplaza usuarios existentes.
 *
 * Variables leídas de `.env` o del entorno:
 *   - `DATABASE_URL`, `BETTER_AUTH_SECRET`, `ADMIN_URL` (obligatorias)
 *   - `INIT_ADMIN_EMAIL` (o `SEED_ADMIN_EMAIL`)
 *   - `INIT_ADMIN_PASSWORD` (o `SEED_ADMIN_PASSWORD`, mínimo 12 caracteres)
 *   - `INIT_ADMIN_NOMBRE` (opcional, por defecto `"Administrador Principal"`)
 */

import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { LONGITUD_MINIMA_PASSWORD, crearAuth, crearUsuarioConPassword } from '@ruiz/auth/servidor'
import { crearDb, esquema } from '@ruiz/db'
import { and, eq } from 'drizzle-orm'
import { crearCifrador } from '../src'
import { enTransaccion } from '../src/transaccion'

const EMAIL_ADMIN_DEMO = 'admin@ruiz.test'
const PASSWORD_ADMIN_DEMO = 'solo-local-admin-ficticio-2026'

/**
 * Resuelve las credenciales iniciales del primer administrador.
 * En `NODE_ENV=production` prohíbe caer en `SEED_ADMIN_*` y rechaza las credenciales demo.
 */
export function resolverCredencialesAdminInicial(env: Record<string, string | undefined> = process.env): {
  email: string
  password: string
  nombre: string
} {
  const esProduccion = env.NODE_ENV === 'production'
  const emailRaw = esProduccion ? env.INIT_ADMIN_EMAIL : (env.INIT_ADMIN_EMAIL ?? env.SEED_ADMIN_EMAIL)
  const password = (esProduccion ? env.INIT_ADMIN_PASSWORD : (env.INIT_ADMIN_PASSWORD ?? env.SEED_ADMIN_PASSWORD)) ?? ''
  const email = (emailRaw ?? '').trim().toLowerCase()
  const nombre = (env.INIT_ADMIN_NOMBRE ?? 'Administrador Principal').trim() || 'Administrador Principal'

  if (!email) {
    throw new Error(
      esProduccion
        ? 'En producción debes definir INIT_ADMIN_EMAIL explícitamente (sin fallback a SEED_ADMIN_EMAIL).'
        : 'Define INIT_ADMIN_EMAIL (o SEED_ADMIN_EMAIL) para crear el primer administrador.',
    )
  }
  if (esProduccion && (email === EMAIL_ADMIN_DEMO || password === PASSWORD_ADMIN_DEMO)) {
    throw new Error('No se permiten credenciales de demostración en INIT_ADMIN_* cuando NODE_ENV=production.')
  }
  if (password.length < LONGITUD_MINIMA_PASSWORD) {
    throw new Error(`La contraseña inicial (INIT_ADMIN_PASSWORD) debe tener al menos ${LONGITUD_MINIMA_PASSWORD} caracteres.`)
  }
  return { email, password, nombre }
}

function exigir(nombre: string): string {
  const valor = process.env[nombre]?.trim()
  if (!valor) throw new Error(`Falta la variable obligatoria ${nombre}.`)
  return valor
}

function construirCifradorDeContexto() {
  const rawLlaves = process.env.LLAVES_CIFRADO?.trim()
  const rawHmac = process.env.LLAVE_HMAC?.trim()
  if (rawLlaves && rawHmac) {
    return crearCifrador({
      llaves: rawLlaves.split(',').map((par) => par.trim().split(':') as [string, string]),
      llaveHmac: rawHmac,
    })
  }
  return crearCifrador({
    llaves: [['v1', randomBytes(32).toString('base64')]],
    llaveHmac: randomBytes(32).toString('base64'),
  })
}

async function main() {
  const urlDb = exigir('DATABASE_URL')
  const secretoAuth = exigir('BETTER_AUTH_SECRET')
  const adminUrl = exigir('ADMIN_URL')

  const { db, cerrar } = crearDb(urlDb, { max: 2 })
  try {
    const [adminExistente] = await db
      .select({ id: esquema.perfilesStaff.id, usuarioId: esquema.perfilesStaff.usuarioId })
      .from(esquema.perfilesStaff)
      .where(and(eq(esquema.perfilesStaff.rol, 'admin'), eq(esquema.perfilesStaff.activo, true)))
      .limit(1)

    if (adminExistente) {
      console.log(
        JSON.stringify(
          {
            ok: true,
            creado: false,
            motivo: 'ya_existe_admin_activo',
            usuarioId: adminExistente.usuarioId,
          },
          null,
          2,
        ),
      )
      return
    }

    const { email, password, nombre } = resolverCredencialesAdminInicial(process.env)

    const [usuarioExistente] = await db
      .select({ id: esquema.usuarios.id })
      .from(esquema.usuarios)
      .where(eq(esquema.usuarios.email, email))
      .limit(1)

    if (usuarioExistente) {
      console.log(
        JSON.stringify(
          {
            ok: true,
            creado: false,
            motivo: 'correo_ya_registrado',
            email,
          },
          null,
          2,
        ),
      )
      return
    }

    const auth = crearAuth({ db, app: 'admin', urlBase: adminUrl, secreto: secretoAuth })
    const cifrado = construirCifradorDeContexto()
    const sistema = { db, cifrado, actor: { tipo: 'sistema', proceso: 'migracion' } as const, ahora: new Date() }

    const usuarioId = await crearUsuarioConPassword(auth, { nombre, email, password })
    await enTransaccion(sistema, (tx) =>
      tx.insert(esquema.perfilesStaff).values({
        usuarioId,
        rol: 'admin',
        activo: true,
        requiereCambioPassword: true,
      }),
    )

    console.log(
      JSON.stringify(
        {
          ok: true,
          creado: true,
          usuarioId,
          email,
          rol: 'admin',
          requiereCambioPassword: true,
          nota: 'En el primer inicio de sesión deberá activar 2FA TOTP y actualizar su contraseña inicial.',
        },
        null,
        2,
      ),
    )
  } finally {
    await cerrar()
  }
}

const esEntradaCli =
  typeof process.argv[1] === 'string' && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url

if (esEntradaCli) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
