import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { crearServicioAlmacenamiento, resolverDirectorioAlmacenamiento } from '../src'

const AHORA = new Date('2026-11-17T18:00:00Z')
const PDF = new TextEncoder().encode('%PDF-1.4\n%%EOF')

// Las mismas variables que leen las apps, con valores ficticios.
const envLocal: Parameters<typeof crearServicioAlmacenamiento>[0] = {
  STORAGE_PROVIDER: 'local',
  STORAGE_LOCAL_DIR: '.storage',
  STORAGE_URL_SECRET: 'secreto-url-pruebas-de-32-caracteres-xyz',
  BETTER_AUTH_SECRET: 'secreto-ficticio-de-pruebas-de-32-caracteres',
  STORAGE_S3_ENDPOINT: undefined,
  STORAGE_S3_REGION: undefined,
  STORAGE_S3_BUCKET: undefined,
  STORAGE_S3_ACCESS_KEY_ID: undefined,
  STORAGE_S3_SECRET_ACCESS_KEY: undefined,
}

describe('almacenamiento local compartido por el admin y el portal', () => {
  // Monorepo de juguete: la raíz se reconoce por su pnpm-workspace.yaml.
  let raiz = ''
  const carpetaApp = (app: 'admin' | 'portal') => path.join(raiz, 'apps', app)

  beforeAll(async () => {
    raiz = await mkdtemp(path.join(os.tmpdir(), 'ruiz-monorepo-'))
    await writeFile(path.join(raiz, 'pnpm-workspace.yaml'), 'packages:\n  - apps/*\n')
    await mkdir(carpetaApp('admin'), { recursive: true })
    await mkdir(carpetaApp('portal'), { recursive: true })
  })

  afterAll(async () => {
    await rm(raiz, { recursive: true, force: true })
  })

  it('una ruta relativa se resuelve desde la raíz del monorepo, no desde la carpeta de cada app', () => {
    expect(resolverDirectorioAlmacenamiento('.storage', carpetaApp('admin'))).toBe(path.join(raiz, '.storage'))
    expect(resolverDirectorioAlmacenamiento('.storage', carpetaApp('portal'))).toBe(path.join(raiz, '.storage'))
  })

  it('lo que guarda el admin lo descarga el portal con la URL firmada', async () => {
    const admin = crearServicioAlmacenamiento(envLocal, { desde: carpetaApp('admin') })
    const portal = crearServicioAlmacenamiento(envLocal, { desde: carpetaApp('portal') })

    await admin.guardar({ clave: 'contratos/prueba.pdf', bytes: PDF, mime: 'application/pdf' })
    expect(existsSync(path.join(raiz, '.storage', 'contratos', 'prueba.pdf'))).toBe(true)
    const url = await admin.urlFirmada({ clave: 'contratos/prueba.pdf', nombreDescarga: 'contrato.pdf', mime: 'application/pdf', ahora: AHORA })
    const verificado = portal.verificarTokenLocal?.(url.split('/').pop()!, AHORA)

    expect(verificado?.clave).toBe('contratos/prueba.pdf')
    expect(await portal.leer('contratos/prueba.pdf')).toEqual(PDF)
  })

  it('una ruta absoluta se respeta', () => {
    const absoluta = path.join(raiz, 'otra', 'carpeta')
    expect(resolverDirectorioAlmacenamiento(absoluta, carpetaApp('admin'))).toBe(absoluta)
  })

  it('fuera de un monorepo se resuelve desde la carpeta dada, como path.resolve', async () => {
    const suelta = await mkdtemp(path.join(os.tmpdir(), 'ruiz-sin-monorepo-'))
    try {
      expect(resolverDirectorioAlmacenamiento('.storage', suelta)).toBe(path.join(suelta, '.storage'))
    } finally {
      await rm(suelta, { recursive: true, force: true })
    }
  })

  it('por defecto busca la raíz desde la carpeta de trabajo: en este repo es ruiz-v2/.storage', () => {
    const esperada = fileURLToPath(new URL('../../../.storage', import.meta.url))
    // path.relative ignora mayúsculas en Windows (la letra de unidad puede venir como c: o C:).
    expect(path.relative(esperada, resolverDirectorioAlmacenamiento('.storage'))).toBe('')
  })
})
