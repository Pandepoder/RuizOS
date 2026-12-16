/**
 * @module @ruiz/ui/logo
 * Identidad gráfica oficial de Ruiz Inmobiliaria (monograma RI, logotipo enmarcado, corona dorada
 * y emblemas de desarrollos). Los archivos viven en `public/marca/` de cada app (mismo origen,
 * 100 % compatible con CSP `img-src 'self'` y sin estilos inline).
 */

import { cn } from './cn'

/** Rutas públicas oficiales de la marca. Cada app las sirve desde `public/marca/`. */
export const MARCA = {
  monogramaClaro: '/marca/ri-monograma-claro.png',
  monogramaOscuro: '/marca/ri-monograma-oscuro.png',
  monogramaDorado: '/marca/ri-monograma-dorado.png',
  monogramaBlanco: '/marca/ri-monograma-blanco.png',
  enmarcadoClaro: '/marca/ri-enmarcado-claro.png',
  enmarcadoOscuro: '/marca/ri-enmarcado-oscuro.png',
  corona: '/marca/corona-dorada.png',
  coronaBlanca: '/marca/corona-blanca.png',
} as const

export interface LogoDesarrolloInfo {
  id: string
  nombre: string
  src: string
  ancho: number
  alto: number
  /** Superficie recomendada para máxima legibilidad del logotipo. */
  fondo: 'claro' | 'oscuro'
  /** Palabras clave normalizadas (sin acentos, minúsculas) para empatar con desarrollos de BD. */
  claves: readonly string[]
}

/** Catálogo oficial de los 6 desarrollos con sus emblemas corporativos y superficie de contraste. */
export const LOGOS_DESARROLLOS: readonly LogoDesarrolloInfo[] = [
  {
    id: 'pueblos-de-la-barranca',
    nombre: 'Pueblos de la Barranca',
    src: '/marca/desarrollos/pueblos-de-la-barranca.png',
    ancho: 741,
    alto: 518,
    fondo: 'oscuro',
    claves: ['pbar', 'barranca', 'pueblos de la barranca'],
  },
  {
    id: 'el-mirador',
    nombre: 'El Mirador',
    src: '/marca/desarrollos/el-mirador.png',
    ancho: 740,
    alto: 740,
    fondo: 'claro',
    claves: ['m5b', 'mirador', 'colimilla', 'el mirador'],
  },
  {
    id: 'colinas-del-rio',
    nombre: 'Colinas del Río',
    src: '/marca/desarrollos/colinas-del-rio.png',
    ancho: 728,
    alto: 486,
    fondo: 'oscuro',
    claves: ['colinas del rio', 'colinas-del-rio', 'cdelrio'],
  },
  {
    id: 'colinas-de-puenteviejo',
    nombre: 'Colinas de Puenteviejo',
    src: '/marca/desarrollos/colinas-de-puenteviejo.png',
    ancho: 740,
    alto: 378,
    fondo: 'claro',
    claves: ['puenteviejo', 'puente viejo', 'colinas de puenteviejo'],
  },
  {
    id: 'senderos-de-piedra',
    nombre: 'Senderos de Piedra',
    src: '/marca/desarrollos/senderos-de-piedra.png',
    ancho: 356,
    alto: 666,
    fondo: 'claro',
    claves: ['senderos de piedra', 'senderos-de-piedra', 'spiedra'],
  },
  {
    id: 'senderos-de-sanmiguel',
    nombre: 'Senderos de San Miguel',
    src: '/marca/desarrollos/senderos-de-sanmiguel.png',
    ancho: 740,
    alto: 186,
    fondo: 'claro',
    claves: ['san miguel', 'sanmiguel', 'senderos de san miguel'],
  },
] as const

function normalizarNombre(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/** Busca el logotipo corporativo oficial correspondiente a un desarrollo según clave o nombre. */
export function logoDeDesarrollo(desarrollo: { clave?: string | null; nombre: string }): LogoDesarrolloInfo | null {
  const claveNorm = normalizarNombre(desarrollo.clave ?? '')
  const nombreNorm = normalizarNombre(desarrollo.nombre)
  for (const logo of LOGOS_DESARROLLOS) {
    if (claveNorm && logo.claves.some((c) => claveNorm === c || claveNorm.includes(c))) {
      return logo
    }
    if (logo.claves.some((c) => nombreNorm.includes(c))) {
      return logo
    }
  }
  return null
}

const TAMANOS_CONTENEDOR_LOGO = {
  xs: 'h-8 px-2 py-1 rounded-lg',
  sm: 'h-12 px-3 py-1.5 rounded-xl',
  md: 'h-18 px-4 py-2.5 rounded-2xl',
  lg: 'h-24 px-5 py-3 rounded-2xl',
} as const

const TAMANOS_IMAGEN_LOGO = {
  xs: 'max-h-6 max-w-16',
  sm: 'max-h-9 max-w-28',
  md: 'max-h-13 max-w-36',
  lg: 'max-h-18 max-w-44',
} as const

/**
 * Emblema oficial de un desarrollo enmarcado en una píldora traslúcida con el contraste
 * óptimo (obsidiana para logos claros, marfil para logos oscuros o a color).
 */
export function InsigniaLogoDesarrollo({
  logo,
  tamano = 'sm',
  mostrarNombre = false,
  className,
}: {
  logo: LogoDesarrolloInfo
  tamano?: keyof typeof TAMANOS_CONTENEDOR_LOGO
  mostrarNombre?: boolean
  className?: string
}) {
  const esOscuro = logo.fondo === 'oscuro'
  return (
    <span
      className={cn(
        'inline-flex flex-col items-center justify-center gap-1.5 border shadow-sm backdrop-blur-md',
        esOscuro
          ? 'border-white/18 bg-[#232127]/92 text-sobre-marca'
          : 'border-borde/80 bg-white/95 text-oscuro',
        TAMANOS_CONTENEDOR_LOGO[tamano],
        mostrarNombre && 'h-auto py-3',
        className,
      )}
    >
      <img
        src={logo.src}
        alt={`Logotipo oficial de ${logo.nombre}`}
        width={logo.ancho}
        height={logo.alto}
        loading="lazy"
        className={cn('w-auto object-contain', TAMANOS_IMAGEN_LOGO[tamano])}
      />
      {mostrarNombre ? (
        <span
          className={cn(
            'text-[11px] font-semibold tracking-wide',
            esOscuro ? 'text-sobre-marca/85' : 'text-oscuro/85',
          )}
        >
          {logo.nombre}
        </span>
      ) : null}
    </span>
  )
}

/** Monograma oficial "RI" con corona dorada. `claro` = letras blancas para fondos oscuros; `dorado` = todo dorado. */
export function IsotipoRuiz({
  className,
  claro = false,
  dorado = false,
}: {
  className?: string
  claro?: boolean
  dorado?: boolean
}) {
  const src = dorado ? MARCA.monogramaDorado : claro ? MARCA.monogramaClaro : MARCA.monogramaOscuro
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={344}
      height={561}
      className={cn('h-11 w-auto shrink-0 object-contain', className)}
    />
  )
}

/** Logotipo oficial enmarcado "RI · RUIZ INMOBILIARIA" (pie de página y portadas). */
export function LogoEnmarcadoRuiz({ className, claro = false }: { className?: string; claro?: boolean }) {
  return (
    <img
      src={claro ? MARCA.enmarcadoClaro : MARCA.enmarcadoOscuro}
      alt="Ruiz Inmobiliaria"
      width={582}
      height={1100}
      className={cn('h-36 w-auto object-contain', className)}
    />
  )
}

export function LogotipoRuiz({
  subtitulo,
  claro = false,
  className,
}: {
  subtitulo?: string
  claro?: boolean
  className?: string
}) {
  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      <IsotipoRuiz claro={claro} />
      <span className="grid leading-tight">
        <span className={cn('text-sm font-semibold tracking-[0.12em] uppercase', claro ? 'text-sobre-marca' : 'text-texto')}>
          Ruiz Inmobiliaria
        </span>
        {subtitulo ? (
          <span className={cn('text-[10px] font-medium tracking-[0.18em] uppercase', claro ? 'text-acento' : 'text-tenue')}>
            {subtitulo}
          </span>
        ) : null}
      </span>
    </span>
  )
}

export function SelloSeguridad({ texto = 'Operación cifrada y auditable', className }: { texto?: string; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xs border border-acento/60 bg-marca-suave px-2.5 py-1 text-xs font-medium text-oscuro',
        className,
      )}
    >
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-3.5 shrink-0">
        <path
          d="M8 1.5L13 3.5V7.5C13 10.9 10.9 13.7 8 14.5C5.1 13.7 3 10.9 3 7.5V3.5L8 1.5Z"
          className="stroke-current"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path d="M5.8 8.1L7.3 9.6L10.3 6.5" className="stroke-current" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{texto}</span>
    </span>
  )
}
