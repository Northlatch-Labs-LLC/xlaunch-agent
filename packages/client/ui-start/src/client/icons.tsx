/**
 * The icons of the sidebar rows and the Hero starting points, drawn inline.
 *
 * Inline SVG rather than an icon font: a font is one more asset that can fail
 * to load, and a row whose icon did not load shows nothing at all. These are
 * part of the bundle, inherit the text colour through `currentColor`, and
 * scale with the `size` they are given.
 *
 * @module @xlaunch/client-ui-start/icons
 */

import type { ReactNode } from 'react'

/** Every icon this package draws. */
export type IconName =
  | 'tasks' | 'automations' | 'plugins' | 'archive' | 'credits'
  | 'ship' | 'review' | 'write' | 'research' | 'skills' | 'schedule' | 'jobs'
  | 'deliverables' | 'swarm' | 'cost' | 'secrets' | 'deploy'

/** Stroke geometry on a 24-unit grid, one entry per icon. */
const SHAPES: Readonly<Record<IconName, ReactNode>> = {
  // A checklist: two ticked lines.
  tasks: (
    <>
      <path d="M4 7l2 2 3-4" />
      <path d="M4 16l2 2 3-4" />
      <path d="M13 7h7M13 16h7" />
    </>
  ),
  // A clock with a lightning stroke: work that starts on its own.
  automations: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12.8 7.5L9.5 12.5h5l-3.3 4" />
    </>
  ),
  // A puzzle piece.
  plugins: (
    <path d="M9 4.5a2 2 0 0 1 4 0V6h4a1 1 0 0 1 1 1v3.5h-1.5a2 2 0 0 0 0 4H18V19a1 1 0 0 1-1 1h-4v-1.5a2 2 0 0 0-4 0V20H6a1 1 0 0 1-1-1v-4.5h1.5a2 2 0 0 0 0-4H5V7a1 1 0 0 1 1-1h3z" />
  ),
  // A storage box with a handle slot.
  archive: (
    <>
      <rect x="3.5" y="4.5" width="17" height="4.5" rx="1" />
      <path d="M5 9v9.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" />
    </>
  ),
  // A wallet.
  credits: (
    <>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
      <rect x="4" y="8" width="16" height="11" rx="2" />
      <path d="M16 13.5h1.5" />
    </>
  ),
  // Code brackets with a slash.
  ship: <path d="M8 7l-4.5 5L8 17M16 7l4.5 5L16 17M13.5 5l-3 14" />,
  // A branch joining a line: a change under review.
  review: (
    <>
      <circle cx="6.5" cy="6" r="2" />
      <circle cx="6.5" cy="18" r="2" />
      <circle cx="17.5" cy="18" r="2" />
      <path d="M6.5 8v8M17.5 16v-5a3 3 0 0 0-3-3H11M13 5.5L10.5 8 13 10.5" />
    </>
  ),
  // A pen.
  write: <path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 3 3L8 18.5 4 20zM14.5 6l3.5 3.5" />,
  // A magnifier.
  research: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  // Three shapes: a kit of parts.
  skills: (
    <>
      <circle cx="7.5" cy="16.5" r="3.5" />
      <rect x="13.5" y="13" width="7" height="7" rx="1" />
      <path d="M12 3.5l4 7H8z" />
    </>
  ),
  // A calendar page with a marked day.
  schedule: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M12 14.5h3.5" />
    </>
  ),
  // A spinner: something running in the background.
  jobs: <path d="M12 3.5v3.5M12 17v3.5M3.5 12H7M17 12h3.5M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />,
  // A tray receiving a file.
  deliverables: (
    <>
      <path d="M12 3.5v9M8.5 9.5L12 13l3.5-3.5" />
      <path d="M4 14v4.5a1.5 1.5 0 0 0 1.5 1.5h13a1.5 1.5 0 0 0 1.5-1.5V14h-4.5l-1.5 2.5h-4L8.5 14z" />
    </>
  ),
  // Three people: work split across agents.
  swarm: (
    <>
      <circle cx="12" cy="7.5" r="3" />
      <path d="M6 20v-1.5a4.5 4.5 0 0 1 4.5-4.5h3a4.5 4.5 0 0 1 4.5 4.5V20" />
      <path d="M4.5 12.5a2.5 2.5 0 1 1 1-4.6M19.5 12.5a2.5 2.5 0 1 0-1-4.6" />
    </>
  ),
  // A rising line on axes.
  cost: <path d="M4 4v16h16M7.5 15l3.5-4 3 2.5L19 8M15.5 8H19v3.5" />,
  // A key.
  secrets: (
    <>
      <circle cx="8" cy="15.5" r="4" />
      <path d="M11 12.5l8.5-8.5M16 7.5l2.5 2.5M13.5 10l2 2" />
    </>
  ),
  // A rocket.
  deploy: (
    <>
      <path d="M13.5 4c3.5.5 6 3 6.5 6.5-1 3-4 6-8 7.5L6 12c1.5-4 4.5-7 7.5-8z" />
      <circle cx="14.5" cy="9.5" r="1.6" />
      <path d="M7.5 15.5c-2 .5-3 2-3.5 4.5 2.5-.5 4-1.5 4.5-3.5" />
    </>
  ),
}

/**
 * Draw one icon.
 * @param props - the icon and its edge length in CSS pixels.
 * @returns the SVG element, hidden from assistive technology: the row's label names it.
 */
export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[name]}
    </svg>
  )
}
