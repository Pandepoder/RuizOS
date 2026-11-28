'use client'

/**
 * @module @ruiz/ui/iconos
 * Catálogo de iconografía SVG institucional inline (sin dependencias de fuentes de iconos externas).
 */

import type { ComponentProps } from 'react'
import { cn } from './cn'

type PropsIcono = ComponentProps<'svg'>

function IconoBase({ className, children, ...props }: PropsIcono) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn('size-5 shrink-0', className)} {...props}>
      {children}
    </svg>
  )
}

export function IconoInicio(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M4 10.5L12 4L20 10.5V19A1 1 0 0 1 19 20H5A1 1 0 0 1 4 19V10.5Z" fill="currentColor" fillOpacity="0.14" />
      <path d="M3 10.5L12 3.5L21 10.5M5 9.2V19A1 1 0 0 0 6 20H18A1 1 0 0 0 19 19V9.2" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.5 20V14A1 1 0 0 1 10.5 13H13.5A1 1 0 0 1 14.5 14V20" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
    </IconoBase>
  )
}

export function IconoDesarrollos(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <rect x="4" y="4" width="8" height="16" rx="1.2" fill="currentColor" fillOpacity="0.14" />
      <path d="M4 20V5A1 1 0 0 1 5 4H11A1 1 0 0 1 12 5V20M12 10H19A1 1 0 0 1 20 11V20M2.5 20H21.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 8H9M7 11.5H9M7 15H9M15.5 13.5H17M15.5 16.5H17" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoClientes(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="9.5" cy="8" r="3.2" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.65" />
      <path d="M3.5 19.5C3.5 16.2 6.2 14 9.5 14C12.8 14 15.5 16.2 15.5 19.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      <path d="M16 6.2C17.5 6.7 18.5 8 18.5 9.5C18.5 11 17.5 12.2 16 12.7M17.5 14.6C19.5 15.3 20.8 17.2 20.8 19.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoVentas(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M4 18.5V13.5L9 9L13.5 12.5L20 6V18.5H4Z" fill="currentColor" fillOpacity="0.13" />
      <path d="M4 15.5L9 10.5L13.2 14L20 6.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.5 6.8H20V11.3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </IconoBase>
  )
}

export function IconoPagos(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <rect x="3" y="5.5" width="18" height="13" rx="2.2" fill="currentColor" fillOpacity="0.13" stroke="currentColor" strokeWidth="1.65" />
      <path d="M3 10H21M7 14.5H11.5M15.5 14.5H17" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoConvenios(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <rect x="5" y="3.5" width="14" height="17" rx="2.2" fill="currentColor" fillOpacity="0.13" stroke="currentColor" strokeWidth="1.65" />
      <path d="M8.5 8.5H15.5M8.5 12H15.5M8.5 15.5H12.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoBancos(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M3.5 9L12 4L20.5 9H3.5Z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M6.5 11.5V17M10.2 11.5V17M13.8 11.5V17M17.5 11.5V17M4 19.5H20" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoCargos(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.13" stroke="currentColor" strokeWidth="1.65" />
      <path d="M12 8.2V15.8M8.2 12H15.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoEscudo(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M12 3L19 5.8V11.3C19 15.8 16 19.3 12 20.8C8 19.3 5 15.8 5 11.3V5.8L12 3Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M9 12L11 14L15.2 9.6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </IconoBase>
  )
}

export function IconoBitacora(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.13" stroke="currentColor" strokeWidth="1.65" />
      <path d="M12 7.5V12.2L15.2 14.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </IconoBase>
  )
}

export function IconoUsuarios(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="12" cy="8.2" r="3.4" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.65" />
      <path d="M5.5 19.8C5.5 16.4 8.4 14 12 14C15.6 14 18.5 16.4 18.5 19.8" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoUbicacion(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M12 20.5C12 20.5 18.2 15.2 18.2 10.2C18.2 6.7 15.4 4 12 4C8.6 4 5.8 6.7 5.8 10.2C5.8 15.2 12 20.5 12 20.5Z" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <circle cx="12" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.65" />
    </IconoBase>
  )
}

export function IconoSoporte(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M4.5 6.5A2.5 2.5 0 0 1 7 4H17A2.5 2.5 0 0 1 19.5 6.5V13.5A2.5 2.5 0 0 1 17 16H10L5.5 20V16H7A2.5 2.5 0 0 1 4.5 13.5V6.5Z" fill="currentColor" fillOpacity="0.13" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M9 10H15M9 13H12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoMapa(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M3.5 6.2L9 4L15 6.4L20.5 4.2V17.8L15 20L9 17.6L3.5 19.8V6.2Z" fill="currentColor" fillOpacity="0.13" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M9 4V17.6M15 6.4V20" stroke="currentColor" strokeWidth="1.6" />
    </IconoBase>
  )
}

export function IconoCalculadora(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <rect x="5" y="3.5" width="14" height="17" rx="2.2" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.65" />
      <rect x="8" y="6.8" width="8" height="3.2" rx="0.8" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8.5 13.5H9.5M12 13.5H13M15.5 13.5H16M8.5 16.8H9.5M12 16.8H13M15.5 16.8H16" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoContrato(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M6.5 3.5H14.5L18.5 7.5V19.5A1 1 0 0 1 17.5 20.5H6.5A1 1 0 0 1 5.5 19.5V4.5A1 1 0 0 1 6.5 3.5Z" fill="currentColor" fillOpacity="0.13" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M14 3.5V8H18.5M8.5 12H15.5M8.5 15.5H13" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
    </IconoBase>
  )
}

export function IconoLupa(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="11" cy="11" r="6.2" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.7" />
      <path d="M15.8 15.8L20 20" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoBrillo(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M12 3L14.2 9.4L20.5 11.5L14.2 13.6L12 20L9.8 13.6L3.5 11.5L9.8 9.4L12 3Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </IconoBase>
  )
}

export function IconoReloj(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.13" stroke="currentColor" strokeWidth="1.65" />
      <path d="M12 7.5V12.5L15.5 14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </IconoBase>
  )
}

export function IconoMenu(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M4 6.5H20M4 12H20M4 17.5H20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoCerrar(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </IconoBase>
  )
}

export function IconoFlecha(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <path d="M5 12H19M13.5 6.5L19 12L13.5 17.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </IconoBase>
  )
}

export function IconoLotes(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <rect x="3.5" y="4" width="7.5" height="7" rx="1.2" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.65" />
      <rect x="13" y="4" width="7.5" height="10" rx="1.2" stroke="currentColor" strokeWidth="1.65" />
      <rect x="3.5" y="13" width="7.5" height="7" rx="1.2" stroke="currentColor" strokeWidth="1.65" />
      <rect x="13" y="16" width="7.5" height="4" rx="1.1" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.65" />
    </IconoBase>
  )
}

export function IconoVendedores(props: PropsIcono) {
  return (
    <IconoBase {...props}>
      <rect x="3.5" y="7.5" width="17" height="12.5" rx="2" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.65" />
      <path d="M8.5 7.5V5.5A1.5 1.5 0 0 1 10 4H14A1.5 1.5 0 0 1 15.5 5.5V7.5M3.5 12.5H20.5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </IconoBase>
  )
}
