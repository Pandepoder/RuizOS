import { crearDb, esquema } from '@ruiz/db'
import { and, eq, isNull } from 'drizzle-orm'

async function main() {
  const tokenHash = process.env.TOKEN_HASH
  if (!tokenHash) throw new Error('Falta TOKEN_HASH')
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Falta DATABASE_URL')

  const { db, cerrar } = crearDb(url, { max: 1 })
  try {
    // Proyectos E2E previos consumen el cupo de 10 logins/min desde 127.0.0.1.
    await db.delete(esquema.limitesPeticiones)
    await db
      .update(esquema.invitacionesPortal)
      .set({ tokenHash })
      .where(and(eq(esquema.invitacionesPortal.clienteId, 1), isNull(esquema.invitacionesPortal.usadaAt), isNull(esquema.invitacionesPortal.revocadaAt)))
  } finally {
    await cerrar()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
