/**
 * @module admin/componentes/diagramas-animados
 * Mini-diagramas animados vectoriales (tipo GIF/Lottie en 60 FPS usando solo SVG + CSS keyframes,
 * 100 % compatibles con la CSP estricta de RuizOS y `prefers-reduced-motion`).
 * Explican visualmente en 3 segundos cómo funciona cada proceso del sistema sin paredes de texto.
 */

export function DiagramaAnimadoGuia({ guiaId, className = '' }: { guiaId: string; className?: string }) {
  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-oscuro-suave/20 bg-gradient-to-br from-[#2d2c30] via-[#3a383d] to-[#47444a] p-3 text-sobre-marca shadow-inner ${className}`}
      aria-hidden="true"
    >
      <div className="cabecera-reticula-sutil pointer-events-none absolute inset-0 opacity-50" />
      <div className="relative z-10">
        {guiaId === 'desarrollos' || guiaId === 'editor-plano' ? (
          <DiagramaPlano />
        ) : guiaId === 'lotes-csv' ? (
          <DiagramaCsv />
        ) : guiaId === 'ventas-apartados' ? (
          <DiagramaVenta />
        ) : guiaId === 'cobranza-caja' ? (
          <DiagramaCaja />
        ) : guiaId === 'sitio-imagenes' ? (
          <DiagramaPersonalizacion />
        ) : guiaId === 'clientes-portal' ? (
          <DiagramaClientes />
        ) : (
          <DiagramaEquipo />
        )}
      </div>
    </div>
  )
}

/** Animación: Archivo PDF/JPG -> Editor traza cuadrícula A-1..A-3 -> En vivo en Portal. */
function DiagramaPlano() {
  return (
    <svg viewBox="0 0 360 150" className="h-auto w-full" fill="none">
      {/* Tarjeta archivo entrada PDF / JPG */}
      <g className="nodo-flujo-1">
        <rect x="12" y="34" width="66" height="82" rx="10" fill="#4f4d52" stroke="#fcb640" strokeWidth="1.6" />
        <rect x="22" y="48" width="46" height="22" rx="4" fill="#fcb640" />
        <text x="45" y="63" textAnchor="middle" fontSize="10" fontWeight="800" fill="#2d2c30">
          PDF / IMG
        </text>
        <line x1="22" y1="82" x2="68" y2="82" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
        <line x1="22" y1="92" x2="58" y2="92" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" />
        <text x="45" y="109" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#f8fafc">
          1. Subir plano
        </text>
      </g>

      {/* Flecha animada 1 -> 2 */}
      <path d="M82 75 H108" stroke="#fcb640" strokeWidth="2.2" className="flujo-linea-animada" />
      <polygon points="107,70 115,75 107,80" fill="#fcb640" />

      {/* Lienzo del Editor Visual con 3 lotes animándose + cursor trazando */}
      <rect x="118" y="20" width="136" height="110" rx="12" fill="#f8fafc" stroke="#d4a028" strokeWidth="1.8" />
      <rect x="128" y="30" width="116" height="14" rx="4" fill="#e2e8f0" />
      <text x="186" y="40" textAnchor="middle" fontSize="8" fontWeight="700" fill="#475569">
        2. TRAZAR MANZANA
      </text>

      {/* Lotes A-1, A-2, A-3 iluminándose secuencialmente */}
      <rect x="130" y="54" width="34" height="44" rx="5" fill="#10b981" stroke="#047857" strokeWidth="1.5" className="lote-pulso-1" />
      <rect x="169" y="54" width="34" height="44" rx="5" fill="#10b981" stroke="#047857" strokeWidth="1.5" className="lote-pulso-2" />
      <rect x="208" y="54" width="34" height="44" rx="5" fill="#10b981" stroke="#047857" strokeWidth="1.5" className="lote-pulso-3" />
      <text x="147" y="79" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#064e3b">
        A-1
      </text>
      <text x="186" y="79" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#064e3b">
        A-2
      </text>
      <text x="225" y="79" textAnchor="middle" fontSize="9.5" fontWeight="800" fill="#064e3b">
        A-3
      </text>

      {/* Cursor animado dibujando el recuadro */}
      <g className="cursor-demo-animado">
        <circle cx="136" cy="58" r="4" fill="#fcb640" stroke="#1e293b" strokeWidth="1.2" />
        <path d="M136 58 L146 66 L141 67 L139 72 Z" fill="#1e293b" stroke="#ffffff" strokeWidth="1" />
      </g>
      <text x="186" y="118" textAnchor="middle" fontSize="8" fontWeight="600" fill="#64748b">
        Crear lotes en 1 clic
      </text>

      {/* Flecha animada 2 -> 3 */}
      <path d="M258 75 H282" stroke="#10b981" strokeWidth="2.2" className="flujo-linea-animada" />
      <polygon points="281,70 289,75 281,80" fill="#10b981" />

      {/* Portal público en vivo */}
      <g className="nodo-flujo-3">
        <rect x="292" y="34" width="56" height="82" rx="10" fill="#1f3a30" stroke="#10b981" strokeWidth="1.6" />
        <circle cx="320" cy="64" r="14" fill="#10b981" fillOpacity="0.22" stroke="#34d399" strokeWidth="1.6" />
        <path d="M313 64 L318 69 L328 58" stroke="#34d399" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <text x="320" y="94" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#ecfdf5">
          3. En vivo
        </text>
        <text x="320" y="106" textAnchor="middle" fontSize="7.5" fill="#a7f3d0">
          en Portal
        </text>
      </g>
    </svg>
  )
}

/** Animación: Excel/CSV -> Validador sin riesgo -> Lotes ligados al plano. */
function DiagramaCsv() {
  return (
    <svg viewBox="0 0 360 140" className="h-auto w-full" fill="none">
      <g className="nodo-flujo-1">
        <rect x="16" y="28" width="84" height="84" rx="10" fill="#4f4d52" stroke="#34d399" strokeWidth="1.6" />
        <rect x="28" y="40" width="60" height="14" rx="3" fill="#10b981" />
        <text x="58" y="50" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#052e16">
          EXCEL / CSV
        </text>
        <line x1="28" y1="66" x2="88" y2="66" stroke="#cbd5e1" strokeWidth="2" />
        <line x1="28" y1="78" x2="88" y2="78" stroke="#94a3b8" strokeWidth="2" />
        <line x1="28" y1="90" x2="72" y2="90" stroke="#94a3b8" strokeWidth="2" />
        <text x="58" y="106" textAnchor="middle" fontSize="8" fill="#e2e8f0">
          1. Plantilla
        </text>
      </g>
      <path d="M104 70 H134" stroke="#fcb640" strokeWidth="2.2" className="flujo-linea-animada" />
      <polygon points="133,65 141,70 133,75" fill="#fcb640" />

      <g className="nodo-flujo-2">
        <rect x="144" y="28" width="84" height="84" rx="10" fill="#433c2e" stroke="#fcb640" strokeWidth="1.6" />
        <circle cx="186" cy="60" r="15" fill="#fcb640" fillOpacity="0.2" stroke="#fcb640" strokeWidth="1.8" />
        <path d="M179 60 L184 65 L194 54" stroke="#fcb640" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <text x="186" y="91" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#fef3c7">
          2. Vista previa
        </text>
        <text x="186" y="103" textAnchor="middle" fontSize="7.5" fill="#fde68a">
          0 errores
        </text>
      </g>
      <path d="M232 70 H260" stroke="#10b981" strokeWidth="2.2" className="flujo-linea-animada" />
      <polygon points="259,65 267,70 259,75" fill="#10b981" />

      <g className="nodo-flujo-3">
        <rect x="270" y="28" width="74" height="84" rx="10" fill="#1f3a30" stroke="#10b981" strokeWidth="1.6" />
        <rect x="282" y="42" width="22" height="22" rx="4" fill="#10b981" className="lote-pulso-1" />
        <rect x="310" y="42" width="22" height="22" rx="4" fill="#10b981" className="lote-pulso-2" />
        <rect x="282" y="70" width="50" height="14" rx="4" fill="#34d399" fillOpacity="0.3" />
        <text x="307" y="101" textAnchor="middle" fontSize="8" fontWeight="700" fill="#ecfdf5">
          3. Auto-ligar
        </text>
      </g>
    </svg>
  )
}

/** Animación: Cliente -> Apartar lote -> Enganche -> Contrato PDF. */
function DiagramaVenta() {
  const nodos = [
    { x: 14, titulo: '1. Cliente', sub: 'Expediente', cls: 'nodo-flujo-1', borde: '#94a3b8', bg: '#48464c' },
    { x: 102, titulo: '2. Apartado', sub: 'Lote reservado', cls: 'nodo-flujo-2', borde: '#fcb640', bg: '#4f432b' },
    { x: 190, titulo: '3. Enganche', sub: 'Plan de pagos', cls: 'nodo-flujo-3', borde: '#38bdf8', bg: '#243c4a' },
    { x: 278, titulo: '4. Contrato', sub: 'PDF oficial ✓', cls: 'nodo-flujo-4', borde: '#10b981', bg: '#1e3a30' },
  ]
  return (
    <svg viewBox="0 0 364 136" className="h-auto w-full" fill="none">
      <path d="M84 68 H100 M172 68 H188 M260 68 H276" stroke="#fcb640" strokeWidth="2.2" className="flujo-linea-animada" />
      {nodos.map((n, idx) => (
        <g key={n.titulo} className={n.cls}>
          <rect x={n.x} y="26" width="72" height="84" rx="11" fill={n.bg} stroke={n.borde} strokeWidth="1.6" />
          <circle cx={n.x + 36} cy="54" r="13" fill={n.borde} fillOpacity="0.22" stroke={n.borde} strokeWidth="1.5" />
          <text x={n.x + 36} y="58" textAnchor="middle" fontSize="11" fontWeight="800" fill="#ffffff">
            {idx + 1}
          </text>
          <text x={n.x + 36} y="84" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#ffffff">
            {n.titulo.slice(3)}
          </text>
          <text x={n.x + 36} y="97" textAnchor="middle" fontSize="7.2" fill="#cbd5e1">
            {n.sub}
          </text>
        </g>
      ))}
    </svg>
  )
}

/** Animación: Pago en caja ($) -> Barra de saldo avanzando -> Recibo PDF oficial. */
function DiagramaCaja() {
  return (
    <svg viewBox="0 0 360 140" className="h-auto w-full" fill="none">
      {/* Pago / Transferencia */}
      <rect x="14" y="30" width="84" height="80" rx="10" fill="#4f432b" stroke="#fcb640" strokeWidth="1.6" />
      <text x="56" y="54" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fde68a">
        1. Cobro Caja
      </text>
      <text x="56" y="76" textAnchor="middle" fontSize="16" fontWeight="800" fill="#fcb640">
        $ MXN
      </text>
      <text x="56" y="96" textAnchor="middle" fontSize="7.5" fill="#f8fafc">
        Ref. sin duplicar
      </text>

      {/* Moneda viajando */}
      <path d="M102 70 H188" stroke="#fcb640" strokeWidth="2" className="flujo-linea-animada" />
      <g className="moneda-flujo-demo">
        <circle cx="106" cy="70" r="9" fill="#fcb640" stroke="#78350f" strokeWidth="1.5" />
        <text x="106" y="73.5" textAnchor="middle" fontSize="10" fontWeight="900" fill="#2d2c30">
          $
        </text>
      </g>

      {/* Barra de progreso de saldo + Recibo PDF */}
      <rect x="194" y="24" width="152" height="92" rx="12" fill="#1e3a30" stroke="#10b981" strokeWidth="1.6" />
      <text x="270" y="44" textAnchor="middle" fontSize="9" fontWeight="700" fill="#ecfdf5">
        2. Saldo actualizado + Recibo
      </text>
      <rect x="210" y="54" width="120" height="10" rx="5" fill="#064e3b" />
      <rect x="210" y="54" width="120" height="10" rx="5" fill="#34d399" className="barra-saldo-demo" />
      <rect x="214" y="76" width="112" height="26" rx="6" fill="#10b981" fillOpacity="0.22" stroke="#34d399" strokeWidth="1.2" />
      <text x="270" y="93" textAnchor="middle" fontSize="9" fontWeight="700" fill="#a7f3d0">
        Recibo PDF oficial ✓
      </text>
    </svg>
  )
}

/** Animación: Cambio de foto en 1 clic + Botón de dato automático sin escribir variables. */
function DiagramaPersonalizacion() {
  return (
    <svg viewBox="0 0 360 144" className="h-auto w-full" fill="none">
      {/* Lado izquierdo: Cambio de foto 1 clic */}
      <rect x="12" y="18" width="156" height="108" rx="12" fill="#464449" stroke="#fcb640" strokeWidth="1.5" />
      <text x="90" y="36" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#fde68a">
        FOTOS EN 1 CLIC
      </text>
      <rect x="26" y="46" width="128" height="50" rx="8" fill="#2d2c30" stroke="#94a3b8" strokeWidth="1.2" />
      <path d="M36 88 L64 62 L86 80 L108 66 L142 88 Z" fill="#fcb640" className="foto-brillo-demo" />
      <circle cx="122" cy="58" r="6" fill="#fde68a" className="foto-brillo-demo" />
      <rect x="34" y="102" width="112" height="16" rx="5" fill="#fcb640" />
      <text x="90" y="113" textAnchor="middle" fontSize="8" fontWeight="800" fill="#2d2c30">
        Cambiar foto aquí ✓
      </text>

      {/* Lado derecho: Botón de dato automático -> Mensaje listo */}
      <rect x="184" y="18" width="164" height="108" rx="12" fill="#464449" stroke="#34d399" strokeWidth="1.5" />
      <text x="266" y="36" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#a7f3d0">
        CORREOS SIN VARIABLES
      </text>
      <g className="chip-vuelo-demo">
        <rect x="208" y="44" width="116" height="20" rx="10" fill="#fcb640" />
        <text x="266" y="57" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#2d2c30">
          + Nombre del cliente
        </text>
      </g>
      <rect x="198" y="84" width="136" height="32" rx="8" fill="#f8fafc" />
      <text x="266" y="98" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#1e293b">
        Hola María López,
      </text>
      <text x="266" y="109" textAnchor="middle" fontSize="7.5" fill="#047857">
        Recibimos tu pago ✓
      </text>
    </svg>
  )
}

/** Animación: Expediente cifrado -> Invitación -> Portal del cliente. */
function DiagramaClientes() {
  return (
    <svg viewBox="0 0 360 138" className="h-auto w-full" fill="none">
      <g className="nodo-flujo-1">
        <rect x="16" y="28" width="88" height="82" rx="10" fill="#48464c" stroke="#fcb640" strokeWidth="1.6" />
        <rect x="48" y="48" width="24" height="20" rx="4" fill="#fcb640" />
        <path d="M53 48 V43 C53 39 67 39 67 43 V48" stroke="#fde68a" strokeWidth="2.2" />
        <text x="60" y="86" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#ffffff">
          Expediente
        </text>
        <text x="60" y="98" textAnchor="middle" fontSize="7.2" fill="#fde68a">
          Datos cifrados
        </text>
      </g>
      <path d="M108 69 H142" stroke="#fcb640" strokeWidth="2.2" className="flujo-linea-animada" />
      <polygon points="141,64 149,69 141,74" fill="#fcb640" />

      <g className="nodo-flujo-2">
        <rect x="152" y="34" width="76" height="70" rx="10" fill="#3a3846" stroke="#38bdf8" strokeWidth="1.6" />
        <rect x="168" y="48" width="44" height="28" rx="4" stroke="#7dd3fc" strokeWidth="1.6" />
        <path d="M169 50 L190 64 L211 50" stroke="#7dd3fc" strokeWidth="1.6" />
        <text x="190" y="92" textAnchor="middle" fontSize="8" fontWeight="700" fill="#e0f2fe">
          Invitación
        </text>
      </g>
      <path d="M232 69 H262" stroke="#10b981" strokeWidth="2.2" className="flujo-linea-animada" />
      <polygon points="261,64 269,69 261,74" fill="#10b981" />

      <g className="nodo-flujo-3">
        <rect x="272" y="24" width="72" height="90" rx="12" fill="#1e3a30" stroke="#10b981" strokeWidth="1.6" />
        <rect x="282" y="36" width="52" height="44" rx="5" fill="#064e3b" />
        <line x1="288" y1="48" x2="328" y2="48" stroke="#34d399" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="288" y1="58" x2="318" y2="58" stroke="#a7f3d0" strokeWidth="2" strokeLinecap="round" />
        <line x1="288" y1="68" x2="324" y2="68" stroke="#a7f3d0" strokeWidth="2" strokeLinecap="round" />
        <text x="308" y="96" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#ecfdf5">
          Portal cliente
        </text>
        <text x="308" y="107" textAnchor="middle" fontSize="7" fill="#a7f3d0">
          Recibos y saldo
        </text>
      </g>
    </svg>
  )
}

/** Animación: Escudo 2FA + Roles por persona + Respaldo diario cifrado. */
function DiagramaEquipo() {
  return (
    <svg viewBox="0 0 360 138" className="h-auto w-full" fill="none">
      <g className="escudo-pulso-demo">
        <path
          d="M64 24 L100 38 V68 C100 92 84 108 64 116 C44 108 28 92 28 68 V38 L64 24 Z"
          fill="#4f432b"
          stroke="#fcb640"
          strokeWidth="2"
        />
        <text x="64" y="68" textAnchor="middle" fontSize="13" fontWeight="900" fill="#fcb640">
          2FA
        </text>
        <text x="64" y="84" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#fef3c7">
          Protegido
        </text>
      </g>

      <path d="M108 69 H142" stroke="#fcb640" strokeWidth="2.2" className="flujo-linea-animada" />

      <g className="nodo-flujo-2">
        <rect x="146" y="24" width="96" height="90" rx="10" fill="#464449" stroke="#cbd5e1" strokeWidth="1.4" />
        <rect x="158" y="36" width="72" height="18" rx="9" fill="#fcb640" fillOpacity="0.22" stroke="#fcb640" strokeWidth="1" />
        <text x="194" y="48" textAnchor="middle" fontSize="8" fontWeight="700" fill="#fde68a">
          Vendedor
        </text>
        <rect x="158" y="60" width="72" height="18" rx="9" fill="#38bdf8" fillOpacity="0.2" stroke="#38bdf8" strokeWidth="1" />
        <text x="194" y="72" textAnchor="middle" fontSize="8" fontWeight="700" fill="#bae6fd">
          Caja / Cobranza
        </text>
        <rect x="158" y="84" width="72" height="18" rx="9" fill="#10b981" fillOpacity="0.2" stroke="#34d399" strokeWidth="1" />
        <text x="194" y="96" textAnchor="middle" fontSize="8" fontWeight="700" fill="#a7f3d0">
          Administrador
        </text>
      </g>

      <path d="M246 69 H270" stroke="#10b981" strokeWidth="2.2" className="flujo-linea-animada" />

      <g className="nodo-flujo-3">
        <rect x="274" y="30" width="72" height="78" rx="10" fill="#1e3a30" stroke="#10b981" strokeWidth="1.6" />
        <circle cx="310" cy="58" r="13" fill="#10b981" fillOpacity="0.24" stroke="#34d399" strokeWidth="1.5" />
        <path d="M304 58 L308 62 L317 53" stroke="#34d399" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="310" y="86" textAnchor="middle" fontSize="8" fontWeight="700" fill="#ecfdf5">
          Respaldo
        </text>
        <text x="310" y="97" textAnchor="middle" fontSize="7" fill="#a7f3d0">
          diario 03:00
        </text>
      </g>
    </svg>
  )
}
