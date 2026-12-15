'use client'

/**
 * @module admin/componentes/diagramas-animados
 * Reproductor interactivo de mini-videos vectoriales paso a paso para TODAS las guías de RuizOS
 * (8 procesos completos · 29 escenas animadas a 60 FPS usando solo SVG + CSS keyframes,
 * 100 % compatibles con la CSP estricta y `prefers-reduced-motion`).
 *
 * - Cada guía reproduce automáticamente sus escenas paso a paso cada 3.6 s y sincroniza
 *   la tarjeta de instrucciones activa en dorado.
 * - Incluye barra de progreso animada, botones Anterior/Siguiente, Pausar/Reproducir y
 *   selector numérico de pasos para ver cada proceso al ritmo del usuario.
 */

import { cn } from '@ruiz/ui'
import { useEffect, useState } from 'react'

interface EscenaMeta {
  etiqueta: string
  subtitulo: string
}

const ESCENAS_POR_GUIA: Record<string, EscenaMeta[]> = {
  desarrollos: [
    { etiqueta: 'Datos básicos', subtitulo: 'Nombre, clave automática y apartado' },
    { etiqueta: 'Abrir estudio', subtitulo: 'Un clic para cargar plano o lienzo limpio' },
    { etiqueta: 'Trazar en bloque', subtitulo: 'Manzana completa + precios en 1 clic' },
    { etiqueta: 'Portada y Portal', subtitulo: 'Foto principal y desarrollo en vivo' },
  ],
  'editor-plano': [
    { etiqueta: 'Lienzo / Calca', subtitulo: 'Rejilla magnética o fondo temporal' },
    { etiqueta: 'Formas sin encime', subtitulo: 'Rectángulo, chaflán, trapecio, L y calles' },
    { etiqueta: 'Medidas y precio', subtitulo: '8m × 20m, linderos y valor al instante' },
    { etiqueta: 'Guardar y publicar', subtitulo: 'Colores en vivo en Admin y Portal' },
  ],
  'lotes-csv': [
    { etiqueta: 'Plantilla oficial', subtitulo: 'Descarga columnas exactas para Excel' },
    { etiqueta: 'Escáner previo', subtitulo: 'Valida fila por fila sin modificar la BD' },
    { etiqueta: 'Auto-vincular', subtitulo: 'Empareja claves del CSV con el plano' },
  ],
  'ventas-apartados': [
    { etiqueta: 'Cliente cifrado', subtitulo: 'Alta rápida con CURP/RFC protegidos' },
    { etiqueta: 'Apartar en mapa', subtitulo: 'Clic en lote verde → cambia a ámbar' },
    { etiqueta: 'Enganche y plan', subtitulo: 'Formaliza calendario de mensualidades' },
    { etiqueta: 'Contrato oficial', subtitulo: 'PDF con huella SHA-256 + invitación' },
  ],
  'cobranza-caja': [
    { etiqueta: 'Cuenta bancaria', subtitulo: 'Cuentas concentradoras listas para cobro' },
    { etiqueta: 'Cobro en caja', subtitulo: 'Monto y referencia única anti-duplicado' },
    { etiqueta: 'Saldo y recibo', subtitulo: 'Saldo en vivo + recibo PDF al instante' },
    { etiqueta: 'Convenios', subtitulo: 'Reestructura atrasos conservando historial' },
  ],
  'clientes-portal': [
    { etiqueta: 'Expediente', subtitulo: 'Datos del comprador y beneficiario' },
    { etiqueta: 'Bóveda cifrada', subtitulo: 'INE y documentos con AES-256-GCM' },
    { etiqueta: 'Portal cliente', subtitulo: 'Invitación personal → recibos y saldo' },
  ],
  'sitio-imagenes': [
    { etiqueta: 'Fotos en 1 clic', subtitulo: 'Cambia cualquiera de las 31 fotos web' },
    { etiqueta: 'Tarjetas simples', subtitulo: 'Edita WhatsApp, redes y pasos sin código' },
    { etiqueta: 'Correos fáciles', subtitulo: 'Botones de datos sin escribir variables' },
    { etiqueta: 'Restaurar 1 clic', subtitulo: 'Vuelve a versiones anteriores en 1 clic' },
  ],
  'equipo-seguridad': [
    { etiqueta: 'Roles mínimos', subtitulo: 'Cada persona ve solo su área asignada' },
    { etiqueta: 'Escudo 2FA QR', subtitulo: 'Escaneo obligatorio en primer acceso' },
    { etiqueta: 'Respaldo diario', subtitulo: 'Bitácora inmutable y copia cifrada 03:00' },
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

      {/* Barra superior estilo reproductor de video interactivo */}
      <div className="relative z-10 flex items-center justify-between gap-2 border-b border-white/10 bg-black/25 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300 uppercase">
            <span className={cn('size-1.5 rounded-full bg-emerald-400', reproduciendo ? 'estado-latido' : '')} aria-hidden="true" />
            {reproduciendo ? 'Animación' : 'Pausado'}
          </span>
          <span className="truncate text-[11px] font-semibold text-acento">
            Paso {paso + 1}/{escenas.length} · {meta.etiqueta}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => irAPaso(paso - 1)}
            aria-label="Escena anterior"
            className="cursor-pointer rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white transition-colors hover:border-acento hover:text-acento"
          >
            ◀
          </button>
          <button
            type="button"
            onClick={() => setReproduciendo((v) => !v)}
            aria-label={reproduciendo ? 'Pausar animación del tutorial' : 'Reproducir animación del tutorial'}
            className="cursor-pointer rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white transition-colors hover:border-acento hover:text-acento"
          >
            {reproduciendo ? '⏸ Pausar' : '▶ Ver'}
          </button>
          <button
            type="button"
            onClick={() => irAPaso(paso + 1)}
            aria-label="Escena siguiente"
            className="cursor-pointer rounded-md border border-white/15 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white transition-colors hover:border-acento hover:text-acento"
          >
            ▶
          </button>
        </div>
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
          {clave === 'desarrollos' ? (
            <EscenaDesarrollos paso={paso} />
          ) : clave === 'editor-plano' ? (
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

/* ============================================================================
 * 1. DESARROLLOS DESDE CERO (4 escenas animadas)
 * ============================================================================ */
function EscenaDesarrollos({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#d4a028" strokeWidth="1.5" />
        <rect x="12" y="10" width="336" height="24" rx="12" fill="#3a383e" />
        <text x="26" y="25" fontSize="8.5" fontWeight="700" fill="#fcb640">
          NUEVO DESARROLLO · FORMULARIO SIMPLE
        </text>
        {/* Campos animándose */}
        <text x="28" y="50" fontSize="7.5" fontWeight="700" fill="#64748b">
          Nombre del desarrollo
        </text>
        <rect x="28" y="54" width="190" height="22" rx="5" fill="#ffffff" stroke="#cbd5e1" />
        <rect x="34" y="60" width="136" height="10" rx="3" fill="#e2e8f0" className="demo-llenado-campo" />
        <text x="36" y="68" fontSize="8.5" fontWeight="800" fill="#0f172a">
          Valle de Flores
        </text>
        {/* Clave automática */}
        <text x="230" y="50" fontSize="7.5" fontWeight="700" fill="#64748b">
          Clave (automática)
        </text>
        <rect x="230" y="54" width="102" height="22" rx="5" fill="#fef3c7" stroke="#fcb640" strokeWidth="1.5" className="demo-cota-pop" />
        <text x="281" y="68" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#78350f">
          VDF ✓
        </text>
        {/* Apartado y Enganche */}
        <rect x="28" y="88" width="144" height="26" rx="6" fill="#ffffff" stroke="#cbd5e1" />
        <text x="38" y="104" fontSize="8.5" fontWeight="700" fill="#0f172a">
          Apartado: $2,000 MXN
        </text>
        <rect x="184" y="88" width="148" height="26" rx="6" fill="#ffffff" stroke="#cbd5e1" />
        <text x="194" y="104" fontSize="8.5" fontWeight="700" fill="#0f172a">
          Enganche: $15,000 MXN
        </text>
        <rect x="114" y="121" width="132" height="19" rx="6" fill="#10b981" />
        <text x="180" y="133" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#052e16">
          Crear desarrollo →
        </text>
      </svg>
    )
  }

  if (paso === 1) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#d4a028" strokeWidth="1.5" />
        <rect x="26" y="24" width="308" height="44" rx="10" fill="#fef3c7" stroke="#fcb640" strokeWidth="1.4" />
        <text x="38" y="42" fontSize="8.5" fontWeight="800" fill="#92400e">
          PASO SIGUIENTE RECOMENDADO
        </text>
        <text x="38" y="57" fontSize="8" fill="#78350f">
          Sube tu plano (JPG, PDF AutoCAD) o crea lienzo limpio
        </text>
        <rect x="206" y="34" width="118" height="24" rx="7" fill="#2d2c30" />
        <text x="265" y="49" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fcb640">
          Abrir editor de plano
        </text>
        {/* Rejilla magnética debajo */}
        <rect x="26" y="78" width="308" height="58" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeDasharray="4 3" />
        <path d="M36 96 H324 M36 114 H324 M96 82 V132 M166 82 V132 M236 82 V132" stroke="#e2e8f0" strokeWidth="1" />
        <text x="180" y="111" textAnchor="middle" fontSize="9" fontWeight="700" fill="#065f46">
          Lienzo limpio o calca PDF listos para trazar
        </text>
        <g className="demo-cursor-clic">
          <circle cx="204" cy="24" r="6" stroke="#fcb640" strokeWidth="2" className="demo-ripple-clic" />
          <path d="M204 24 L214 33 L209 34 L207 40 Z" fill="#0f172a" stroke="#ffffff" strokeWidth="1.2" />
        </g>
      </svg>
    )
  }

  if (paso === 2) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#ffffff" stroke="#d4a028" strokeWidth="1.5" />
        <rect x="26" y="24" width="58" height="72" rx="6" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="lote-pulso-1" />
        <rect x="92" y="24" width="58" height="72" rx="6" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="lote-pulso-2" />
        <rect x="158" y="24" width="58" height="72" rx="6" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="lote-pulso-3" />
        <text x="55" y="56" textAnchor="middle" fontSize="10" fontWeight="900" fill="#052e16">
          A-1
        </text>
        <text x="55" y="70" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#064e3b">
          160 m²
        </text>
        <text x="121" y="56" textAnchor="middle" fontSize="10" fontWeight="900" fill="#052e16">
          A-2
        </text>
        <text x="121" y="70" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#064e3b">
          160 m²
        </text>
        <text x="187" y="56" textAnchor="middle" fontSize="10" fontWeight="900" fill="#052e16">
          A-3
        </text>
        <text x="187" y="70" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#064e3b">
          160 m²
        </text>
        {/* Caja de alta en bloque */}
        <rect x="228" y="24" width="108" height="72" rx="8" fill="#fef3c7" stroke="#fcb640" strokeWidth="1.5" />
        <text x="282" y="42" textAnchor="middle" fontSize="8" fontWeight="800" fill="#78350f">
          ALTA EN BLOQUE
        </text>
        <text x="282" y="58" textAnchor="middle" fontSize="8" fill="#92400e">
          $2,500 / m²
        </text>
        <rect x="238" y="68" width="88" height="20" rx="5" fill="#10b981" />
        <text x="282" y="81" textAnchor="middle" fontSize="8" fontWeight="800" fill="#052e16">
          Crear 3 lotes ✓
        </text>
        {/* Cursor trazando */}
        <g className="cursor-demo-animado">
          <circle cx="38" cy="36" r="5" fill="#fcb640" stroke="#0f172a" strokeWidth="1.2" />
          <path d="M38 36 L48 44 L43 45 L41 51 Z" fill="#0f172a" stroke="#ffffff" strokeWidth="1" />
        </g>
        <rect x="74" y="110" width="212" height="22" rx="11" fill="#ecfdf5" stroke="#10b981" />
        <text x="180" y="124" textAnchor="middle" fontSize="8" fontWeight="800" fill="#065f46">
          ✓ Manzana trazada con medidas y precio en 1 clic
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
      <rect x="12" y="10" width="336" height="136" rx="12" fill="#1d342b" stroke="#10b981" strokeWidth="1.6" />
      <rect x="26" y="24" width="136" height="92" rx="10" fill="#2d2c30" stroke="#fcb640" strokeWidth="1.5" />
      <path d="M36 104 L68 68 L94 90 L118 72 L152 104 Z" fill="#fcb640" className="foto-brillo-demo" />
      <circle cx="132" cy="54" r="8" fill="#fde68a" className="foto-brillo-demo" />
      <text x="94" y="40" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fef3c7">
        FOTO DE PORTADA ✓
      </text>
      <path d="M168 70 H194" stroke="#34d399" strokeWidth="2.4" className="flujo-linea-animada" />
      <rect x="200" y="24" width="134" height="92" rx="10" fill="#064e3b" stroke="#34d399" strokeWidth="1.5" />
      <text x="267" y="44" textAnchor="middle" fontSize="9" fontWeight="900" fill="#ecfdf5">
        PORTAL PÚBLICO
      </text>
      <rect x="216" y="54" width="102" height="22" rx="11" fill="#10b981" className="demo-pulso-sello" />
      <text x="267" y="68" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#052e16">
        ● ACTIVO EN VIVO
      </text>
      <text x="267" y="96" textAnchor="middle" fontSize="7.5" fill="#a7f3d0">
        Mapa + Fotos + Cotizador
      </text>
      <text x="180" y="135" textAnchor="middle" fontSize="8" fontWeight="700" fill="#a7f3d0">
        Tus compradores ya ven lotes disponibles en tiempo real
      </text>
    </svg>
  )
}

/* ============================================================================
 * 2. ESTUDIO DE PLANOS (4 escenas animadas)
 * ============================================================================ */
function EscenaPlano({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#d4a028" strokeWidth="1.5" />
        <rect x="12" y="10" width="336" height="24" rx="12" fill="#3a383e" />
        <text x="26" y="25" fontSize="8.5" fontWeight="700" fill="#fcb640">
          ESTUDIO DE PLANOS · IMÁN ANTI-ENCIME ACTIVO
        </text>
        <path d="M24 54 H336 M24 76 H336 M24 98 H336 M24 120 H336 M60 40 V138 M104 40 V138 M148 40 V138 M192 40 V138 M236 40 V138 M280 40 V138" stroke="#e2e8f0" strokeWidth="1" />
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
        <rect x="20" y="88" width="320" height="22" rx="4" fill="#e2e8f0" stroke="#cbd5e1" />
        <path d="M32 99 H328" stroke="#94a3b8" strokeWidth="1.4" className="flujo-linea-animada" />
        <text x="180" y="102" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#475569">
          AV. PRINCIPAL (URBANIZACIÓN DETRÁS)
        </text>
        <line x1="158" y1="18" x2="158" y2="140" stroke="#0ea5e9" strokeWidth="1.2" strokeDasharray="4 3" />
        <line x1="22" y1="78" x2="338" y2="78" stroke="#0ea5e9" strokeWidth="1.2" strokeDasharray="4 3" />
        <rect x="28" y="24" width="54" height="54" rx="4" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="lote-pulso-1" />
        <text x="55" y="53" textAnchor="middle" fontSize="8" fontWeight="800" fill="#064e3b">
          Rect.
        </text>
        <path d="M92 24 H148 V64 L134 78 H92 Z" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="demo-trazo-vivo" />
        <text x="118" y="53" textAnchor="middle" fontSize="8" fontWeight="800" fill="#064e3b">
          Chaflán
        </text>
        <path d="M168 24 H214 L224 78 H158 Z" fill="#3b82f6" stroke="#1d4ed8" strokeWidth="1.6" className="lote-pulso-2" />
        <text x="191" y="53" textAnchor="middle" fontSize="8" fontWeight="800" fill="#1e3a8a">
          Trapecio
        </text>
        <path d="M234 24 H268 V50 H292 V78 H234 Z" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="lote-pulso-3" />
        <text x="255" y="64" textAnchor="middle" fontSize="8" fontWeight="800" fill="#064e3b">
          En L
        </text>
        <rect x="302" y="24" width="38" height="54" rx="6" fill="#bbf7d0" stroke="#15803d" strokeWidth="1.4" />
        <text x="321" y="54" textAnchor="middle" fontSize="7" fontWeight="700" fill="#166534">
          Parque
        </text>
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
        <path d="M44 36 H146 V108 L130 124 H44 Z" fill="#10b981" fillOpacity="0.45" stroke="#0f172a" strokeWidth="2.2" />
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

/* ============================================================================
 * 3. CARGA MASIVA EXCEL / CSV (3 escenas animadas)
 * ============================================================================ */
function EscenaCsv({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#10b981" strokeWidth="1.5" />
        <rect x="26" y="22" width="166" height="26" rx="7" fill="#065f46" />
        <text x="109" y="38" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ecfdf5">
          ↓ Descargar plantilla CSV
        </text>
        {/* Hoja Excel apareciendo */}
        <g className="demo-subir-tarjeta">
          <rect x="26" y="58" width="308" height="74" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.4" />
          <rect x="26" y="58" width="308" height="22" rx="8" fill="#ecfdf5" />
          <text x="58" y="72" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#065f46">
            manzana
          </text>
          <text x="124" y="72" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#065f46">
            nolote
          </text>
          <text x="198" y="72" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#065f46">
            superficie
          </text>
          <text x="282" y="72" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#065f46">
            preciopormt2
          </text>
          <text x="58" y="96" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">
            A
          </text>
          <text x="124" y="96" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">
            1
          </text>
          <text x="198" y="96" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">
            160.00
          </text>
          <text x="282" y="96" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#047857">
            2500.00
          </text>
          <line x1="36" y1="106" x2="324" y2="106" stroke="#e2e8f0" />
          <text x="58" y="121" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">
            A
          </text>
          <text x="124" y="121" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">
            2
          </text>
          <text x="198" y="121" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">
            180.00
          </text>
          <text x="282" y="121" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#047857">
            2600.00
          </text>
        </g>
        <g className="demo-cursor-clic">
          <circle cx="96" cy="18" r="6" stroke="#fcb640" strokeWidth="2" className="demo-ripple-clic" />
          <path d="M96 18 L106 27 L101 28 L99 34 Z" fill="#0f172a" stroke="#ffffff" strokeWidth="1" />
        </g>
      </svg>
    )
  }

  if (paso === 1) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#2d2c30" stroke="#fcb640" strokeWidth="1.6" />
        <text x="28" y="30" fontSize="8.5" fontWeight="800" fill="#fde68a">
          VALIDADOR SIN RIESGO · SIMULACRO PREVIO
        </text>
        {/* Filas siendo escaneadas */}
        {[
          { y: 42, txt: 'Fila 1 · Lote A-1 · 160 m² · $400,000' },
          { y: 66, txt: 'Fila 2 · Lote A-2 · 180 m² · $468,000' },
          { y: 90, txt: 'Fila 3 · Lote A-3 · 150 m² · $375,000' },
        ].map((f) => (
          <g key={f.txt}>
            <rect x="28" y={f.y} width="304" height="18" rx="4" fill="#3f3d44" stroke="#64748b" strokeWidth="0.8" />
            <text x="38" y={f.y + 12} fontSize="8" fontWeight="600" fill="#f8fafc">
              {f.txt}
            </text>
            <text x="312" y={f.y + 12} textAnchor="end" fontSize="8" fontWeight="800" fill="#34d399">
              OK ✓
            </text>
          </g>
        ))}
        {/* Láser escáner animado recorriendo verticalmente */}
        <g className="demo-escaner-y">
          <rect x="24" y="42" width="312" height="4" rx="2" fill="#fcb640" />
        </g>
        <rect x="78" y="118" width="204" height="20" rx="10" fill="#10b981" />
        <text x="180" y="131" textAnchor="middle" fontSize="8" fontWeight="900" fill="#052e16">
          ✓ 0 errores detectados · Listo para importar
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
      <rect x="12" y="10" width="336" height="136" rx="12" fill="#1e3a30" stroke="#34d399" strokeWidth="1.6" />
      <text x="180" y="29" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#a7f3d0">
        AUTO-VINCULAR CLAVES DEL CSV AL PLANO
      </text>
      {/* Lista CSV izquierda */}
      <rect x="24" y="42" width="96" height="24" rx="6" fill="#064e3b" stroke="#34d399" />
      <text x="72" y="57" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ecfdf5">
        CSV: A-1
      </text>
      <rect x="24" y="74" width="96" height="24" rx="6" fill="#064e3b" stroke="#34d399" />
      <text x="72" y="89" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ecfdf5">
        CSV: A-2
      </text>
      <rect x="24" y="106" width="96" height="24" rx="6" fill="#064e3b" stroke="#34d399" />
      <text x="72" y="121" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ecfdf5">
        CSV: A-3
      </text>
      {/* Rayos de emparejamiento animados */}
      <path d="M124 54 H210 M124 86 H210 M124 118 H210" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
      {/* Figuras en el mapa derecha */}
      <rect x="216" y="42" width="118" height="88" rx="10" fill="#f8fafc" stroke="#10b981" strokeWidth="1.5" />
      <rect x="226" y="52" width="30" height="68" rx="4" fill="#10b981" className="lote-pulso-1" />
      <rect x="260" y="52" width="30" height="68" rx="4" fill="#10b981" className="lote-pulso-2" />
      <rect x="294" y="52" width="30" height="68" rx="4" fill="#10b981" className="lote-pulso-3" />
      <text x="241" y="90" textAnchor="middle" fontSize="8" fontWeight="900" fill="#052e16">
        A-1
      </text>
      <text x="275" y="90" textAnchor="middle" fontSize="8" fontWeight="900" fill="#052e16">
        A-2
      </text>
      <text x="309" y="90" textAnchor="middle" fontSize="8" fontWeight="900" fill="#052e16">
        A-3
      </text>
    </svg>
  )
}

/* ============================================================================
 * 4. VENTAS, APARTADOS Y CONTRATOS (4 escenas animadas)
 * ============================================================================ */
function EscenaVenta({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#d4a028" strokeWidth="1.5" />
        <rect x="12" y="10" width="336" height="24" rx="12" fill="#3a383e" />
        <text x="26" y="25" fontSize="8.5" fontWeight="700" fill="#fcb640">
          1. EXPEDIENTE DEL COMPRADOR · CIFRADO AUTOMÁTICO
        </text>
        <rect x="28" y="46" width="186" height="86" rx="9" fill="#ffffff" stroke="#cbd5e1" />
        <text x="40" y="64" fontSize="9" fontWeight="800" fill="#0f172a">
          María López Hernández
        </text>
        <rect x="40" y="72" width="150" height="10" rx="3" fill="#e2e8f0" className="demo-llenado-campo" />
        <text x="40" y="96" fontSize="7.8" fill="#475569">
          Tel: 33 1234 5678
        </text>
        <text x="40" y="112" fontSize="7.8" fontWeight="700" fill="#065f46">
          CURP / RFC / INE: ••••••••••
        </text>
        {/* Escudo AES-256 pulsando */}
        <g className="demo-pulso-sello">
          <rect x="228" y="46" width="106" height="86" rx="10" fill="#2d2c30" stroke="#fcb640" strokeWidth="1.8" />
          <rect x="266" y="72" width="30" height="24" rx="5" fill="#fcb640" />
          <path d="M273 72 V65 C273 59 289 59 289 65 V72" stroke="#fde68a" strokeWidth="2.4" />
          <text x="281" y="114" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fef3c7">
            AES-256-GCM ✓
          </text>
        </g>
      </svg>
    )
  }

  if (paso === 1) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#ffffff" stroke="#d4a028" strokeWidth="1.5" />
        {/* Mini mapa con lote cambiando de Verde -> Ámbar */}
        <rect x="26" y="24" width="76" height="52" rx="6" fill="#10b981" stroke="#065f46" strokeWidth="1.6" className="demo-cambio-estado" />
        <text x="64" y="48" textAnchor="middle" fontSize="11" fontWeight="900" fill="#0f172a">
          Lote 1-4
        </text>
        <text x="64" y="64" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#1e293b">
          Verde → Ámbar
        </text>
        <rect x="110" y="24" width="58" height="52" rx="6" fill="#10b981" fillOpacity="0.6" stroke="#065f46" />
        <rect x="26" y="84" width="142" height="48" rx="6" fill="#e2e8f0" />
        <text x="97" y="112" textAnchor="middle" fontSize="8" fontWeight="700" fill="#475569">
          BLVD. PRINCIPAL
        </text>
        {/* Inspector lateral con botón dorado */}
        <rect x="184" y="24" width="150" height="108" rx="10" fill="#2d2c30" />
        <text x="259" y="44" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#ffffff">
          Lote 1-4 · $288,000
        </text>
        <text x="259" y="60" textAnchor="middle" fontSize="7.5" fill="#fde68a">
          Apartado desde $2,000 MXN
        </text>
        <rect x="198" y="76" width="122" height="28" rx="7" fill="#fcb640" />
        <text x="259" y="93" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#2d2c30">
          Apartar este lote →
        </text>
        <text x="259" y="120" textAnchor="middle" fontSize="7.2" fill="#a7f3d0">
          Bloqueo inmediato sin duplicar
        </text>
        <g className="demo-cursor-clic">
          <circle cx="198" cy="64" r="6" stroke="#fcb640" strokeWidth="2" className="demo-ripple-clic" />
          <path d="M198 64 L208 73 L203 74 L201 80 Z" fill="#ffffff" stroke="#0f172a" strokeWidth="1" />
        </g>
      </svg>
    )
  }

  if (paso === 2) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#38bdf8" strokeWidth="1.5" />
        <text x="28" y="30" fontSize="8.5" fontWeight="800" fill="#0369a1">
          3. ENGANCHE CUBIERTO → CALENDARIO FIJO DE MENSUALIDADES
        </text>
        <rect x="28" y="40" width="304" height="12" rx="6" fill="#e2e8f0" />
        <rect x="28" y="40" width="304" height="12" rx="6" fill="#10b981" className="demo-llenado-campo" />
        {/* 4 mensualidades apareciendo */}
        {[
          { x: 28, m: 'Mes 1', p: '$6,800', cls: 'lote-pulso-1' },
          { x: 106, m: 'Mes 2', p: '$6,800', cls: 'lote-pulso-2' },
          { x: 184, m: 'Mes 3', p: '$6,800', cls: 'lote-pulso-3' },
          { x: 262, m: 'Mes 4', p: '$6,800', cls: 'lote-pulso-1' },
        ].map((c) => (
          <g key={c.m} className={c.cls}>
            <rect x={c.x} y="64" width="70" height="50" rx="8" fill="#ffffff" stroke="#0284c7" strokeWidth="1.5" />
            <text x={c.x + 35} y="84" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#0f172a">
              {c.m}
            </text>
            <text x={c.x + 35} y="100" textAnchor="middle" fontSize="9" fontWeight="900" fill="#0369a1">
              {c.p}
            </text>
          </g>
        ))}
        <text x="180" y="134" textAnchor="middle" fontSize="8" fontWeight="700" fill="#065f46">
          ✓ Plan congelado: cambios de lista no alteran ventas firmadas
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
      <rect x="12" y="10" width="336" height="136" rx="12" fill="#1e3a30" stroke="#10b981" strokeWidth="1.6" />
      <g className="demo-deslizar-recibo">
        <rect x="34" y="24" width="144" height="108" rx="9" fill="#ffffff" stroke="#10b981" strokeWidth="2" />
        <rect x="46" y="36" width="120" height="16" rx="4" fill="#2d2c30" />
        <text x="106" y="47" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fcb640">
          CONTRATO PDF OFICIAL
        </text>
        <line x1="48" y1="66" x2="162" y2="66" stroke="#cbd5e1" strokeWidth="2.5" />
        <line x1="48" y1="78" x2="148" y2="78" stroke="#cbd5e1" strokeWidth="2.5" />
        <line x1="48" y1="90" x2="156" y2="90" stroke="#cbd5e1" strokeWidth="2.5" />
        <rect x="48" y="102" width="116" height="20" rx="5" fill="#ecfdf5" stroke="#10b981" />
        <text x="106" y="115" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#065f46">
          Huella SHA-256 ✓
        </text>
      </g>
      <path d="M184 78 H212" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
      <rect x="218" y="34" width="116" height="88" rx="10" fill="#064e3b" stroke="#34d399" strokeWidth="1.6" className="demo-pulso-sello" />
      <text x="276" y="64" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#ecfdf5">
        Invitar al Portal
      </text>
      <text x="276" y="82" textAnchor="middle" fontSize="7.5" fill="#a7f3d0">
        El comprador ve su
      </text>
      <text x="276" y="95" textAnchor="middle" fontSize="7.5" fill="#a7f3d0">
        contrato y recibos 24/7
      </text>
    </svg>
  )
}

/* ============================================================================
 * 5. CAJA, PAGOS, RECIBOS Y CONVENIOS (4 escenas animadas)
 * ============================================================================ */
function EscenaCaja({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#2d2c30" stroke="#fcb640" strokeWidth="1.6" />
        <rect x="34" y="28" width="292" height="100" rx="14" fill="#3f3d44" stroke="#fcb640" strokeWidth="1.8" />
        <text x="52" y="52" fontSize="11" fontWeight="900" fill="#fcb640">
          BBVA · Cuenta Concentradora
        </text>
        <text x="52" y="74" fontSize="9" fontWeight="700" fill="#e2e8f0">
          CLABE: 0123 2000 1234 5678 99
        </text>
        <rect x="52" y="90" width="136" height="22" rx="11" fill="#10b981" className="demo-pulso-sello" />
        <text x="120" y="104" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#052e16">
          ● ACTIVA PARA COBROS ✓
        </text>
        <text x="256" y="104" textAnchor="middle" fontSize="8" fill="#cbd5e1">
          Tesorería → Cuentas
        </text>
      </svg>
    )
  }

  if (paso === 1) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#2d2c30" stroke="#fcb640" strokeWidth="1.5" />
        <rect x="24" y="28" width="106" height="100" rx="10" fill="#4f432b" stroke="#fcb640" strokeWidth="1.8" />
        <text x="77" y="52" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fde68a">
          VENTANILLA CAJA
        </text>
        <text x="77" y="80" textAnchor="middle" fontSize="18" fontWeight="900" fill="#fcb640">
          $6,800
        </text>
        <text x="77" y="102" textAnchor="middle" fontSize="7.5" fill="#fef3c7">
          SPEI · Efectivo · Tarjeta
        </text>
        <path d="M134 78 H212" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
        <g className="moneda-flujo-demo">
          <circle cx="138" cy="78" r="10" fill="#fcb640" stroke="#78350f" strokeWidth="1.6" />
          <text x="138" y="82" textAnchor="middle" fontSize="11" fontWeight="900" fill="#2d2c30">
            $
          </text>
        </g>
        <rect x="218" y="28" width="118" height="100" rx="10" fill="#1e3a30" stroke="#34d399" strokeWidth="1.8" />
        <text x="277" y="54" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ecfdf5">
          REF. PROTEGIDA
        </text>
        <rect x="230" y="66" width="94" height="22" rx="5" fill="#064e3b" stroke="#34d399" />
        <text x="277" y="80" textAnchor="middle" fontSize="8" fontWeight="800" fill="#a7f3d0">
          SPEI-9482 ✓
        </text>
        <text x="277" y="108" textAnchor="middle" fontSize="7.2" fill="#a7f3d0">
          Bloquea cobros duplicados
        </text>
      </svg>
    )
  }

  if (paso === 2) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#1e3a30" stroke="#10b981" strokeWidth="1.6" />
        <text x="28" y="32" fontSize="8.5" fontWeight="800" fill="#a7f3d0">
          SALDO ACTUALIZADO EN VIVO + RECIBO PDF OFICIAL
        </text>
        <rect x="28" y="44" width="164" height="14" rx="7" fill="#064e3b" />
        <rect x="28" y="44" width="164" height="14" rx="7" fill="#34d399" className="barra-saldo-demo" />
        <text x="28" y="76" fontSize="9" fontWeight="800" fill="#ecfdf5">
          Pagado: $83,566.67 MXN
        </text>
        <text x="28" y="94" fontSize="8" fill="#a7f3d0">
          Visible al instante en Portal Cliente
        </text>
        <g className="demo-deslizar-recibo">
          <rect x="210" y="34" width="122" height="98" rx="9" fill="#ffffff" stroke="#10b981" strokeWidth="2" />
          <rect x="222" y="46" width="98" height="16" rx="4" fill="#10b981" />
          <text x="271" y="57" textAnchor="middle" fontSize="8" fontWeight="900" fill="#052e16">
            RECIBO PDF ✓
          </text>
          <line x1="224" y1="74" x2="318" y2="74" stroke="#cbd5e1" strokeWidth="2.5" />
          <line x1="224" y1="86" x2="296" y2="86" stroke="#cbd5e1" strokeWidth="2.5" />
          <text x="271" y="114" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#047857">
            Folio #RUIZ-0148
          </text>
        </g>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
      <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#fcb640" strokeWidth="1.5" />
      <text x="180" y="28" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#78350f">
        CONVENIO DE REGULARIZACIÓN AUDITADO
      </text>
      {/* Cuotas vencidas izquierda */}
      <rect x="24" y="42" width="122" height="86" rx="10" fill="#fef2f2" stroke="#f87171" strokeWidth="1.5" />
      <text x="85" y="60" textAnchor="middle" fontSize="8" fontWeight="800" fill="#991b1b">
        Atraso detectado
      </text>
      <rect x="38" y="70" width="94" height="18" rx="4" fill="#ef4444" />
      <text x="85" y="82" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#ffffff">
        2 cuotas vencidas
      </text>
      <text x="85" y="112" textAnchor="middle" fontSize="7" fill="#7f1d1d">
        Historial intacto
      </text>
      <path d="M152 85 H196" stroke="#fcb640" strokeWidth="2.6" className="flujo-linea-animada" />
      {/* Nuevo plan verde derecha */}
      <g className="demo-subir-tarjeta">
        <rect x="202" y="42" width="134" height="86" rx="10" fill="#ecfdf5" stroke="#10b981" strokeWidth="1.8" />
        <text x="269" y="60" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#065f46">
          Nuevo acuerdo ✓
        </text>
        <rect x="216" y="70" width="106" height="18" rx="4" fill="#10b981" />
        <text x="269" y="82" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#052e16">
          Parcialidades al día
        </text>
        <text x="269" y="112" textAnchor="middle" fontSize="7.2" fill="#065f46">
          Registrado en bitácora
        </text>
      </g>
    </svg>
  )
}

/* ============================================================================
 * 6. PERSONALIZAR SITIO, FOTOS Y CORREOS (4 escenas animadas)
 * ============================================================================ */
function EscenaPersonalizacion({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#3a383e" stroke="#fcb640" strokeWidth="1.6" />
        <text x="180" y="30" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fde68a">
          1. CAMBIAR CUALQUIER FOTO EN 1 CLIC (31 ESPACIOS)
        </text>
        <rect x="28" y="42" width="152" height="84" rx="9" fill="#27262a" stroke="#94a3b8" strokeWidth="1.4" />
        <path d="M40 116 L76 74 L106 100 L132 80 L168 116 Z" fill="#fcb640" className="foto-brillo-demo" />
        <circle cx="144" cy="64" r="9" fill="#fde68a" className="foto-brillo-demo" />
        <rect x="196" y="50" width="136" height="28" rx="7" fill="#fcb640" />
        <text x="264" y="67" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#2d2c30">
          Cambiar foto desde PC
        </text>
        <rect x="196" y="88" width="136" height="26" rx="7" fill="#1e3a30" stroke="#34d399" />
        <text x="264" y="104" textAnchor="middle" fontSize="8" fontWeight="700" fill="#a7f3d0">
          ✓ En vivo + Restaurar
        </text>
        <g className="demo-cursor-clic">
          <circle cx="204" cy="40" r="6" stroke="#fcb640" strokeWidth="2" className="demo-ripple-clic" />
          <path d="M204 40 L214 49 L209 50 L207 56 Z" fill="#ffffff" stroke="#0f172a" strokeWidth="1" />
        </g>
      </svg>
    )
  }

  if (paso === 1) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#d4a028" strokeWidth="1.5" />
        <text x="28" y="30" fontSize="8.5" fontWeight="800" fill="#475569">
          2. WHATSAPP, REDES Y TEXTOS EN TARJETAS LIMPIAS
        </text>
        <rect x="28" y="40" width="304" height="24" rx="6" fill="#ffffff" stroke="#cbd5e1" />
        <text x="40" y="55" fontSize="8.5" fontWeight="700" fill="#0f172a">
          WhatsApp · 33 3502 1654
        </text>
        <text x="316" y="55" textAnchor="end" fontSize="7.5" fontWeight="700" fill="#dc2626">
          Quitar
        </text>
        <rect x="28" y="70" width="304" height="24" rx="6" fill="#ffffff" stroke="#cbd5e1" />
        <text x="40" y="85" fontSize="8.5" fontWeight="700" fill="#0f172a">
          Instagram · @ruizinmobiliaria
        </text>
        <g className="demo-subir-tarjeta">
          <rect x="28" y="100" width="304" height="26" rx="6" fill="#fef3c7" stroke="#fcb640" strokeWidth="1.5" />
          <text x="40" y="116" fontSize="8.5" fontWeight="800" fill="#78350f">
            + Nueva fila agregada sin códigos raros ✓
          </text>
        </g>
      </svg>
    )
  }

  if (paso === 2) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#3a383e" stroke="#34d399" strokeWidth="1.6" />
        <text x="180" y="30" textAnchor="middle" fontSize="9" fontWeight="800" fill="#a7f3d0">
          3. CORREOS SIN VARIABLES (SOLO BOTONES CLICABLES)
        </text>
        <g className="chip-vuelo-demo">
          <rect x="34" y="42" width="132" height="24" rx="12" fill="#fcb640" />
          <text x="100" y="57" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#2d2c30">
            + Nombre del cliente
          </text>
          <rect x="176" y="42" width="112" height="24" rx="12" fill="#34d399" />
          <text x="232" y="57" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#052e16">
            + Clave del lote
          </text>
        </g>
        <rect x="34" y="86" width="292" height="44" rx="9" fill="#f8fafc" />
        <text x="180" y="104" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#0f172a">
          Hola María López, recibimos tu pago del Lote A-12 ✓
        </text>
        <text x="180" y="120" textAnchor="middle" fontSize="8" fontWeight="700" fill="#047857">
          Vista previa en vivo — Cero programación
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
      <rect x="12" y="10" width="336" height="136" rx="12" fill="#1e3a30" stroke="#34d399" strokeWidth="1.6" />
      <text x="180" y="30" textAnchor="middle" fontSize="9" fontWeight="800" fill="#a7f3d0">
        4. HISTORIAL DE VERSIONES Y RESTAURACIÓN EN 1 CLIC
      </text>
      <rect x="28" y="44" width="142" height="40" rx="8" fill="#064e3b" stroke="#64748b" />
      <text x="99" y="61" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#ecfdf5">
        Versión anterior (ayer)
      </text>
      <text x="99" y="75" textAnchor="middle" fontSize="7.2" fill="#a7f3d0">
        Guardada automáticamente
      </text>
      <path d="M174 64 H206" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
      <rect x="210" y="44" width="122" height="40" rx="8" fill="#fcb640" className="demo-pulso-sello" />
      <text x="271" y="68" textAnchor="middle" fontSize="9" fontWeight="900" fill="#2d2c30">
        ↺ Restaurar 1 clic
      </text>
      <rect x="54" y="102" width="252" height="26" rx="13" fill="#10b981" />
      <text x="180" y="118" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#052e16">
        ✓ Cambio deshecho sin perder historial de auditoría
      </text>
    </svg>
  )
}

/* ============================================================================
 * 7. CLIENTES, DOCUMENTOS E INVITACIÓN AL PORTAL (3 escenas animadas)
 * ============================================================================ */
function EscenaClientes({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#f8fafc" stroke="#fcb640" strokeWidth="1.5" />
        <rect x="12" y="10" width="336" height="24" rx="12" fill="#3a383e" />
        <text x="26" y="25" fontSize="8.5" fontWeight="700" fill="#fcb640">
          1. ALTA DE CLIENTE Y BENEFICIARIO
        </text>
        <circle cx="58" cy="78" r="22" fill="#fef3c7" stroke="#fcb640" strokeWidth="2" />
        <text x="58" y="83" textAnchor="middle" fontSize="13" fontWeight="900" fill="#78350f">
          ML
        </text>
        <rect x="96" y="50" width="230" height="18" rx="4" fill="#ffffff" stroke="#cbd5e1" />
        <rect x="102" y="55" width="142" height="8" rx="3" fill="#e2e8f0" className="demo-llenado-campo" />
        <text x="104" y="62" fontSize="8" fontWeight="700" fill="#0f172a">
          María López · maria@correo.com
        </text>
        <rect x="96" y="76" width="230" height="18" rx="4" fill="#ffffff" stroke="#cbd5e1" />
        <text x="104" y="88" fontSize="8" fill="#475569">
          Beneficiario + domicilio registrados
        </text>
        <rect x="96" y="104" width="154" height="22" rx="11" fill="#10b981" className="demo-pulso-sello" />
        <text x="173" y="118" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#052e16">
          ✓ Expediente creado
        </text>
      </svg>
    )
  }

  if (paso === 1) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#2d2c30" stroke="#fcb640" strokeWidth="1.6" />
        <text x="180" y="29" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fde68a">
          2. DOCUMENTOS CIFRADOS EN REPOSO (AES-256-GCM)
        </text>
        {/* Archivo volando a la bóveda */}
        <g className="demo-vuelo-x">
          <rect x="34" y="52" width="76" height="58" rx="8" fill="#ffffff" stroke="#fcb640" strokeWidth="1.8" />
          <text x="72" y="78" textAnchor="middle" fontSize="9.5" fontWeight="900" fill="#0f172a">
            INE.pdf
          </text>
          <text x="72" y="94" textAnchor="middle" fontSize="7" fontWeight="700" fill="#b45309">
            Subiendo…
          </text>
        </g>
        <path d="M116 81 H212" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
        <rect x="218" y="42" width="114" height="86" rx="12" fill="#1e3a30" stroke="#34d399" strokeWidth="1.8" className="demo-pulso-sello" />
        <rect x="260" y="64" width="30" height="24" rx="5" fill="#10b981" />
        <path d="M267 64 V57 C267 51 283 51 283 57 V64" stroke="#a7f3d0" strokeWidth="2.4" />
        <text x="275" y="106" textAnchor="middle" fontSize="8" fontWeight="800" fill="#ecfdf5">
          Bóveda cifrada ✓
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
      <rect x="12" y="10" width="336" height="136" rx="12" fill="#1e3a30" stroke="#10b981" strokeWidth="1.6" />
      <text x="180" y="28" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#a7f3d0">
        3. ENLACE DE INVITACIÓN → PORTAL PRIVADO DEL CLIENTE
      </text>
      <rect x="24" y="44" width="84" height="78" rx="10" fill="#3a3846" stroke="#38bdf8" strokeWidth="1.6" />
      <rect x="44" y="60" width="44" height="28" rx="4" stroke="#7dd3fc" strokeWidth="1.8" />
      <path d="M45 62 L66 76 L87 62" stroke="#7dd3fc" strokeWidth="1.8" />
      <text x="66" y="108" textAnchor="middle" fontSize="8" fontWeight="800" fill="#e0f2fe">
        Invitación
      </text>
      <path d="M114 83 H192" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
      <g className="demo-subir-tarjeta">
        <rect x="198" y="38" width="136" height="94" rx="12" fill="#ffffff" stroke="#10b981" strokeWidth="2" />
        <rect x="198" y="38" width="136" height="20" rx="12" fill="#2d2c30" />
        <text x="266" y="51" textAnchor="middle" fontSize="7.8" fontWeight="800" fill="#fcb640">
          MI PORTAL RUIZ
        </text>
        <text x="210" y="76" fontSize="8" fontWeight="800" fill="#0f172a">
          ✓ Mis lotes (Lote A-1)
        </text>
        <text x="210" y="94" fontSize="8" fontWeight="700" fill="#047857">
          ✓ Saldo al día en vivo
        </text>
        <text x="210" y="112" fontSize="8" fontWeight="700" fill="#0369a1">
          ↓ Descargar recibos PDF
        </text>
      </g>
    </svg>
  )
}

/* ============================================================================
 * 8. EQUIPO, ROLES, 2FA Y RESPALDOS (3 escenas animadas)
 * ============================================================================ */
function EscenaEquipo({ paso }: { paso: number }) {
  if (paso === 0) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#2d2c30" stroke="#fcb640" strokeWidth="1.5" />
        <text x="180" y="29" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fde68a">
          1. CUENTAS INDIVIDUALES POR ROL (MÍNIMO PRIVILEGIO)
        </text>
        {[
          { x: 24, rol: 'Vendedor', p1: 'Cotizar y', p2: 'apartar lotes', color: '#fcb640', cls: 'lote-pulso-1' },
          { x: 132, rol: 'Caja / Cobro', p1: 'Recibos y', p2: 'cobranza', color: '#38bdf8', cls: 'lote-pulso-2' },
          { x: 240, rol: 'Admin', p1: 'Gobierno y', p2: 'configuración', color: '#34d399', cls: 'lote-pulso-3' },
        ].map((r) => (
          <g key={r.rol} className={r.cls}>
            <rect x={r.x} y="42" width="96" height="88" rx="10" fill="#3f3d44" stroke={r.color} strokeWidth="1.8" />
            <rect x={r.x + 12} y="54" width="72" height="20" rx="10" fill={r.color} />
            <text x={r.x + 48} y="67" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#1e293b">
              {r.rol}
            </text>
            <text x={r.x + 48} y="94" textAnchor="middle" fontSize="8" fill="#f8fafc">
              {r.p1}
            </text>
            <text x={r.x + 48} y="108" textAnchor="middle" fontSize="8" fill="#cbd5e1">
              {r.p2}
            </text>
          </g>
        ))}
      </svg>
    )
  }

  if (paso === 1) {
    return (
      <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
        <rect x="12" y="10" width="336" height="136" rx="12" fill="#2d2c30" stroke="#fcb640" strokeWidth="1.6" />
        <text x="180" y="29" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#fde68a">
          2. DOBLE FACTOR (2FA) OBLIGATORIO CON QR
        </text>
        {/* Código QR con láser escáner */}
        <rect x="34" y="42" width="84" height="84" rx="10" fill="#ffffff" stroke="#fcb640" strokeWidth="1.8" />
        <rect x="44" y="52" width="22" height="22" rx="3" fill="#0f172a" />
        <rect x="86" y="52" width="22" height="22" rx="3" fill="#0f172a" />
        <rect x="44" y="94" width="22" height="22" rx="3" fill="#0f172a" />
        <rect x="74" y="78" width="12" height="12" fill="#0f172a" />
        <rect x="92" y="96" width="14" height="14" fill="#0f172a" />
        <g className="demo-escaner-y">
          <rect x="38" y="48" width="76" height="3.5" rx="2" fill="#10b981" />
        </g>
        <path d="M126 84 H174" stroke="#fcb640" strokeWidth="2.4" className="flujo-linea-animada" />
        {/* Código 6 dígitos + escudo verificado */}
        <rect x="182" y="44" width="148" height="80" rx="12" fill="#1e3a30" stroke="#34d399" strokeWidth="1.8" className="demo-pulso-sello" />
        <text x="256" y="68" textAnchor="middle" fontSize="15" fontWeight="900" fill="#fcb640" letterSpacing="3">
          482 917
        </text>
        <rect x="202" y="84" width="108" height="24" rx="12" fill="#10b981" />
        <text x="256" y="99" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#052e16">
          ✓ 2FA Verificado
        </text>
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 360 156" className="h-auto w-full" fill="none">
      <rect x="12" y="10" width="336" height="136" rx="12" fill="#1e3a30" stroke="#34d399" strokeWidth="1.6" />
      <text x="180" y="29" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#a7f3d0">
        3. BITÁCORA INMUTABLE Y RESPALDO CIFRADO DIARIO
      </text>
      <rect x="26" y="44" width="138" height="84" rx="10" fill="#064e3b" stroke="#34d399" strokeWidth="1.5" />
      <text x="95" y="66" textAnchor="middle" fontSize="11" fontWeight="900" fill="#fcb640">
        03:00 AM
      </text>
      <text x="95" y="86" textAnchor="middle" fontSize="8" fontWeight="700" fill="#ecfdf5">
        .ruizbackup.enc
      </text>
      <text x="95" y="104" textAnchor="middle" fontSize="7.5" fill="#a7f3d0">
        Cifrado AES-256 ✓
      </text>
      <path d="M168 86 H196" stroke="#34d399" strokeWidth="2.4" className="flujo-linea-animada" />
      <rect x="200" y="44" width="134" height="84" rx="10" fill="#ffffff" stroke="#10b981" strokeWidth="1.8" className="demo-pulso-sello" />
      <text x="267" y="66" textAnchor="middle" fontSize="9" fontWeight="900" fill="#065f46">
        SALUD DEL SISTEMA
      </text>
      <text x="267" y="86" textAnchor="middle" fontSize="8" fontWeight="700" fill="#0f172a">
        Base de datos: OK ✓
      </text>
      <text x="267" y="104" textAnchor="middle" fontSize="8" fontWeight="700" fill="#047857">
        Integridad: 100 % ✓
      </text>
    </svg>
  )
}
