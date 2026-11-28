import { createHmac } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  LIMITE_BYTES_DOCUMENTO,
  celdaCsv,
  crearAlmacenamientoLocal,
  crearCifrador,
  decodificarCsv,
  normalizarIp,
  validarArchivoSubido,
} from '../src'
import { leerCsv } from '../src/catalogo/csv'
import { limpiarNombreArchivo } from '../src/infra/almacenamiento'

const LLAVE_V1 = Buffer.alloc(32, 11).toString('base64')
const LLAVE_V2 = Buffer.alloc(32, 22).toString('base64')
const LLAVE_HMAC = Buffer.alloc(32, 33).toString('base64')

describe('normalizarIp (regresión para columnas inet en Postgres)', () => {
  it('extrae la primera IP limpia en encabezados proxy y retira puertos', () => {
    expect(normalizarIp('192.0.2.44')).toBe('192.0.2.44')
    expect(normalizarIp('203.0.113.10, 10.0.0.1')).toBe('203.0.113.10')
    expect(normalizarIp('198.51.100.7:54321')).toBe('198.51.100.7')
    expect(normalizarIp('[2001:db8::1]:8443')).toBe('2001:db8::1')
    expect(normalizarIp('2001:db8::2')).toBe('2001:db8::2')
  })

  it('devuelve undefined para cadenas vacías o no válidas', () => {
    expect(normalizarIp(undefined)).toBeUndefined()
    expect(normalizarIp(null)).toBeUndefined()
    expect(normalizarIp('')).toBeUndefined()
    expect(normalizarIp('   ')).toBeUndefined()
    expect(normalizarIp('unknown')).toBeUndefined()
    expect(normalizarIp('999.999.999.999')).toBeUndefined()
  })
})

describe('crearCifrador (AES-256-GCM y rotación sin BD)', () => {
  it('cifra con nonce aleatorio, soporta rotación v1 -> v2 y rechaza manipulación', () => {
    const c1 = crearCifrador({ llaves: [['v1', LLAVE_V1]], llaveHmac: LLAVE_HMAC })
    const textoA = c1.cifrar('ABC123456')
    const textoB = c1.cifrar('ABC123456')
    expect(textoA).not.toBe(textoB)
    expect(c1.descifrar(textoA)).toBe('ABC123456')

    const c2 = crearCifrador({
      llaves: [
        ['v1', LLAVE_V1],
        ['v2', LLAVE_V2],
      ],
      llaveHmac: LLAVE_HMAC,
    })
    expect(c2.descifrar(textoA)).toBe('ABC123456')
    expect(c2.estaDesactualizado(textoA)).toBe(true)

    const migrado = c2.cifrar(c2.descifrar(textoA))
    expect(migrado.startsWith('v2.')).toBe(true)
    expect(c2.estaDesactualizado(migrado)).toBe(false)
    expect(() => c1.descifrar(migrado)).toThrow()

    const partes = migrado.split('.')
    const cuerpoAlterado = `${partes[3]!.slice(0, -1)}${partes[3]!.endsWith('A') ? 'B' : 'A'}`
    expect(() => c2.descifrar([partes[0], partes[1], partes[2], cuerpoAlterado].join('.'))).toThrow()
  })

  it('rechaza configuración con llaves débiles o duplicadas con HMAC', () => {
    expect(() => crearCifrador({ llaves: [['v1', 'corta']], llaveHmac: LLAVE_HMAC })).toThrow()
    expect(() => crearCifrador({ llaves: [['v1', LLAVE_V1]], llaveHmac: LLAVE_V1 })).toThrow()
  })
})

describe('utilidades CSV (inyección de fórmulas, encoding y comillas)', () => {
  it('neutraliza celdas con fórmulas peligrosas y escapa comillas/comas', () => {
    expect(celdaCsv('=cmd|calc')).toBe("'=cmd|calc")
    expect(celdaCsv('+1+1')).toBe("'+1+1")
    expect(celdaCsv('-2*3')).toBe("'-2*3")
    expect(celdaCsv('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)")
    expect(celdaCsv('\t=IMPORTXML()')).toBe("'\t=IMPORTXML()")
    expect(celdaCsv('Juan, "El Socio"')).toBe('"Juan, ""El Socio"""')
  })

  it('decodifica UTF-8 con BOM y respaldo Windows-1252, y parsea líneas con CRLF', () => {
    expect(decodificarCsv(new Uint8Array([0xef, 0xbb, 0xbf, 0x64, 0x75, 0x65, 0xc3, 0xb1, 0x6f]))).toBe('dueño')
    expect(decodificarCsv(new Uint8Array([0x64, 0x75, 0x65, 0xf1, 0x6f]))).toBe('dueño')
    expect(leerCsv('col1,col2\r\n"hola, mundo","dijo ""ok"""\r\n1,2', { maxFilas: 10, maxColumnas: 5 })).toEqual([
      ['col1', 'col2'],
      ['hola, mundo', 'dijo "ok"'],
      ['1', '2'],
    ])
  })
})

describe('validarArchivoSubido y limpiarNombreArchivo (magic bytes y path traversal)', () => {
  it('acepta PDF, PNG y JPEG válidos por firma binaria real y sanea el nombre', () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
    const resPdf = validarArchivoSubido({ bytes: pdf, nombreOriginal: '../../escritura\\contrato final?.pdf', mimesPermitidos: ['application/pdf'] })
    expect(resPdf.mime).toBe('application/pdf')
    expect(resPdf.extension).toBe('pdf')
    expect(resPdf.nombreSeguro).not.toContain('..')
    expect(resPdf.nombreSeguro).not.toContain('/')
    expect(resPdf.nombreSeguro).not.toContain('\\')

    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])
    expect(validarArchivoSubido({ bytes: png, nombreOriginal: 'comprobante.png' }).mime).toBe('image/png')

    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
    expect(validarArchivoSubido({ bytes: jpg, nombreOriginal: 'ine.jpg' }).mime).toBe('image/jpeg')
    expect(limpiarNombreArchivo('')).toBe('archivo')
  })

  it('rechaza archivos vacíos, ejecutables disfrazados o que exceden LIMITE_BYTES_DOCUMENTO', () => {
    expect(() => validarArchivoSubido({ bytes: new Uint8Array(0), nombreOriginal: 'vacio.pdf' })).toThrow()
    const exeFalso = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00])
    expect(() => validarArchivoSubido({ bytes: exeFalso, nombreOriginal: 'factura.pdf' })).toThrow()
    const exceso = new Uint8Array(LIMITE_BYTES_DOCUMENTO + 1)
    exceso.set([0x25, 0x50, 0x44, 0x46, 0x2d])
    expect(() => validarArchivoSubido({ bytes: exceso, nombreOriginal: 'gigante.pdf' })).toThrow()
  })
})

describe('tokens de almacenamiento local (vinculación por actor y MIME seguro)', () => {
  it('vincula tokens al sujeto autorizado y rechaza MIMEs fuera de la lista blanca', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'ruiz-token-sec-'))
    const secreto = 'secreto-firmado-documentos-32bytes'
    try {
      const alm = crearAlmacenamientoLocal(dir, secreto)
      const ahora = new Date('2026-11-18T12:00:00Z')
      const url = await alm.urlFirmada({
        clave: 'venta/doc-1.pdf',
        nombreDescarga: 'estado.pdf',
        mime: 'application/pdf',
        ahora,
        sujeto: 'cliente:10',
      })
      const token = url.split('/').pop()!

      expect(alm.verificarTokenLocal?.(token, ahora, 'cliente:10')?.clave).toBe('venta/doc-1.pdf')
      expect(alm.verificarTokenLocal?.(token, ahora, 'cliente:11')).toBeNull()
      expect(alm.verificarTokenLocal?.(token, ahora, 'staff:u1')).toBeNull()
      expect(alm.verificarTokenLocal?.(token, ahora)?.clave).toBe('venta/doc-1.pdf')

      const payloadHtml = Buffer.from(
        JSON.stringify({ c: 'venta/doc-1.pdf', n: 'malo.html', m: 'text/html', e: ahora.getTime() + 60_000, s: 'cliente:10' }),
      ).toString('base64url')
      const firmaHtml = createHmac('sha256', secreto).update(payloadHtml).digest('base64url')
      expect(alm.verificarTokenLocal?.(`${payloadHtml}.${firmaHtml}`, ahora, 'cliente:10')).toBeNull()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
