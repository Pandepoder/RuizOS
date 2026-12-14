import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { crearAuth, resolverActorCliente } from '@ruiz/auth/servidor'
import { esquema } from '@ruiz/db'
import { ErrorDeNegocio } from '@ruiz/dominio'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import {
  AVISO_PRIVACIDAD_ACTUAL,
  TIEMPO_MINIMO_FORMULARIO_MS,
  aceptarInvitacionPortal,
  calcularHashContenidoAviso,
  crearAlmacenamientoLocal,
  crearCliente,
  crearCorreoEnMemoria,
  crearInvitacionPortal,
  enviarMensajeSoporte,
  obtenerAvisoPrivacidadVigente,
  obtenerPdfAvisoPrivacidadCacheado,
  registrarConsentimientoActualizacion,
} from '../src'
import { AHORA, contexto, crearStaffDePrueba, usarBase } from './apoyo'

const { consentimientos, prospectos, ticketsSoporte } = esquema
const { db } = usarBase()

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

function contrasteContraBlanco(hex: string): number {
  const limpio = hex.trim().replace(/^#/, '')
  const canales = [0, 2, 4].map((i) => {
    const v = parseInt(limpio.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  const lum = 0.2126 * canales[0]! + 0.7152 * canales[1]! + 0.0722 * canales[2]!
  return 1.05 / (lum + 0.05)
}

describe('P6-C — Hash de aviso en consentimientos (M-42), caché PDF aviso (M-43), anti-spam público (M-44) y WCAG (M-45)', () => {
  it('1. (M-42) guarda SHA-256 del contenido del aviso en consentimientos, rechaza hash obsoleto y exige re-consentimiento al cambiar contenido', async () => {
    const hashBase = calcularHashContenidoAviso(AVISO_PRIVACIDAD_ACTUAL)
    expect(hashBase).toMatch(/^[a-f0-9]{64}$/)

    const hashModificado = calcularHashContenidoAviso({
      ...AVISO_PRIVACIDAD_ACTUAL,
      finalidadesPrimarias: [...AVISO_PRIVACIDAD_ACTUAL.finalidadesPrimarias, 'Finalidad legal nueva.'],
    })
    expect(hashModificado).not.toBe(hashBase)

    const vigente = await obtenerAvisoPrivacidadVigente(db)
    expect(vigente.contenidoHash).toBe(hashBase)

    const admin = await crearStaffDePrueba(db, 'admin')
    const cli = await crearCliente(contexto(db, admin), {
      nombre: 'Elena',
      apellidoPaterno: 'Consentimiento',
      email: 'elena.aviso@ruiz.test',
    })
    const correo = crearCorreoEnMemoria()
    const inv = await crearInvitacionPortal(contexto(db, admin), correo, 'http://localhost:3001', { clienteId: cli.id })
    const token = new URL(inv.urlInvitacion).searchParams.get('token')!
    const authPortal = crearAuth({ db, app: 'portal', urlBase: 'http://localhost:3001', secreto: 'secreto-pruebas-p6c-32-caracteres-ok' })

    // Rechaza si el formulario envía un hash de contenido que no corresponde al aviso vigente
    await expect(
      aceptarInvitacionPortal(
        contexto(db, { tipo: 'sistema', proceso: 'migracion' }),
        authPortal,
        {
          token,
          password: 'PasswordSegura1234',
          aceptaAviso: true,
          aceptaFinalidadesSecundarias: false,
          avisoVersion: vigente.version,
          avisoHash: hashModificado,
        },
        vigente.version,
      ),
    ).rejects.toThrow(ErrorDeNegocio)

    // Con hash vigente, activa la cuenta y persiste avisoHash en consentimientos
    const activada = await aceptarInvitacionPortal(
      contexto(db, { tipo: 'sistema', proceso: 'migracion' }),
      authPortal,
      {
        token,
        password: 'PasswordSegura1234',
        aceptaAviso: true,
        aceptaFinalidadesSecundarias: false,
        avisoVersion: vigente.version,
        avisoHash: hashBase,
      },
      vigente.version,
    )

    const cons = await db.select().from(consentimientos).where(eq(consentimientos.clienteId, cli.id))
    expect(cons).toHaveLength(1)
    expect(cons[0]?.avisoHash).toBe(hashBase)

    // registrarConsentimientoActualizacion también persiste el hash
    await registrarConsentimientoActualizacion(
      contexto(db, { tipo: 'cliente', usuarioId: activada.usuarioId, clienteId: cli.id }),
      {
        aceptaAviso: true,
        aceptaFinalidadesSecundarias: true,
        avisoVersion: vigente.version,
        avisoHash: hashBase,
      },
      vigente.version,
    )
    const consActualizados = await db.select().from(consentimientos).where(eq(consentimientos.clienteId, cli.id))
    expect(consActualizados).toHaveLength(2)
    expect(consActualizados[1]?.avisoHash).toBe(hashBase)

    // resolverActorCliente exige re-consentimiento si cambia el hash del texto bajo la misma etiqueta de versión
    const loginRes = await authPortal.api.signInEmail({
      body: { email: 'elena.aviso@ruiz.test', password: 'PasswordSegura1234' },
      asResponse: true,
    })
    const cookie = loginRes.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    const headers = new Headers({ cookie })

    expect((await resolverActorCliente(authPortal, db, headers, vigente.version, hashBase)).estado).toBe('ok')
    expect((await resolverActorCliente(authPortal, db, headers, vigente.version, hashModificado)).estado).toBe('falta_consentimiento')
  })

  it('2. (M-43) cachea el PDF del aviso por contenido en almacenamiento compartido, devuelve ETag y limita peticiones por IP', async () => {
    const dirTmp = await mkdtemp(path.join(tmpdir(), 'ruiz-p6c-aviso-'))
    try {
      const almacenamiento = crearAlmacenamientoLocal(dirTmp, 'secreto-url-prueba-p6c-32-caracteres')

      const primero = await obtenerPdfAvisoPrivacidadCacheado({
        db,
        almacenamiento,
        ip: '203.0.113.43',
        ahora: AHORA,
      })
      expect(primero.desdeCache).toBe(false)
      expect(Buffer.from(primero.pdf.subarray(0, 5)).toString('ascii')).toBe('%PDF-')
      expect(primero.etag).toMatch(/^"aviso-[a-f0-9]{24}"$/)

      const segundo = await obtenerPdfAvisoPrivacidadCacheado({
        db,
        almacenamiento,
        ip: '203.0.113.43',
        ahora: AHORA,
      })
      expect(segundo.desdeCache).toBe(true)
      expect(segundo.etag).toBe(primero.etag)
      expect(Buffer.from(segundo.pdf).equals(Buffer.from(primero.pdf))).toBe(true)

      // Exceder el límite por IP (20 en 60 s) debe bloquear con limite_peticiones
      for (let i = 0; i < 18; i++) {
        await obtenerPdfAvisoPrivacidadCacheado({
          db,
          almacenamiento,
          ip: '203.0.113.43',
          ahora: AHORA,
        })
      }
      await expect(
        obtenerPdfAvisoPrivacidadCacheado({
          db,
          almacenamiento,
          ip: '203.0.113.43',
          ahora: AHORA,
        }),
      ).rejects.toThrow(ErrorDeNegocio)
    } finally {
      await rm(dirTmp, { recursive: true, force: true })
    }

    const rutaPdfSrc = await readFile(path.join(RAIZ, 'apps/portal/src/app/aviso-de-privacidad/pdf/route.ts'), 'utf8')
    expect(rutaPdfSrc).toContain('obtenerPdfAvisoPrivacidadCacheado')
    expect(rutaPdfSrc).toContain('if-none-match')
    expect(rutaPdfSrc).toContain('304')
    expect(rutaPdfSrc).toContain('Cache-Control')
    expect(rutaPdfSrc).toContain('ETag')
  })

  it('3. (M-44) enviarMensajeSoporte aplica honeypot, tiempo mínimo de llenado y límite por correo electrónico además de IP', async () => {
    expect(TIEMPO_MINIMO_FORMULARIO_MS).toBeGreaterThanOrEqual(1000)

    const correo = crearCorreoEnMemoria()
    const baseEntrada = {
      nombre: 'Visitante Prueba',
      email: 'visitante.antispam@ruiz.test',
      asunto: 'Información de terrenos',
      mensaje: 'Quisiera agendar un recorrido esta semana en el desarrollo.',
      aceptaAviso: true,
    }

    // 1. Honeypot lleno -> rechazo inmediato sin crear registros ni correo
    await expect(
      enviarMensajeSoporte({
        db,
        correo,
        para: 'soporte@ruiz.test',
        ip: '198.51.100.1',
        ahora: AHORA,
        entrada: {
          ...baseEntrada,
          sitioWeb: 'https://bot-spam.invalid',
          formularioIniciadoMs: AHORA.getTime() - 10_000,
        },
        exigirAviso: true,
      }),
    ).rejects.toThrow(ErrorDeNegocio)
    expect(await db.select().from(ticketsSoporte)).toHaveLength(0)
    expect(await db.select().from(prospectos)).toHaveLength(0)
    expect(correo.enviados).toHaveLength(0)

    // 2. Envío demasiado rápido (< tiempo mínimo) -> rechazo
    await expect(
      enviarMensajeSoporte({
        db,
        correo,
        para: 'soporte@ruiz.test',
        ip: '198.51.100.2',
        ahora: AHORA,
        entrada: {
          ...baseEntrada,
          sitioWeb: '',
          formularioIniciadoMs: AHORA.getTime() - 200,
        },
        exigirAviso: true,
      }),
    ).rejects.toThrow(ErrorDeNegocio)
    expect(await db.select().from(ticketsSoporte)).toHaveLength(0)

    // 3. Tope por correo (3 cada 10 min) aun cambiando de IP en cada intento
    for (let i = 1; i <= 3; i++) {
      const ok = await enviarMensajeSoporte({
        db,
        correo,
        para: 'soporte@ruiz.test',
        ip: `198.51.100.${10 + i}`,
        ahora: AHORA,
        entrada: {
          ...baseEntrada,
          sitioWeb: '',
          formularioIniciadoMs: AHORA.getTime() - 5_000,
        },
        exigirAviso: true,
      })
      expect(ok.ticketId).toBeGreaterThan(0)
    }

    // El 4.º intento desde otra IP para el mismo correo debe rechazarse por límite de correo
    await expect(
      enviarMensajeSoporte({
        db,
        correo,
        para: 'soporte@ruiz.test',
        ip: '198.51.100.99',
        ahora: AHORA,
        entrada: {
          ...baseEntrada,
          sitioWeb: '',
          formularioIniciadoMs: AHORA.getTime() - 5_000,
        },
        exigirAviso: true,
      }),
    ).rejects.toThrow(ErrorDeNegocio)
  })

  it('4. (M-45) @ruiz/ui cumple borde >= 3:1 en campos, pausa manual persistente en carrusel y mapa sin role="img" con roving tabindex', async () => {
    const estilos = await readFile(path.join(RAIZ, 'packages/ui/src/estilos.css'), 'utf8')
    const matchToken = estilos.match(/--color-borde-control:\s*(#[0-9a-fA-F]{6})\s*;/)
    expect(matchToken).not.toBeNull()
    expect(contrasteContraBlanco(matchToken![1]!)).toBeGreaterThanOrEqual(3.0)

    const campoSrc = await readFile(path.join(RAIZ, 'packages/ui/src/campo.tsx'), 'utf8')
    expect(campoSrc).toContain('border-borde-control')

    const galeriaSrc = await readFile(path.join(RAIZ, 'packages/ui/src/galeria.tsx'), 'utf8')
    expect(galeriaSrc).toContain('pausaManual')
    expect(galeriaSrc).toContain('setPausaManual')

    const mapaSrc = await readFile(path.join(RAIZ, 'packages/ui/src/mapa-lotes.tsx'), 'utf8')
    expect(mapaSrc).not.toContain('role="img"')
    expect(mapaSrc).toContain('role="group"')
    expect(mapaSrc).toContain('ArrowRight')
    expect(mapaSrc).toContain('ArrowLeft')
    expect(mapaSrc).toContain('Home')
    expect(mapaSrc).toContain('End')
  })

  it('5. (M-42 + M-44) las páginas y formularios públicos del portal integran avisoHash, honeypot y formularioIniciadoMs', async () => {
    const [avisoPage, consentPage, invForm, accionesPortal, soportePage, contactoRi, camposAntispam, mapaPortal] =
      await Promise.all([
        readFile(path.join(RAIZ, 'apps/portal/src/app/aviso-de-privacidad/page.tsx'), 'utf8'),
        readFile(path.join(RAIZ, 'apps/portal/src/app/consentimiento/page.tsx'), 'utf8'),
        readFile(path.join(RAIZ, 'apps/portal/src/app/aceptar-invitacion/formulario.tsx'), 'utf8'),
        readFile(path.join(RAIZ, 'apps/portal/src/acciones/portal.ts'), 'utf8'),
        readFile(path.join(RAIZ, 'apps/portal/src/app/soporte/page.tsx'), 'utf8'),
        readFile(path.join(RAIZ, 'apps/portal/src/componentes/formulario-contacto-ri.tsx'), 'utf8'),
        readFile(path.join(RAIZ, 'apps/portal/src/componentes/campos-antispam.tsx'), 'utf8'),
        readFile(path.join(RAIZ, 'apps/portal/src/componentes/mapa-desarrollo-portal.tsx'), 'utf8'),
      ])

    expect(avisoPage).toContain('contenidoHash')
    expect(consentPage).toContain('name="avisoHash"')
    expect(invForm).toContain('name="avisoHash"')
    expect(accionesPortal).toContain('avisoHash')
    expect(accionesPortal).toContain('sitioWeb')
    expect(accionesPortal).toContain('formularioIniciadoMs')
    expect(soportePage).toContain('FormularioContactoRi')
    expect(contactoRi).toContain('CamposAntispam')
    expect(camposAntispam).toContain('name="sitioWeb"')
    expect(camposAntispam).toContain('name="formularioIniciadoMs"')
    expect(mapaPortal).toContain('sitioWeb')
    expect(mapaPortal).toContain('formularioIniciadoMs')
  })
})
