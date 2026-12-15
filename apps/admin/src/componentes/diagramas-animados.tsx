'use client'

/**
 * @module admin/componentes/diagramas-animados
 * Reproductor interactivo de tutoriales animados paso a paso (estilo GIF/video interactivo a 60 FPS
 * usando únicamente SVG + CSS keyframes + estado React, 100 % compatible con CSP estricta).
 *
 * - Avanza automáticamente escena por escena cada 3.6 s y se sincroniza con las tarjetas de pasos.
 * - Incluye botón Reproducir/Pausar, barra de progreso animada y pestañas para saltar a cualquier paso.
 * - Respeta `prefers-reduced-motion` sin impedir la navegación manual por pasos.
 */

import { cn } from '@ruiz/ui'
import { useEffect, useState } from 'react'

interface EscenaMeta {
  etiqueta: string
  subtitulo: string
}

const ESCENAS_POR_GUIA: Record<string, EscenaMeta[]> = {
  desarrollos: [
    { etiqueta: 'Datos básicos', subtitulo: 'Nombre, ubicación y apartado en 1 min' },
    { etiqueta: 'Lienzo o calca', subtitulo: 'Rejilla limpia o PDF/IMG de referencia' },
    { etiqueta: 'Formas y precios', subtitulo: 'Manzanas, chaflán, medidas y $/m²' },
    { etiqueta: 'En vivo', subtitulo: 'Lotes en verde publicados en el Portal' },
  ],
  'editor-plano': [
    { etiqueta: 'Lienzo / Calca', subtitulo: 'Rejilla magnética o fondo temporal' },
    { etiqueta: 'Formas sin encime', subtitulo: 'Rectángulo, chaflán, trapecio, L y calles' },
    { etiqueta: 'Medidas y precio', subtitulo: '8m × 20m, linderos y valor al instante' },
    { etiqueta: 'Guardar y publicar', subtitulo: 'Colores en vivo en Admin y Portal' },
  ],
  'lotes-csv': [
    { etiqueta: 'Plantilla Excel', subtitulo: 'Descarga columnas oficiales listas' },
    { etiqueta: 'Validador seguro', subtitulo: 'Detecta errores antes de guardar' },
    { etiqueta: 'Auto-vincular', subtitulo: 'Empareja claves con el plano en 1 clic' },
  ],
  'ventas-apartados': [
    { etiqueta: 'Cliente rápido', subtitulo: 'Expediente con datos cifrados AES-256' },
    { etiqueta: 'Apartar en mapa', subtitulo: 'Clic en lote verde → Apartar ahora' },
    { etiqueta: 'Enganche y plan', subtitulo: 'Corrida fija de mensualidades' },
    { etiqueta: 'Contrato PDF', subtitulo: 'Documento oficial con huella SHA-256' },
  ],
  'cobranza-caja': [
    { etiqueta: 'Cuenta bancaria', subtitulo: 'Cuentas activas listas para cobro' },
    { etiqueta: 'Cobro en caja', subtitulo: 'Monto y referencia sin duplicados' },
    { etiqueta: 'Saldo en vivo', subtitulo: 'Se actualiza al instante en el portal' },
    { etiqueta: 'Recibo PDF', subtitulo: 'Comprobante oficial descargable' },
  ],
  'sitio-imagenes': [
    { etiqueta: 'Fotos en 1 clic', subtitulo: 'Cambia cualquiera de las 31 fotos' },
    { etiqueta: 'Textos y redes', subtitulo: 'Tarjetas limpias con + Agregar' },
    { etiqueta: 'Correos fáciles', subtitulo: 'Botones de datos sin usar variables' },
    { etiqueta: 'Restaurar 1 clic', subtitulo: 'Deshaz cualquier cambio con historial' },
  ],
  'clientes-portal': [
    { etiqueta: 'Expediente', subtitulo: 'CURP, RFC e INE cifrados en reposo' },
    { etiqueta: 'Invitación', subtitulo: 'Enlace personal directo al comprador' },
    { etiqueta: 'Portal cliente', subtitulo: 'Consulta saldo, recibos y contrato' },
  ],
  'equipo-seguridad': [
    { etiqueta: 'Roles por área', subtitulo: 'Vendedor, Caja, Contratos y Admin' },
    { etiqueta: 'Escudo 2FA', subtitulo: 'Código QR obligatorio al entrar' },
    { etiqueta: 'Respaldo diario', subtitulo: 'Copia cifrada verificada cada noche' },
  ],
}

export function DiagramaAnimadoGuia({
  guiaId,
  pasoActivo,
  onCambiarPaso,
  className = '',
}: {
  guiaId: string
  pasoActivo?: number
  onCambiarPaso?: (idx: number) => void
  className?: string
}) {
  const clave = ESCENAS_POR_GUIA[guiaId] ? guiaId : 'equipo-seguridad'
  const escenas = ESCENAS_POR_GUIA[clave]!
  const [pasoInterno, setPasoInterno] = useState(0)
  const [reproduciendo, setReproduciendo] = useState(true)

  const esControlado = typeof pasoActivo === 'number'
  const paso = Math.max(0, Math.min(escenas.length - 1, esControlado ? pasoActivo : pasoInterno))

  const irAPaso = (nuevo: number) => {
    const seguro = ((nuevo % escenas.length) + escenas.length) % escenas.length
    if (!esControlado) setPasoInterno(seguro)
    onCambiarPaso?.(seguro)
  }

  // Avance automático continuo escena por escena mientras esté reproduciendo
  useEffect(() => {
    if (!reproduciendo) return
    const timer = window.setInterval(() => {
      const siguiente = (paso + 1) % escenas.length
      if (!esControlado) setPasoInterno(siguiente)
      onCambiarPaso?.(siguiente)
    }, 3600)
    return () => window.clearInterval(timer)
  }, [reproduciendo, paso, escenas.length, esControlado, onCambiarPaso])

  const meta = escenas[paso] ?? escenas[0]!

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-oscuro-suave/30 bg-gradient-to-br from-[#27262a] via-[#343238] to-[#434047] text-sobre-marca shadow-md',
        className,
      )}
    >
      <div className="cabecera-reticula-sutil pointer-events-none absolute inset-0 opacity-45" />

      {/* Barra superior estilo reproductor interactivo */}
      <div className="relative z-10 flex items-center justify-between gap-2 border-b border-white/10 bg-black/25 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300 uppercase">
            <span className={cn('size-1.5 rounded-full bg-emerald-400', reproduciendo ? 'estado-latido' : '')} aria-hidden="true" />
            {reproduciendo ? 'Animación' : 'Pausado'}
          </span>
          <span className="truncate text-[11px] font-semibold text-acento">
            Paso {paso + 1}/{escenas.length} · {meta.etiqueta}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setReproduciendo((v) => !v)}
          aria-label={reproduciendo ? 'Pausar animación del tutorial' : 'Reproducir animación del tutorial'}
          className="cursor-pointer rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white transition-colors hover:border-acento hover:text-acento"
        >
          {reproduciendo ? '⏸ Pausar' : '▶ Reproducir'}
        </button>
      </div>

      {/* Barra de progreso animada sincronizada con la escena actual */}
      <div className="relative z-10 h-1 w-full bg-white/10" aria-hidden="true">
        {reproduciendo ? (
          <div key={`${clave}-${paso}`} className="demo-barra-progreso h-full w-full bg-gradient-to-r from-acento via-amber-300 to-emerald-400" />
        ) : (
          <div className="h-full w-full bg-acento/45" />
        )}
      </div>

      {/* Escenario animado principal */}
      <div className="relative z-10 p-3" aria-hidden="true">
        <div key={`${clave}-${paso}`} className="demo-escena-entrada">
          {clave === 'desarrollos' || clave === 'editor-plano' ? (
            <EscenaPlano paso={paso} />
          ) : clave === 'lotes-csv' ? (
            <EscenaCsv paso={paso} />
          ) : clave === 'ventas-apartados' ? (
            <EscenaVenta paso={paso} />
          ) : clave === 'cobranza-caja' ? (
            <EscenaCaja paso={paso} />
          ) : clave === 'sitio-imagenes' ? (
            <EscenaPersonalizacion paso={paso} />
          ) : clave === 'clientes-portal' ? (
            <EscenaClientes paso={paso} />
          ) : (
            <EscenaEquipo paso={paso} />
          )}
        </div>
      </div>

      {/* Subtítulo + selector interactivo de pasos */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/20 px-3 py-2">
        <span className="truncate text-[11px] text-sobre-marca/80">{meta.subtitulo}</span>
        <div className="flex items-center gap-1" role="group" aria-label="Cambiar escena animada">
          {escenas.map((esc, idx) => (
            <button
              key={esc.etiqueta}
              type="button"
              onClick={() => irAPaso(idx)}
              aria-pressed={idx === paso}
              className={cn(
                'cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-bold transition-all',
                idx === paso ? 'bg-acento text-oscuro shadow-xs' : 'bg-white/10 text-white/75 hover:bg-white/20 hover:text-white',
              )}
            >
              {idx + 1}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Escenas animadas del Estudio de Planos (0: Lienzo/Calca, 1: Formas sin encime, 2: Medidas y precio, 3: En vivo). */
function EscenaPlano({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        {/* Mini barra superior de calca o lienzo limpio */}
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#d4a028" strokeWidth="1.5" />
        <rect x="12" y="10" width="336" height="24" rx="12" fill="#3a383e" />
        <text x="26" y="25" fontSize="8.5" fontWeight="700" fill="#fcb640">
          ESTUDIO DE PLANOS · IMÁN ANTI-ENCIME ACTIVO
        </text>
        {/* Rejilla limpia apareciendo */}
        <path d="M24 54 H336 M24 76 H336 M24 98 H336 M24 120 H336 M60 40 V138 M104 40 V138 M148 40 V138 M192 40 V138 M236 40 V138 M280 40 V138" stroke="#e2e8f0" strokeWidth="1" />
        {/* Dos opciones: Lienzo limpio vs Calca PDF */}
        <g className="nodo-flujo-1">
          <rect x="34" y="48" width="132" height="78" rx="10" fill="#ffffff" stroke="#10b981" strokeWidth="2" />
          <rect x="46" y="60" width="108" height="32" rx="6" fill="#ecfdf5" stroke="#34d399" strokeDasharray="4 3" />
          <text x="100" y="79" textAnchor="middle" fontSize="9" fontWeight="800" fill="#065f46">
            LIENZO LIMPIO
          </text>
          <text x="100" y="107" textAnchor="middle" fontSize="7.5" fill="#475569">
            Rejilla magnética 0 encimes
          </text>
        </g>
        <g className="nodo-flujo-2">
          <rect x="194" y="48" width="132" height="78" rx="10" fill="#ffffff" stroke="#fcb640" strokeWidth="1.8" />
          <rect x="216" y="60" width="88" height="24" rx="5" fill="#fcb640" />
          <text x="260" y="75" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#2d2c30">
            CALCA PDF / JPG
          </text>
          <text x="260" y="100" textAnchor="middle" fontSize="7.5" fill="#475569">
            Quita el fondo al terminar
          </text>
          <text x="260" y="113" textAnchor="middle" fontSize="7" fontWeight="700" fill="#b45309">
            0% · 25% · 55% · 100%
          </text>
        </g>
        {/* Cursor haciendo clic con onda expansiva */}
        <g className="demo-cursor-clic">
          <circle cx="48" cy="58" r="7" stroke="#fcb640" strokeWidth="2" className="demo-ripple-clic" />
          <path d="M48 58 L58 67 L53 68 L51 74 Z" fill="#0f172a" stroke="#ffffff" strokeWidth="1.2" />
        </g>
      </svg>
    )
  }

  if (paso === 1) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#ffffff" stroke="#d4a028" strokeWidth="1.5" />
        {/* Calle / Vialidad detrás */}
        <rect x="20" y="88" width="320" height="22" rx="4" fill="#e2e8f0" stroke="#cbd5e1" />
        <path d="M32 99 H328" stroke="#94a3b8" strokeWidth="1.4" className="flujo-linea-animada" />
        <text x="180" y="102" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#475569">
          AV. PRINCIPAL (URBANIZACIÓN DETRÁS)
        </text>
        {/* Guías azules de imán magnético */}
        <line x1="158" y1="18" x2="158" y2="140" stroke="#0ea5e9" strokeWidth="1.2" strokeDasharray="4 3" />
        <line x1="22" y1="78" x2="338" y2="78" stroke="#0ea5e9" strokeWidth="1.2" strokeDasharray="4 3" />
        {/* 4 formas distintas de lotes limpias y separadas */}
        <rect x="28" y="24" width="54" height="54" rx="4" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="lote-pulso-1" />
        <text x="55" y="53" textAnchor="middle" fontSize="8" fontWeight="800" fill="#064e3b">
          Rect.
        </text>
        {/* Esquina con chaflán */}
        <path d="M92 24 H148 V64 L134 78 H92 Z" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="demo-trazo-vivo" />
        <text x="118" y="53" textAnchor="middle" fontSize="8" fontWeight="800" fill="#064e3b">
          Chaflán
        </text>
        {/* Trapecio */}
        <path d="M168 24 H214 L224 78 H158 Z" fill="#3b82f6" stroke="#1d4ed8" strokeWidth="1.6" className="lote-pulso-2" />
        <text x="191" y="53" textAnchor="middle" fontSize="8" fontWeight="800" fill="#1e3a8a">
          Trapecio
        </text>
        {/* Lote en L */}
        <path d="M234 24 H268 V50 H292 V78 H234 Z" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="lote-pulso-3" />
        <text x="255" y="64" textAnchor="middle" fontSize="8" fontWeight="800" fill="#064e3b">
          En L
        </text>
        {/* Área verde + Rotonda */}
        <rect x="302" y="24" width="38" height="54" rx="6" fill="#bbf7d0" stroke="#15803d" strokeWidth="1.4" />
        <text x="321" y="54" textAnchor="middle" fontSize="7" fontWeight="700" fill="#166534">
          Parque
        </text>
        {/* Etiqueta inferior anti-encime */}
        <rect x="92" y="118" width="176" height="20" rx="10" fill="#ecfdf5" stroke="#10b981" />
        <text x="180" y="131" textAnchor="middle" fontSize="8" fontWeight="800" fill="#065f46">
          ✓ Imán activo · 0 lotes encimados
        </text>
      </svg>
    )
  }

  if (paso === 2) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#d4a028" strokeWidth="1.5" />
        {/* Lote ampliado con cotas doradas en cada lado */}
        <path d="M44 36 H146 V108 L130 124 H44 Z" fill="#10b981" fillOpacity="0.45" stroke="#0f172a" strokeWidth="2.2" />
        {/* Esquinas editables blancas */}
        <circle cx="44" cy="36" r="4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.6" />
        <circle cx="146" cy="36" r="4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.6" />
        <circle cx="146" cy="108" r="4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.6" />
        <circle cx="130" cy="124" r="4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.6" />
        <circle cx="44" cy="124" r="4" fill="#ffffff" stroke="#0f172a" strokeWidth="1.6" />
        <text x="92" y="76" textAnchor="middle" fontSize="13" fontWeight="900" fill="#0f172a">
          ESQ-A1
        </text>
        <text x="92" y="92" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#065f46">
          160.00 m²
        </text>
        {/* Cotas animadas */}
        <g className="demo-cota-pop">
          <rect x="74" y="24" width="42" height="16" rx="4" fill="#0f172a" />
          <text x="95" y="35" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fcb640">
            8.0 m
          </text>
          <rect x="128" y="64" width="42" height="16" rx="4" fill="#0f172a" />
          <text x="149" y="75" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fcb640">
            20.0 m
          </text>
        </g>
        {/* Panel lateral derecho simulando captura directa */}
        <rect x="184" y="22" width="152" height="112" rx="10" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.4" />
        <text x="196" y="39" fontSize="8" fontWeight="800" fill="#475569">
          NOMBRE, MEDIDAS Y PRECIO
        </text>
        <rect x="196" y="46" width="128" height="18" rx="4" fill="#f1f5f9" stroke="#cbd5e1" />
        <text x="204" y="58" fontSize="8.5" fontWeight="700" fill="#0f172a">
          Clave: ESQ-A1 · Esquina
        </text>
        <rect x="196" y="70" width="128" height="18" rx="4" fill="#f1f5f9" stroke="#cbd5e1" />
        <text x="204" y="82" fontSize="8.5" fontWeight="700" fill="#0f172a">
          8 m × 20 m = 160 m²
        </text>
        <rect x="196" y="94" width="128" height="28" rx="6" fill="#fef3c7" stroke="#fcb640" strokeWidth="1.4" className="lote-pulso-1" />
        <text x="260" y="106" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#92400e">
          Precio calculado ($2,500/m²)
        </text>
        <text x="260" y="117" textAnchor="middle" fontSize="10" fontWeight="900" fill="#78350f">
          $400,000.00 MXN
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
      <rect x="12" y="10" width="336" height="136" rx="12" fill="#1d342b" stroke="#10b981" strokeWidth="1.6" />
      <text x="180" y="30" textAnchor="middle" fontSize="9" fontWeight="800" fill="#a7f3d0">
        EN VIVO EN ADMIN Y PORTAL DE CLIENTES
      </text>
      <rect x="30" y="42" width="66" height="58" rx="8" fill="#10b981" className="lote-pulso-1" />
      <text x="63" y="68" textAnchor="middle" fontSize="10" fontWeight="900" fill="#052e16">
        A-1
      </text>
      <text x="63" y="84" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#064e3b">
        Disponible
      </text>
      <rect x="108" y="42" width="66" height="58" rx="8" fill="#f59e0b" className="lote-pulso-2" />
      <text x="141" y="68" textAnchor="middle" fontSize="10" fontWeight="900" fill="#451a03">
        A-2
      </text>
      <text x="141" y="84" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#78350f">
        Apartado
      </text>
      <rect x="186" y="42" width="66" height="58" rx="8" fill="#ef4444" className="lote-pulso-3" />
      <text x="219" y="68" textAnchor="middle" fontSize="10" fontWeight="900" fill="#ffffff">
        A-3
      </text>
      <text x="219" y="84" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#fee2e2">
        Vendido
      </text>
      <rect x="264" y="42" width="66" height="58" rx="8" fill="#94a3b8" />
      <text x="297" y="68" textAnchor="middle" fontSize="10" fontWeight="900" fill="#0f172a">
        A-4
      </text>
      <text x="297" y="84" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#1e293b">
        Bloqueado
      </text>
      <rect x="74" y="112" width="212" height="22" rx="11" fill="#10b981" />
      <text x="180" y="126" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#052e16">
        ✓ Plano sincronizado automáticamente
      </text>
    </svg>
  )
}

function EscenaCsv({ paso }: { paso: number }) {
  return (
    <svg viewBox="0 0 360 144" className="h-auto w-full" fill="none">
      <g className={paso === 0 ? 'nodo-flujo-1' : undefined} opacity={paso === 0 ? 1 : 0.6}>
        <rect x="14" y="24" width="90" height="96" rx="10" fill="#4f4d52" stroke={paso === 0 ? '#fcb640' : '#64748b'} strokeWidth={paso === 0 ? 2.4 : 1.4} />
        <rect x="26" y="38" width="66" height="16" rx="4" fill="#10b981" />
        <text x="59" y="49" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#052e16">
          EXCEL / CSV
        </text>
        <line x1="26" y1="68" x2="92" y2="68" stroke="#cbd5e1" strokeWidth="2.2" />
        <line x1="26" y1="80" x2="92" y2="80" stroke="#94a3b8" strokeWidth="2.2" />
        <line x1="26" y1="92" x2="74" y2="92" stroke="#94a3b8" strokeWidth="2.2" />
        <text x="59" y="110" textAnchor="middle" fontSize="8" fontWeight="700" fill="#ffffff">
          1. Plantilla
        </text>
      </g>
      <path d="M108 72 H134" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
      <g className={paso === 1 ? 'nodo-flujo-1' : undefined} opacity={paso === 1 ? 1 : 0.6}>
        <rect x="138" y="24" width="90" height="96" rx="10" fill="#433c2e" stroke={paso === 1 ? '#fcb640' : '#64748b'} strokeWidth={paso === 1 ? 2.4 : 1.4} />
        <circle cx="183" cy="62" r="17" fill="#fcb640" fillOpacity="0.22" stroke="#fcb640" strokeWidth="2" />
        <path d="M175 62 L181 68 L192 56" stroke="#fcb640" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <text x="183" y="96" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fef3c7">
          2. Vista previa
        </text>
        <text x="183" y="109" textAnchor="middle" fontSize="7.5" fill="#fde68a">
          0 errores
        </text>
      </g>
      <path d="M232 72 H258" stroke="#10b981" strokeWidth="2.4" className="flujo-linea-animada" />
      <g className={paso === 2 ? 'nodo-flujo-1' : undefined} opacity={paso === 2 ? 1 : 0.6}>
        <rect x="262" y="24" width="84" height="96" rx="10" fill="#1f3a30" stroke={paso === 2 ? '#34d399' : '#64748b'} strokeWidth={paso === 2 ? 2.4 : 1.4} />
        <rect x="274" y="40" width="26" height="24" rx="4" fill="#10b981" className="lote-pulso-1" />
        <rect x="306" y="40" width="26" height="24" rx="4" fill="#10b981" className="lote-pulso-2" />
        <text x="287" y="55" textAnchor="middle" fontSize="8" fontWeight="900" fill="#052e16">
          A-1
        </text>
        <text x="319" y="55" textAnchor="middle" fontSize="8" fontWeight="900" fill="#052e16">
          A-2
        </text>
        <text x="304" y="88" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ecfdf5">
          3. Auto-ligar
        </text>
        <text x="304" y="102" textAnchor="middle" fontSize="7" fill="#a7f3d0">
          Al plano en 1 clic
        </text>
      </g>
    </svg>
  )
}

function EscenaVenta({ paso }: { paso: number }) {
  const nodos = [
    { x: 14, titulo: 'Cliente', sub: 'Cifrado', borde: '#94a3b8', bg: '#48464c' },
    { x: 102, titulo: 'Apartado', sub: 'Mapa → 1 clic', borde: '#fcb640', bg: '#4f432b' },
    { x: 190, titulo: 'Enganche', sub: 'Plan mensual', borde: '#38bdf8', bg: '#243c4a' },
    { x: 278, titulo: 'Contrato', sub: 'PDF oficial ✓', borde: '#10b981', bg: '#1e3a30' },
  ]
  return (
    <svg viewBox="0 0 364 146" className="h-auto w-full" fill="none">
      <path d="M84 72 H100 M172 72 H188 M260 72 H276" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
      {nodos.map((n, idx) => {
        const activo = idx === paso
        return (
          <g key={n.titulo} className={activo ? 'nodo-flujo-1' : undefined} opacity={activo ? 1 : 0.55}>
            <rect
              x={n.x}
              y={activo ? 18 : 26}
              width="72"
              height={activo ? 102 : 88}
              rx="12"
              fill={n.bg}
              stroke={activo ? '#fcb640' : n.borde}
              strokeWidth={activo ? 2.4 : 1.4}
            />
            {activo ? <circle cx={n.x + 36} cy="48" r="17" stroke="#fcb640" strokeWidth="1.5" className="demo-ripple-clic" /> : null}
            <circle cx={n.x + 36} cy="48" r="13" fill={n.borde} fillOpacity="0.25" stroke={n.borde} strokeWidth="1.6" />
            <text x={n.x + 36} y="52" textAnchor="middle" fontSize="11" fontWeight="900" fill="#ffffff">
              {idx + 1}
            </text>
            <text x={n.x + 36} y="82" textAnchor="middle" fontSize="9" fontWeight="800" fill="#ffffff">
              {n.titulo}
            </text>
            <text x={n.x + 36} y="97" textAnchor="middle" fontSize="7.3" fill="#e2e8f0">
              {n.sub}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function EscenaCaja({ paso }: { paso: number }) {
  return (
    <svg viewBox="0 0 360 144" className="h-auto w-full" fill="none">
      <rect
        x="14"
        y="24"
        width="96"
        height="96"
        rx="12"
        fill="#4f432b"
        stroke={paso <= 1 ? '#fcb640' : '#94a3b8'}
        strokeWidth={paso <= 1 ? 2.4 : 1.4}
      />
      <text x="62" y="48" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fde68a">
        {paso === 0 ? '1. Cuenta activa' : '2. Cobro Caja'}
      </text>
      <text x="62" y="76" textAnchor="middle" fontSize="17" fontWeight="900" fill="#fcb640">
        $ MXN
      </text>
      <text x="62" y="98" textAnchor="middle" fontSize="7.5" fill="#f8fafc">
        {paso === 0 ? 'BBVA / CLABE lista' : 'Ref. sin duplicar'}
      </text>

      <path d="M114 72 H186" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
      <g className="moneda-flujo-demo">
        <circle cx="118" cy="72" r="10" fill="#fcb640" stroke="#78350f" strokeWidth="1.6" />
        <text x="118" y="76" textAnchor="middle" fontSize="11" fontWeight="900" fill="#2d2c30">
          $
        </text>
      </g>

      <rect
        x="190"
        y="20"
        width="156"
        height="104"
        rx="12"
        fill="#1e3a30"
        stroke={paso >= 2 ? '#34d399' : '#64748b'}
        strokeWidth={paso >= 2 ? 2.4 : 1.4}
      />
      <text x="268" y="42" textAnchor="middle" fontSize="9" fontWeight="800" fill="#ecfdf5">
        {paso >= 3 ? '4. Recibo PDF listo ✓' : '3. Saldo en vivo'}
      </text>
      <rect x="206" y="54" width="124" height="12" rx="6" fill="#064e3b" />
      <rect x="206" y="54" width="124" height="12" rx="6" fill="#34d399" className="barra-saldo-demo" />
      <rect
        x="208"
        y="78"
        width="120"
        height="30"
        rx="8"
        fill={paso >= 3 ? '#10b981' : '#10b981'}
        fillOpacity={paso >= 3 ? 0.92 : 0.25}
        stroke="#34d399"
        strokeWidth="1.4"
      />
      <text x="268" y="96" textAnchor="middle" fontSize="9.5" fontWeight="800" fill={paso >= 3 ? '#052e16' : '#a7f3d0'}>
        Recibo PDF oficial ✓
      </text>
    </svg>
  )
}

function EscenaPersonalizacion({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 146" className="h-auto w-full" fill="none">
        <rect x="22" y="14" width="316" height="118" rx="12" fill="#464449" stroke="#fcb640" strokeWidth="1.8" />
        <text x="180" y="34" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fde68a">
          1. CAMBIAR CUALQUIER FOTO EN 1 CLIC
        </text>
        <rect x="44" y="44" width="146" height="72" rx="9" fill="#27262a" stroke="#94a3b8" strokeWidth="1.4" />
        <path d="M56 106 L90 70 L118 94 L144 76 L178 106 Z" fill="#fcb640" className="foto-brillo-demo" />
        <circle cx="156" cy="62" r="8" fill="#fde68a" className="foto-brillo-demo" />
        <rect x="206" y="52" width="114" height="24" rx="7" fill="#fcb640" />
        <text x="263" y="67" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#2d2c30">
          Cambiar foto aquí
        </text>
        <rect x="206" y="84" width="114" height="22" rx="7" fill="#1e3a30" stroke="#34d399" />
        <text x="263" y="98" textAnchor="middle" fontSize="8" fontWeight="700" fill="#a7f3d0">
          ✓ Actualizada al instante
        </text>
        <g className="demo-cursor-clic">
          <circle cx="206" cy="40" r="6" stroke="#fcb640" strokeWidth="2" className="demo-ripple-clic" />
          <path d="M206 40 L216 49 L211 50 L209 56 Z" fill="#ffffff" stroke="#0f172a" strokeWidth="1" />
        </g>
      </svg>
    )
  }

  if (paso === 2) {
    return (
      <svg viewBox="0 0 360 146" className="h-auto w-full" fill="none">
        <rect x="22" y="14" width="316" height="118" rx="12" fill="#464449" stroke="#34d399" strokeWidth="1.8" />
        <text x="180" y="34" textAnchor="middle" fontSize="9" fontWeight="800" fill="#a7f3d0">
          3. CORREOS SIN VARIABLES RARAS (SOLO BOTONES)
        </text>
        <g className="chip-vuelo-demo">
          <rect x="44" y="44" width="118" height="22" rx="11" fill="#fcb640" />
          <text x="103" y="58" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#2d2c30">
            + Nombre del cliente
          </text>
          <rect x="172" y="44" width="102" height="22" rx="11" fill="#34d399" />
          <text x="223" y="58" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#052e16">
            + Clave del lote
          </text>
        </g>
        <rect x="44" y="84" width="272" height="38" rx="9" fill="#f8fafc" />
        <text x="180" y="100" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#0f172a">
          Hola María López, recibimos tu pago del Lote A-12 ✓
        </text>
        <text x="180" y="114" textAnchor="middle" fontSize="7.8" fontWeight="700" fill="#047857">
          Vista previa en vivo — Cero código
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 360 146" className="h-auto w-full" fill="none">
      <rect x="18" y="18" width="152" height="110" rx="12" fill="#464449" stroke="#fcb640" strokeWidth="1.6" className={paso === 1 ? 'nodo-flujo-1' : undefined} />
      <text x="94" y="38" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fde68a">
        2. TARJETAS SIMPLES
      </text>
      <rect x="32" y="48" width="124" height="20" rx="5" fill="#ffffff" />
      <text x="42" y="61" fontSize="8" fontWeight="700" fill="#0f172a">
        WhatsApp · 33 3502 1654
      </text>
      <rect x="32" y="74" width="124" height="20" rx="5" fill="#ffffff" />
      <text x="42" y="87" fontSize="8" fontWeight="700" fill="#0f172a">
        + Agregar nueva red
      </text>
      <text x="94" y="114" textAnchor="middle" fontSize="7.5" fill="#cbd5e1">
        Sin símbolos raros
      </text>

      <rect x="188" y="18" width="154" height="110" rx="12" fill="#1e3a30" stroke="#34d399" strokeWidth="1.6" className={paso === 3 ? 'nodo-flujo-1' : undefined} />
      <text x="265" y="38" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#a7f3d0">
        4. HISTORIAL SEGURO
      </text>
      <rect x="204" y="50" width="122" height="22" rx="6" fill="#064e3b" />
      <text x="265" y="64" textAnchor="middle" fontSize="8" fontWeight="700" fill="#ecfdf5">
        Versión anterior guardada
      </text>
      <rect x="212" y="82" width="106" height="26" rx="7" fill="#fcb640" />
      <text x="265" y="98" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#2d2c30">
        ↺ Restaurar en 1 clic
      </text>
    </svg>
  )
}

function EscenaClientes({ paso }: { paso: number }) {
  return (
    <svg viewBox="0 0 360 142" className="h-auto w-full" fill="none">
      <g className={paso === 0 ? 'nodo-flujo-1' : undefined} opacity={paso === 0 ? 1 : 0.55}>
        <rect x="16" y="24" width="88" height="92" rx="11" fill="#48464c" stroke="#fcb640" strokeWidth={paso === 0 ? 2.4 : 1.4} />
        <rect x="48" y="48" width="24" height="20" rx="4" fill="#fcb640" />
        <path d="M53 48 V43 C53 39 67 39 67 43 V48" stroke="#fde68a" strokeWidth="2.2" />
        <text x="60" y="88" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ffffff">
          1. Expediente
        </text>
        <text x="60" y="102" textAnchor="middle" fontSize="7.2" fill="#fde68a">
          Cifrado AES-256
        </text>
      </g>
      <path d="M108 70 H140" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
      <g className={paso === 1 ? 'nodo-flujo-1' : undefined} opacity={paso === 1 ? 1 : 0.55}>
        <rect x="144" y="30" width="80" height="80" rx="11" fill="#3a3846" stroke="#38bdf8" strokeWidth={paso === 1 ? 2.4 : 1.4} />
        <rect x="162" y="46" width="44" height="28" rx="4" stroke="#7dd3fc" strokeWidth="1.8" />
        <path d="M163 48 L184 62 L205 48" stroke="#7dd3fc" strokeWidth="1.8" />
        <text x="184" y="94" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#e0f2fe">
          2. Invitación
        </text>
      </g>
      <path d="M228 70 H260" stroke="#10b981" strokeWidth="2.4" className="flujo-linea-animada" />
      <g className={paso === 2 ? 'nodo-flujo-1' : undefined} opacity={paso === 2 ? 1 : 0.55}>
        <rect x="264" y="20" width="80" height="100" rx="12" fill="#1e3a30" stroke="#10b981" strokeWidth={paso === 2 ? 2.4 : 1.4} />
        <rect x="276" y="34" width="56" height="46" rx="6" fill="#064e3b" />
        <line x1="284" y1="48" x2="324" y2="48" stroke="#34d399" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="284" y1="58" x2="314" y2="58" stroke="#a7f3d0" strokeWidth="2" strokeLinecap="round" />
        <line x1="284" y1="68" x2="320" y2="68" stroke="#a7f3d0" strokeWidth="2" strokeLinecap="round" />
        <text x="304" y="96" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ecfdf5">
          3. Portal
        </text>
        <text x="304" y="109" textAnchor="middle" fontSize="7" fill="#a7f3d0">
          Recibos y saldo
        </text>
      </g>
    </svg>
  )
}

function EscenaEquipo({ paso }: { paso: number }) {
  return (
    <svg viewBox="0 0 360 142" className="h-auto w-full" fill="none">
      <g className={paso === 0 ? 'nodo-flujo-1' : undefined} opacity={paso === 0 ? 1 : 0.55}>
        <rect x="16" y="22" width="102" height="96" rx="11" fill="#464449" stroke="#fcb640" strokeWidth={paso === 0 ? 2.4 : 1.4} />
        <rect x="28" y="34" width="78" height="20" rx="10" fill="#fcb640" fillOpacity="0.24" stroke="#fcb640" />
        <text x="67" y="47" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fde68a">
          Vendedor
        </text>
        <rect x="28" y="60" width="78" height="20" rx="10" fill="#38bdf8" fillOpacity="0.2" stroke="#38bdf8" />
        <text x="67" y="73" textAnchor="middle" fontSize="8" fontWeight="800" fill="#bae6fd">
          Caja / Cobro
        </text>
        <rect x="28" y="86" width="78" height="20" rx="10" fill="#10b981" fillOpacity="0.2" stroke="#34d399" />
        <text x="67" y="99" textAnchor="middle" fontSize="8" fontWeight="800" fill="#a7f3d0">
          Administrador
        </text>
      </g>
      <path d="M122 70 H148" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
      <g className={paso === 1 ? 'escudo-pulso-demo' : undefined} opacity={paso === 1 ? 1 : 0.55}>
        <path
          d="M190 22 L228 36 V68 C228 94 210 110 190 118 C170 110 152 94 152 68 V36 L190 22 Z"
          fill="#4f432b"
          stroke="#fcb640"
          strokeWidth={paso === 1 ? 2.5 : 1.6}
        />
        <text x="190" y="68" textAnchor="middle" fontSize="14" fontWeight="900" fill="#fcb640">
          2FA
        </text>
        <text x="190" y="85" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#fef3c7">
          QR obligatorio
        </text>
      </g>
      <path d="M234 70 H260" stroke="#10b981" strokeWidth="2.4" className="flujo-linea-animada" />
      <g className={paso === 2 ? 'nodo-flujo-1' : undefined} opacity={paso === 2 ? 1 : 0.55}>
        <rect x="264" y="26" width="80" height="88" rx="11" fill="#1e3a30" stroke="#10b981" strokeWidth={paso === 2 ? 2.4 : 1.4} />
        <circle cx="304" cy="58" r="14" fill="#10b981" fillOpacity="0.25" stroke="#34d399" strokeWidth="1.6" />
        <path d="M298 58 L302 62 L311 53" stroke="#34d399" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <text x="304" y="89" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ecfdf5">
          Respaldo
        </text>
        <text x="304" y="102" textAnchor="middle" fontSize="7.2" fill="#a7f3d0">
          Diario 03:00
        </text>
      </g>
    </svg>
  )
}
