/**
 * @module @ruiz/ui/cn
 * Utilidad `cn` para combinar y resolver colisiones de clases Tailwind CSS (`clsx` + `tailwind-merge`).
 */

import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...clases: ClassValue[]): string {
  return twMerge(clsx(clases))
}
