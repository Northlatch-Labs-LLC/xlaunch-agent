import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Merge class names in override order, deduplicating conflicting Tailwind
 * utilities so a caller's `className` can override a component's own.
 * @param inputs - class values, later arguments overriding earlier ones.
 * @returns the merged class string.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
