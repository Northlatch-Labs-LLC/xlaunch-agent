/**
 * Class-name composition for the shadcn ports: conditional classes through
 * clsx, then tailwind-merge so a later utility always wins over an earlier
 * conflicting one.
 * @module @xlaunch/client-ui-shadcn/lib/utils
 */

import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Merge conditional class names and resolve tailwind conflicts.
 * @param inputs - class values, conditionals, and arrays thereof.
 * @returns the merged class string.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
