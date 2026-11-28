import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { leerEnv } from '@ruiz/config/env'
import { esquema } from '@ruiz/db'
import { prepararBaseDePrueba } from '@ruiz/db/pruebas'
import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  apartarLote,
  crearCliente,
  registrarPagoCaja,
  verDatosSensibles,
  verificarSaludSistema,
} from '../src'
import {
  AHORA,
  LLAVE_PRUEBA_HMAC,
  LLAVE_PRUEBA_V1,
  contexto,
  crearDesarrolloDePrueba,
  crearLoteDePrueba,
  crearStaffDePrueba,
  usarBase,
} from './apoyo'

const { db } = usarBase()

const BASE_PROD = {
  NODE_ENV: 'production' as const,
  DATABASE_URL: 'postgresql://ruiz:clave@db.interna:5432/ruiz',
  BETTER_AUTH_SECRET: 'secreto-produccion-muy-largo-minimo-32-chars',
  ADMIN_URL: 'https://admin.ruiz.example',
  PORTAL_URL: 'https://portal.ruiz.example',
  LLAVES_CIFRADO: `v1:${LLAVE_PRUEBA_V1}`,
  LLAVE_HMAC: LLAVE_PRUEBA_HMAC,
  CRON_SECRET: 'secreto-cron-produccion-minimo-32-chars',
  QUENTLI_API_URL: 'https://api.quentli.example',
  QUENTLI_API_KEY: 'qk_live_test_secret_value',
  QUENTLI_WEBHOOK_SECRET: 'qwh_live_secret_123456',
  SMTP_HOST: 'smtp.ruiz.example',
}

describe('contratos de configuración (@ruiz/config/env)', () => {
  it('valida entorno desarrollo mínimo y entorno producción completo', () => {
    const dev = leerEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgres://ruiz:ruiz@127.0.0.1:5433/ruiz',
      BETTER_AUTH_SECRET: 'secreto-desarrollo-minimo-32-caracteres-1',
      ADMIN_URL: 'http://localhost:3000',
      PORTAL_URL: 'http://localhost:3001',
      LLAVES_CIFRADO: `v1:${LLAVE_PRUEBA_V1}`,
      LLAVE_HMAC: LLAVE_PRUEBA_HMAC,
      CRON_SECRET: 'cron-desarrollo-minimo-32-caracteres-123',
    })
    expect(dev.STORAGE_PROVIDER).toBe('local')

    const prod = leerEnv(BASE_PROD)
    expect(prod.NODE_ENV).toBe('production')
    expect(prod.ADMIN_URL).toBe('https://admin.ruiz.example')
  })

  it('rechaza llaves débiles o duplicadas y nunca filtra valores secretos en mensajes de error', () => {
    expect(() => leerEnv({ ...BASE_PROD, LLAVES_CIFRADO: 'v1:corta' })).toThrow('LLAVES_CIFRADO')
    expect(() => leerEnv({ ...BASE_PROD, LLAVES_CIFRADO: `v1:${LLAVE_PRUEBA_V1},v1:${LLAVE_PRUEBA_V1}` })).toThrow('repite una versión')

    const secretoInvalido = 'TOKEN_SECRETO_QUE_NO_DEBE_SALIR_EN_ERROR'
    try {
      leerEnv({ ...BASE_PROD, BETTER_AUTH_SECRET: 'corto', QUENTLI_API_KEY: secretoInvalido })
      throw new Error('Debió rechazar BETTER_AUTH_SECRET corto')
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      expect(msg).toContain('BETTER_AUTH_SECRET')
      expect(msg).not.toContain(secretoInvalido)
    }
  })

  it('exige secretos de pasarela, S3 y orígenes separados en producción', () => {
    expect(() => leerEnv({ ...BASE_PROD, QUENTLI_API_KEY: undefined })).toThrow('QUENTLI_API_KEY')
    expect(() => leerEnv({ ...BASE_PROD, PORTAL_URL: BASE_PROD.ADMIN_URL })).toThrow('orígenes distintos')
    expect(() => leerEnv({ ...BASE_PROD, STORAGE_PROVIDER: 's3' })).toThrow('STORAGE_S3_BUCKET')

    const conS3 = leerEnv({
      ...BASE_PROD,
      STORAGE_PROVIDER: 's3',
      STORAGE_S3_ENDPOINT: 'https://s3.ejemplo.local',
      STORAGE_S3_REGION: 'auto',
      STORAGE_S3_BUCKET: 'ruiz-privado',
      STORAGE_S3_ACCESS_KEY_ID: 'ak_ejemplo',
      STORAGE_S3_SECRET_ACCESS_KEY: 'sk_ejemplo',
    })
    expect(conS3.STORAGE_PROVIDER).toBe('s3')
  })
})

describe('integridad de migraciones y candados de base (@ruiz/db)', () => {
  it('el journal de migraciones tiene índices consecutivos y todos sus SQL existen en disco', () => {
    const dirMigraciones = fileURLToPath(new URL('../../db/migraciones', import.meta.url))
    const journalPath = path.join(dirMigraciones, 'meta', '_journal.json')
    const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as {
      entries: { idx: number; tag: string }[]
    }

    expect(journal.entries.length).toBeGreaterThanOrEqual(11)
    journal.entries.forEach((entry, i) => {
      expect(entry.idx).toBe(i)
      const sqlFile = path.join(dirMigraciones, `${entry.tag}.sql`)
      const snapFile = path.join(dirMigraciones, 'meta', `${String(entry.idx).padStart(4, '0')}_snapshot.json`)
      expect(existsSync(sqlFile)).toBe(true)
      expect(existsSync(snapFile)).toBe(true)
    })
  })

  it('prepararBaseDePrueba rechaza borrar una BD cuyo nombre no termina en _test, _ci o _e2e', async () => {
    const previa = process.env.DATABASE_URL_TEST
    process.env.DATABASE_URL_TEST = 'postgres://ruiz:ruiz@127.0.0.1:5433/ruiz_produccion'
    try {
      await expect(prepararBaseDePrueba()).rejects.toThrow('_test, _ci o _e2e')
    } finally {
      if (previa === undefined) delete process.env.DATABASE_URL_TEST
      else process.env.DATABASE_URL_TEST = previa
    }
  })

  it('PostgreSQL impone inmutabilidad en audit_log y unicidad de venta vigente por lote (ventas_un_lote_vigente)', async () => {
    const admin = await crearStaffDePrueba(db, 'admin')
    const ctxAdmin = contexto(db, admin)
    const dev = await crearDesarrolloDePrueba(db, admin, { clave: 'CND1' })
    const lote = await crearLoteDePrueba(db, admin, dev.id)
    const cli = await crearCliente(ctxAdmin, {
      nombre: 'Inmutable',
      apellidoPaterno: 'Prueba',
      curp: 'PUIN900101HJCLRN01',
    })

    // Genera registro en audit_log vía lectura sensible y movimiento financiero
    await verDatosSensibles(ctxAdmin, { clienteId: cli.id })
    const v1 = await apartarLote(ctxAdmin, { loteId: lote.id, clienteId: cli.id })
    await registrarPagoCaja(ctxAdmin, { ventaId: v1.id, monto: '2,000.00', formaPago: 'efectivo' })

    const [ultimoAudit] = await db.select({ id: esquema.auditLog.id }).from(esquema.auditLog).limit(1)
    expect(ultimoAudit?.id).toBeGreaterThan(0)
    await expect(db.execute(sql`UPDATE audit_log SET accion = 'alterada' WHERE id = ${ultimoAudit!.id}`)).rejects.toThrow()
    await expect(db.execute(sql`DELETE FROM audit_log WHERE id = ${ultimoAudit!.id}`)).rejects.toThrow()

    // Intentar insertar directamente segunda venta apartada sobre el mismo lote viola ventas_un_lote_vigente
    await expect(
      db.insert(esquema.ventas).values({
        loteId: lote.id,
        clienteId: cli.id,
        origen: 'staff',
        precioListaCentavos: 30_000_000,
        precioCentavos: 30_000_000,
        apartadoCentavos: 200_000,
        apartadoVenceAt: AHORA,
      }),
    ).rejects.toThrow()
  })
})

describe('sonda operativa /api/salud (verificarSaludSistema)', () => {
  it('reporta ok=true con latencia medida sobre PostgreSQL y degrade controlado ok=false ante error de BD', async () => {
    const sano = await verificarSaludSistema({
      db,
      almacenamientoTipo: 'local',
      pasarelaConfigurada: true,
      servicio: 'portal',
    })
    expect(sano.ok).toBe(true)
    expect(sano.db).toBe('ok')
    expect(sano.servicio).toBe('portal')
    expect(sano.almacenamiento).toBe('local')
    expect(sano.pasarelaConfigurada).toBe(true)
    expect(sano.latenciaDbMs).toBeGreaterThanOrEqual(0)
    expect(Number.isNaN(Date.parse(sano.timestamp))).toBe(false)

    const caido = await verificarSaludSistema({
      db: {
        execute: () => Promise.reject(new Error('connection refused')),
      },
      almacenamientoTipo: 's3',
      pasarelaConfigurada: false,
      servicio: 'admin',
    })
    expect(caido.ok).toBe(false)
    expect(caido.db).toBe('error')
    expect(caido.servicio).toBe('admin')
    expect(caido.almacenamiento).toBe('s3')
    expect(caido.pasarelaConfigurada).toBe(false)
  })
})
