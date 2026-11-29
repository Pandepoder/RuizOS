import type { CambioAudit } from '@ruiz/operaciones'

function formatearValor(valor: unknown): string {
  if (valor === null || valor === undefined) return '—'
  if (typeof valor === 'string') return valor.length > 140 ? `${valor.slice(0, 140)}…` : valor
  if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor)
  const txt = JSON.stringify(valor)
  return txt.length > 160 ? `${txt.slice(0, 160)}…` : txt
}

/** Tabla compacta de diferencias campo por campo (antes → después) para bitácora y auditoría de catálogo. */
export function DiffAuditoria({ cambios }: { cambios: CambioAudit[] }) {
  if (cambios.length === 0) return <span className="text-tenue">Sin diferencias registradas</span>
  return (
    <div className="grid gap-1.5 text-xs">
      {cambios.slice(0, 20).map((c) => (
        <div key={c.campo} className="grid gap-0.5 rounded-xs border border-borde bg-fondo/80 px-2.5 py-1.5 sm:grid-cols-[11rem_1fr_1fr] sm:gap-2">
          <span className="font-mono font-semibold text-texto break-all">{c.campo}</span>
          <span className="text-peligro break-all line-through decoration-peligro/50">{formatearValor(c.antes)}</span>
          <span className="font-medium text-exito break-all">{formatearValor(c.despues)}</span>
        </div>
      ))}
      {cambios.length > 20 ? (
        <p className="text-[11px] text-tenue">…y {cambios.length - 20} campo(s) adicional(es).</p>
      ) : null}
    </div>
  )
}
