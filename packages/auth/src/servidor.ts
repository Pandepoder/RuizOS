/**
 * @module @ruiz/auth/servidor
 * Integración servidor de Better Auth aislada por aplicación (`ruiz-admin` vs `ruiz-portal`),
 * sin caché en cookies (`cookieCache: false`), rate limiting en Postgres, TOTP obligatorio
 * para staff (`resolverActorStaff` + `requiereCambioPassword`) y consentimiento LFPDPPP para clientes.
 */
import 'server-only'
import { type Db, esquema } from '@ruiz/db'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { twoFactor } from 'better-auth/plugins'
import { and, eq } from 'drizzle-orm'
import type { Actor } from './autorizar'

export const LONGITUD_MINIMA_PASSWORD = 12

export interface OpcionesAuth {
  db: Db
  /** Cada app tiene su instancia, su origen y sus cookies: la sesión del admin no sirve en el portal ni al revés. */
  app: 'admin' | 'portal'
  /** Origen público de la app (https://admin.dominio). */
  urlBase: string
  secreto: string
  /** Habilitar `CF-Connecting-IP` únicamente cuando la app corre detrás de Cloudflare validado. */
  confiarCloudflare?: boolean
  /** Callback opcional para enviar el enlace de recuperación de contraseña sin revelar si el correo existe. */
  enviarRecuperacionPassword?: (datos: { email: string; nombre: string; url: string }) => Promise<void>
}

/**
 * Construye una instancia aislada de Better Auth por aplicación (`admin` o `portal`) con cookies
 * prefijadas, rate limit en PostgreSQL, validación segura de IPs de proxy y soporte TOTP 2FA.
 */
export function crearAuth(o: OpcionesAuth) {
  const https = o.urlBase.startsWith('https://')
  return betterAuth({
    appName: o.app === 'admin' ? 'Ruiz Inmobiliaria · Administración' : 'Ruiz Inmobiliaria',
    baseURL: o.urlBase,
    secret: o.secreto,
    trustedOrigins: [o.urlBase],
    database: drizzleAdapter(o.db, {
      provider: 'pg',
      schema: {
        user: esquema.usuarios,
        session: esquema.sesiones,
        account: esquema.cuentas,
        verification: esquema.verificaciones,
        twoFactor: esquema.dosFactores,
        rateLimit: esquema.limitesPeticiones,
      },
    }),
    emailAndPassword: {
      enabled: true,
      // Sin registro abierto (C-04): el staff lo da de alta un admin; los clientes entran por invitación.
      disableSignUp: true,
      minPasswordLength: LONGITUD_MINIMA_PASSWORD,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      ...(o.app === 'admin'
        ? {
            onPasswordReset: async ({ user }) => {
              await o.db
                .update(esquema.perfilesStaff)
                .set({ requiereCambioPassword: false, updatedAt: new Date() })
                .where(eq(esquema.perfilesStaff.usuarioId, user.id))
            },
          }
        : {}),
      ...(o.enviarRecuperacionPassword
        ? {
            sendResetPassword: async ({ user, url }) => {
              await o.enviarRecuperacionPassword!({ email: user.email, nombre: user.name, url })
            },
          }
        : {}),
    },
    session: {
      expiresIn: 60 * 60 * 12, // 12 h
      updateAge: 60 * 60,
      // Sin caché en cookie: desactivar a alguien o cambiarle el rol surte efecto en la siguiente petición.
      cookieCache: { enabled: false },
    },
    // Aplica a las peticiones HTTP de /api/auth/* (por eso el login se hace desde el navegador
    // contra esas rutas y no con llamadas internas, que se lo saltarían).
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/request-password-reset': { window: 60, max: 5 },
        '/reset-password': { window: 60, max: 10 },
        '/change-password': { window: 60, max: 5 },
        '/two-factor/verify-totp': { window: 60, max: 10 },
        '/two-factor/verify-backup-code': { window: 60, max: 5 },
        '/two-factor/enable': { window: 60, max: 10 },
        '/two-factor/disable': { window: 60, max: 5 },
        '/two-factor/generate-backup-codes': { window: 60, max: 5 },
      },
    },
    advanced: {
      cookiePrefix: `ruiz-${o.app}`,
      useSecureCookies: https,
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure: https },
      ipAddress: {
        ipAddressHeaders: o.confiarCloudflare ? ['cf-connecting-ip', 'x-real-ip', 'x-forwarded-for'] : ['x-real-ip', 'x-forwarded-for'],
      },
    },
    plugins: [twoFactor({ issuer: 'Ruiz Inmobiliaria' })],
  })
}

export type Auth = ReturnType<typeof crearAuth>

export type ResultadoActorStaff =
  | { estado: 'sin_sesion' }
  /** Sesión válida, pero el usuario no es staff activo (cliente, o staff dado de baja). */
  | { estado: 'sin_perfil' }
  /** Staff activo que aún no activa su segundo factor: solo puede ir a activarlo. */
  | { estado: 'falta_2fa'; usuarioId: string }
  | { estado: 'ok'; actor: Extract<Actor, { tipo: 'staff' }>; nombre: string; email: string; requiereCambioPassword?: boolean }

/**
 * De la cookie al Actor del staff. El rol sale SIEMPRE de `perfiles_staff`, en cada
 * petición; nada de lo que el usuario puede editar sobre sí mismo participa (C-03).
 */
export async function resolverActorStaff(auth: Auth, db: Db, headers: Headers): Promise<ResultadoActorStaff> {
  const sesion = await auth.api.getSession({ headers })
  if (!sesion) return { estado: 'sin_sesion' }

  const [fila] = await db
    .select({
      rol: esquema.perfilesStaff.rol,
      requiereCambioPassword: esquema.perfilesStaff.requiereCambioPassword,
      nombre: esquema.usuarios.name,
      dosFactores: esquema.usuarios.twoFactorEnabled,
    })
    .from(esquema.perfilesStaff)
    .innerJoin(esquema.usuarios, eq(esquema.usuarios.id, esquema.perfilesStaff.usuarioId))
    .where(and(eq(esquema.perfilesStaff.usuarioId, sesion.user.id), eq(esquema.perfilesStaff.activo, true)))
  if (!fila) return { estado: 'sin_perfil' }
  if (fila.dosFactores !== true) return { estado: 'falta_2fa', usuarioId: sesion.user.id }

  return {
    estado: 'ok',
    actor: { tipo: 'staff', usuarioId: sesion.user.id, rol: fila.rol, activo: true },
    nombre: fila.nombre,
    email: sesion.user.email,
    ...(fila.requiereCambioPassword ? { requiereCambioPassword: true } : {}),
  }
}

export type ResultadoActorCliente =
  | { estado: 'sin_sesion' }
  /** Sesión válida pero no ligada a un cliente activo (p. ej. usuario de staff o cuenta inactiva). */
  | { estado: 'sin_cliente' }
  /** El cliente aún no acepta la versión vigente del aviso de privacidad (N-06). */
  | { estado: 'falta_consentimiento'; usuarioId: string; clienteId: number; nombre: string }
  | { estado: 'ok'; actor: Extract<Actor, { tipo: 'cliente' }>; nombre: string }

/**
 * De la cookie del portal al Actor del cliente. Exige que exista un expediente activo
 * ligado por invitación (`clientes.usuario_id`) y consentimiento de la versión vigente
 * (y de la huella SHA-256 de su contenido cuando `avisoHashVigente` se especifica).
 */
export async function resolverActorCliente(
  auth: Auth,
  db: Db,
  headers: Headers,
  avisoVersionVigente: string,
  avisoHashVigente?: string,
): Promise<ResultadoActorCliente> {
  const sesion = await auth.api.getSession({ headers })
  if (!sesion) return { estado: 'sin_sesion' }

  const [cliente] = await db
    .select({
      id: esquema.clientes.id,
      nombre: esquema.clientes.nombre,
      apellidoPaterno: esquema.clientes.apellidoPaterno,
      estado: esquema.clientes.estado,
    })
    .from(esquema.clientes)
    .where(and(eq(esquema.clientes.usuarioId, sesion.user.id), eq(esquema.clientes.estado, 'activo')))
  if (!cliente) return { estado: 'sin_cliente' }

  const nombre = `${cliente.nombre} ${cliente.apellidoPaterno}`.trim()
  const filtroConsentimiento = avisoHashVigente
    ? and(
        eq(esquema.consentimientos.clienteId, cliente.id),
        eq(esquema.consentimientos.avisoVersion, avisoVersionVigente),
        eq(esquema.consentimientos.avisoHash, avisoHashVigente),
      )
    : and(eq(esquema.consentimientos.clienteId, cliente.id), eq(esquema.consentimientos.avisoVersion, avisoVersionVigente))
  const [consentimiento] = await db
    .select({ id: esquema.consentimientos.id })
    .from(esquema.consentimientos)
    .where(filtroConsentimiento)
    .limit(1)
  if (!consentimiento) {
    return { estado: 'falta_consentimiento', usuarioId: sesion.user.id, clienteId: cliente.id, nombre }
  }

  return {
    estado: 'ok',
    actor: { tipo: 'cliente', usuarioId: sesion.user.id, clienteId: cliente.id },
    nombre,
  }
}

/**
 * Crea un usuario con contraseña sin pasar por el registro público (que está desactivado).
 * Lo usan el seed, el alta de staff y la aceptación de invitaciones del portal.
 */
export async function crearUsuarioConPassword(auth: Auth, datos: { nombre: string; email: string; password: string }): Promise<string> {
  if (datos.password.length < LONGITUD_MINIMA_PASSWORD) {
    throw new Error(`La contraseña debe tener al menos ${LONGITUD_MINIMA_PASSWORD} caracteres`)
  }
  const ctx = await auth.$context
  const hash = await ctx.password.hash(datos.password)
  const usuario = await ctx.internalAdapter.createUser({ name: datos.nombre, email: datos.email.toLowerCase(), emailVerified: true }, { method: 'admin' })
  await ctx.internalAdapter.linkAccount({ userId: usuario.id, providerId: 'credential', accountId: usuario.id, password: hash })
  return usuario.id
}
