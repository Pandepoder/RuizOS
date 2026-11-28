/**
 * @module @ruiz/operaciones/privacidad/cifrado
 * Primitivas criptográficas LFPDPPP: cifrado autenticado AES-256-GCM con versionado
 * de llave (`CIFRADO_CLAVE_BASE64`) e índice ciego HMAC-SHA256 para búsquedas sin descifrar.
 */

import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'

/**
 * Cifrado de datos RESTRINGIDOS (CURP, RFC, clave de elector) en la aplicación.
 *
 * - AES-256-GCM con IV aleatorio por valor: una fuga del respaldo de la base no expone
 *   identificaciones, y un texto cifrado alterado no descifra.
 * - Cada valor guarda la versión de la llave con la que se cifró (`v2.iv.etiqueta.cifrado`),
 *   para poder rotar llaves sin apagar el sistema.
 * - Para buscar o detectar duplicados se guarda aparte un HMAC-SHA256 con OTRA llave;
 *   el dato en claro nunca se indexa.
 */
const MAGIC_BINARIO = Buffer.from('RUIZDOC1', 'ascii')

export interface Cifrador {
  cifrar(claro: string): string
  descifrar(cifrado: string): string
  /** Índice de búsqueda exacta. El mismo valor siempre da el mismo índice. */
  indice(claro: string): string
  /** `true` si el valor se cifró con una llave que ya no es la vigente (hay que recifrarlo). */
  estaDesactualizado(cifrado: string): boolean
  /** Cifra bytes binarios (PDF, INE) con AES-256-GCM y cabecera `RUIZDOC1` ligando `contextoAad` (ruta). */
  cifrarBinario(claro: Uint8Array, contextoAad: string): Uint8Array
  /** Descifra bytes con cabecera `RUIZDOC1`, autenticando la versión de llave y `contextoAad`. */
  descifrarBinario(datos: Uint8Array, contextoAad: string): Uint8Array
  /** `true` si el buffer porta la cabecera autenticada `RUIZDOC1`. */
  esBinarioCifrado(datos: Uint8Array): boolean
  /** `true` si el archivo está en claro o fue cifrado con una versión anterior a la vigente. */
  binarioEstaDesactualizado(datos: Uint8Array): boolean
}

/**
 * Construye el motor de cifrado autenticado AES-256-GCM con versión de llave en AAD e índices
 * ciegos HMAC-SHA256 deterministas, validando independencia criptográfica entre llaves.
 */
export function crearCifrador(opciones: { llaves: readonly (readonly [version: string, llaveBase64: string])[]; llaveHmac: string }): Cifrador {
  const llaves = new Map(opciones.llaves.map(([version, llave]) => [version, Buffer.from(llave, 'base64')]))
  const vigente = opciones.llaves.at(-1)?.[0]
  if (!vigente || [...llaves.values()].some((l) => l.length !== 32)) throw new Error('Las llaves de cifrado deben medir 32 bytes')
  const llaveHmac = Buffer.from(opciones.llaveHmac, 'base64')
  if (llaveHmac.length !== 32) throw new Error('La llave HMAC debe medir 32 bytes')
  if ([...llaves.values()].some((l) => l.equals(llaveHmac))) throw new Error('La llave HMAC debe ser distinta de las de cifrado')

  const esBinarioCifrado = (datos: Uint8Array): boolean =>
    datos.byteLength >= 38 && Buffer.from(datos.subarray(0, 8)).equals(MAGIC_BINARIO)

  return {
    cifrar(claro) {
      const iv = randomBytes(12)
      const cifra = createCipheriv('aes-256-gcm', llaves.get(vigente)!, iv)
      // La versión entra como dato autenticado: nadie puede "reetiquetar" un valor a otra llave.
      cifra.setAAD(Buffer.from(vigente))
      const cuerpo = Buffer.concat([cifra.update(claro, 'utf8'), cifra.final()])
      return [vigente, iv.toString('base64url'), cifra.getAuthTag().toString('base64url'), cuerpo.toString('base64url')].join('.')
    },
    descifrar(cifrado) {
      const [version, iv, etiqueta, cuerpo] = cifrado.split('.')
      const llave = version ? llaves.get(version) : undefined
      if (!llave || !iv || !etiqueta || cuerpo === undefined) throw new Error('Valor cifrado ilegible o de una llave que ya no está configurada')
      const descifra = createDecipheriv('aes-256-gcm', llave, Buffer.from(iv, 'base64url'))
      descifra.setAAD(Buffer.from(version!))
      descifra.setAuthTag(Buffer.from(etiqueta, 'base64url'))
      return Buffer.concat([descifra.update(Buffer.from(cuerpo, 'base64url')), descifra.final()]).toString('utf8')
    },
    indice: (claro) => createHmac('sha256', llaveHmac).update(claro, 'utf8').digest('base64url'),
    estaDesactualizado: (cifrado) => cifrado.split('.')[0] !== vigente,
    cifrarBinario(claro, contextoAad) {
      const verBuf = Buffer.from(vigente, 'ascii')
      if (verBuf.length === 0 || verBuf.length > 32) throw new Error('Versión de llave inválida para cifrado binario')
      const iv = randomBytes(12)
      const cifra = createCipheriv('aes-256-gcm', llaves.get(vigente)!, iv)
      cifra.setAAD(Buffer.from(`RUIZDOC1:${vigente}:${contextoAad}`, 'utf8'))
      const cuerpo = Buffer.concat([cifra.update(claro), cifra.final()])
      const tag = cifra.getAuthTag()
      return new Uint8Array(Buffer.concat([MAGIC_BINARIO, Buffer.from([verBuf.length]), verBuf, iv, tag, cuerpo]))
    },
    descifrarBinario(datos, contextoAad) {
      if (!esBinarioCifrado(datos)) throw new Error('Archivo binario sin cabecera autenticada RUIZDOC1')
      const verLen = datos[8]!
      if (verLen === 0 || verLen > 32 || 9 + verLen + 28 > datos.byteLength) {
        throw new Error('Cabecera RUIZDOC1 corrupta o truncada')
      }
      const version = Buffer.from(datos.subarray(9, 9 + verLen)).toString('ascii')
      const llave = llaves.get(version)
      if (!llave) throw new Error(`Llave de cifrado "${version}" no configurada para descifrar archivo`)
      const posIv = 9 + verLen
      const iv = datos.subarray(posIv, posIv + 12)
      const tag = datos.subarray(posIv + 12, posIv + 28)
      const cuerpo = datos.subarray(posIv + 28)
      const descifra = createDecipheriv('aes-256-gcm', llave, iv)
      descifra.setAAD(Buffer.from(`RUIZDOC1:${version}:${contextoAad}`, 'utf8'))
      descifra.setAuthTag(tag)
      return new Uint8Array(Buffer.concat([descifra.update(cuerpo), descifra.final()]))
    },
    esBinarioCifrado,
    binarioEstaDesactualizado(datos) {
      if (!esBinarioCifrado(datos)) return true
      const verLen = datos[8]!
      if (verLen === 0 || verLen > 32 || 9 + verLen > datos.byteLength) return true
      const version = Buffer.from(datos.subarray(9, 9 + verLen)).toString('ascii')
      return version !== vigente
    },
  }
}
