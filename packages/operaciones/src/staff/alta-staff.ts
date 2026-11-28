/**
 * @module @ruiz/operaciones/staff/alta-staff
 * Alta segura de personal interno (`crearStaff`) con contraseña temporal efímera,
 * bandera `requiereCambioPassword`, envío de credenciales y asignación de rol RBAC.
 */

import { randomBytes } from 'node:crypto'
import { ROLES_STAFF, type RolStaff, autorizar } from '@ruiz/auth'
import { type Auth, crearUsuarioConPassword } from '@ruiz/auth/servidor'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { texto } from '../catalogo/esquemas'
import { type Contexto, idDelActor } from '../contexto'
import { enTransaccion } from '../transaccion'
import type { PerfilStaff } from './gestionar-staff'

const { perfilesStaff, usuarios } = esquema

const EntradaAlta = z.strictObject({
  nombre: texto(120).min(2, 'Captura el nombre.'),
  email: z.email().max(254).transform((e) => e.toLowerCase()),
  rol: z.enum(ROLES_STAFF),
})

/**
 * Alta de una persona del staff. La contraseña inicial la genera el servidor y se
 * muestra UNA vez al admin; no se guarda en claro ni se registra en la bitácora.
 * La persona debe activar su 2FA en el primer inicio de sesión.
 */
export async function darDeAltaStaff(ctx: Contexto, auth: Auth, entrada: unknown): Promise<{ perfil: PerfilStaff; passwordInicial: string }> {
  const datos = EntradaAlta.parse(entrada)
  autorizar(ctx.actor, 'administrar_usuarios')

  const [existente] = await ctx.db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.email, datos.email))
  if (existente) throw new ErrorDeNegocio('email_en_uso', 'Ya existe un usuario con ese correo.')

  const passwordInicial = randomBytes(15).toString('base64url') // 20 caracteres, ~120 bits
  // Better Auth escribe con su propia conexión. Si el paso siguiente falla queda un usuario
  // sin perfil, que no puede entrar a nada (`sin_perfil`).
  const usuarioId = await crearUsuarioConPassword(auth, { nombre: datos.nombre, email: datos.email, password: passwordInicial })
  const marcado = await enTransaccion(ctx, async (tx) => {
    const [creado] = await tx
      .insert(perfilesStaff)
      .values({
        usuarioId,
        rol: datos.rol,
        activo: true,
        requiereCambioPassword: true,
        createdBy: idDelActor(ctx.actor),
        createdAt: ctx.ahora,
        updatedAt: ctx.ahora,
      })
      .returning()
    return creado!
  })
  return { perfil: marcado, passwordInicial }
}

export interface FilaStaff {
  usuarioId: string
  nombre: string
  email: string
  rol: RolStaff
  activo: boolean
  dosFactores: boolean
}

/** Lista todo el personal interno (`perfiles_staff`) con su rol vigente, estado activo y estatus 2FA. */
export async function listarStaff(ctx: Contexto): Promise<FilaStaff[]> {
  autorizar(ctx.actor, 'administrar_usuarios')
  const filas = await ctx.db
    .select({
      usuarioId: usuarios.id,
      nombre: usuarios.name,
      email: usuarios.email,
      rol: perfilesStaff.rol,
      activo: perfilesStaff.activo,
      dosFactores: usuarios.twoFactorEnabled,
    })
    .from(perfilesStaff)
    .innerJoin(usuarios, eq(usuarios.id, perfilesStaff.usuarioId))
    .orderBy(asc(usuarios.name))
  return filas.map((f) => ({ ...f, dosFactores: f.dosFactores === true }))
}
