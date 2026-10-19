// The composer remains in ConversationRoot so switching out of the blank-draft
// phase does not remount its textarea.

import { XLAUNCH_MARK_DATA_URI } from './mark.ts'
import type { ReactNode, RefObject } from 'react'
import {
  IconChevronDownOutline14, IconFolderClose16, IconFolderOpen16,
} from '@xlaunch/client-ui-primitives'
import { workspaceTitleOf } from '@xlaunch/util-workspace-path'
import type { ConversationSlotProps } from '../contract/slots.ts'
import css from './HeroShell.module.css'

/** The owner's locale seat type, passed to hero chrome as a plain prop. */
type HeroTranslate = ConversationSlotProps['t']

/**
 * Basename label for the workspace chip (the shared derivation);
 * separator-only paths echo the raw cwd.
 * @param cwd - workspace directory path (non-empty).
 * @returns chip label.
 */
export function workspaceLabel(cwd: string): string {
  const base = workspaceTitleOf(cwd)
  return base !== '' ? base : cwd
}

/**
 * The workspace chip (folder + label + chevron), always interactive: before
 * the first message the workspace stays switchable — picking another one
 * moves the New Session flow to that workspace's blank session. Without a
 * label the chip renders its placeholder state: closed folder + the
 * "Choose workspace" call to action.
 * @param props.label - chip label (see {@link workspaceLabel}); omitted → placeholder.
 * @param props.menuOpen - menu expansion echo.
 * @param props.onClick - menu toggle.
 * @returns the chip button element.
 */
export function WorkspaceChip({ buttonRef, label, menuOpen = false, onClick, t }: {
  buttonRef?: RefObject<HTMLButtonElement>
  label?: string | undefined
  menuOpen?: boolean
  onClick?: () => void
  t: HeroTranslate
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={css.workspace}
      aria-label={t('hero.chooseWorkspace')}
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      onClick={onClick}
    >
      {label === undefined
        ? <IconFolderClose16 className={css.folder} size={16} />
        : <IconFolderOpen16 className={css.folder} size={16} />}
      <span className={css.workspaceLabel}>{label ?? t('hero.chooseWorkspace')}</span>
      <IconChevronDownOutline14 className={css.chevron} size={12} />
    </button>
  )
}

/** Hero chrome props. The workspace row rides the InputBar accessory hole, not here. */
export interface HeroShellProps {
  /** The owner's locale seat, passed down as a plain prop. */
  t: HeroTranslate
  /** Authorized renderer for the hero brand-mark slot. */
  renderSlot: ConversationSlotProps['renderSlot']
  /**
   * Open a Session in the current Workspace with the given text waiting in the
   * composer. Absent until a Workspace is selected.
   */
  start?: ((text: string) => void) | undefined
  /** Overlay content after the stack (modals). */
  children?: ReactNode
}

/* Hover swim morph targets: the resting FISH_LOGO_PATH with weighted
   regional deformation baked in (generated programmatically — parse the
   path's absolute M/C/L/Z commands, displace points with smoothstep falloff
   weights, emit the same command structure so SMIL can interpolate `d`
   between them). Tail: rotation about (15.6, 5.2) with weight growing toward
   the tail tip (x>15, y<8.5) — UP -7°, DOWN +6°. Mouth/fin swoosh: a bend,
   not a rotation — vertical lift with weight-squared falloff from the body
   anchor (14.1, 15.0), so the near end stays seated and the mouth corner
   sweeps most, a smile lift (UP -0.7 units at the tip, DOWN +0.5). The eye
   subpaths carry zero weight and stay fixed. */

/**
 * The hero fish (34px wide), static at rest. Hovering swims the whale in
 * place: a gentle head-up sway (CSS, on the hitbox hover) while the body
 * itself morphs — SMIL interpolates `d` through the tail-up and tail-down
 * targets on the same 1.6s period, so the tail wags and the fin flutters in
 * real curve deformation. Decorative — hidden from the accessibility tree;
 * reduced motion keeps the static filled logo on hover (sampled at
 * mouseenter; a mid-hover preference change takes effect on the next enter).
 * @param props.hovering - driven by the hitbox parent's pointer state.
 * @returns the fish svg element.
 */

/**
 * Render the hero chrome (headline only; no composer, no workspace row).
 * @param props - see {@link HeroShellProps}.
 * @returns the centered hero element tree.
 */
export function HeroShell({ t, renderSlot, start, children }: HeroShellProps) {
  return (
    <div className={css.root}>
      {/* Type-behind-subject: the product word as a cropped paper-scale
          backdrop the headline and mark sit in front of. Decorative brand
          identity, not content — excluded from the accessibility tree. */}
      <div className={css.backdropWord} aria-hidden="true">{t('hero.brand')}</div>
      <div className={css.stack}>
        <div className={css.kicker} aria-hidden="true">
          <span className={css.kickerRule} />
          <span className={css.kickerLabel}>{t('hero.kicker')}</span>
          <span className={css.kickerRule} />
        </div>
        <div className={css.headline}>
          {/* figma 34:10412: fish 34×25 leading the headline, gap 10. */}
          <span className={css.fishHitbox}>
            {renderSlot('conversation.hero.brand.mark', { size: 34, className: css.fish }, {
              fallback: (
                <img
                  src={XLAUNCH_MARK_DATA_URI}
                  width={34}
                  height={34}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className={css.fish}
                  style={{ objectFit: 'contain' }}
                />
              ),
            })}
          </span>
          {/* The brand's own name where a composition carries one, otherwise
              the product name in the headline's type. The seat keeps the grid
              placement either way. */}
          {/* The seat is the hero's handle: what fills it may be the brand's
              own drawing, which carries no text to look for. */}
          <span className={css.headlineText} data-testid="hero-headline">
            {renderSlot('conversation.hero.brand.name', {}, { fallback: t('hero.headline') })}
          </span>
          <span className={css.previewBadge}>{t('hero.preview')}</span>
        </div>
        <div className={css.body}>
          {/* The composer remains mounted outside this component. A plugin may
              offer starting points here; an empty seat renders nothing, so the
              hero is unchanged when none is mounted. */}
          {renderSlot('conversation.hero.start', { start }, { fallback: null })}
        </div>
      </div>
      {children}
    </div>
  )
}
