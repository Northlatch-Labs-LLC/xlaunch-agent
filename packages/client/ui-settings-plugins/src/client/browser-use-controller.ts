/** The Browser Use section's staged form over the `browser` settings namespace. */

import type { SnapshotStore } from '@xlaunch/client-store'
import type { SettingsScope } from '@xlaunch/client-ui-settings/client'
import {
  booleanField, CardForm, listField, numberField,
  type CardActions, type CardFieldState, type CardShell,
} from './card-form.ts'

/**
 * Namespace of the browser capability. Spelled here rather than imported: a
 * client package must not depend on a Host package, and the runtime that owns
 * it spells the same value.
 */
export const BROWSER_NS = 'browser'

/** The browser section as the Host serves it. */
export interface BrowserSettings {
  /** Run without a visible window. */
  headless?: boolean
  /** Viewport width in CSS pixels. */
  width?: number
  /** Viewport height in CSS pixels. */
  height?: number
  /** Deadline for a navigation to commit a document, in milliseconds. */
  navigationTimeoutMs?: number
  /** Deadline for any single interaction, in milliseconds. */
  actionTimeoutMs?: number
  /** URL schemes the browser will open. */
  allowedSchemes?: string[]
}

/** What the Browser Use section renders. */
export interface BrowserUseState extends CardShell {
  /** Hidden or visible window, staged as `true` (hidden) or `false`. */
  headless: CardFieldState
  /** Viewport width. */
  width: CardFieldState
  /** Viewport height. */
  height: CardFieldState
  /** Navigation deadline. */
  navigationTimeoutMs: CardFieldState
  /** Interaction deadline. */
  actionTimeoutMs: CardFieldState
  /** Allowed URL schemes, comma-separated. */
  allowedSchemes: CardFieldState
}

/** The registration-side face the Browser Use section injects. */
export interface BrowserUseFace extends CardActions {
  hooks: {
    /** Section snapshot bound by the renderer as useBrowserUse. */
    browserUse: SnapshotStore<BrowserUseState>
  }
}

/** Bridges the `browser` scope onto the Browser Use section's staged form. */
export class BrowserUseController {
  private readonly form: CardForm<BrowserSettings>
  private readonly store: SnapshotStore<BrowserUseState>

  /** @param scope - the bound settings scope for the `browser` namespace. */
  constructor(scope: SettingsScope<BrowserSettings>) {
    this.form = new CardForm(scope, [
      booleanField('headless'),
      numberField('width'),
      numberField('height'),
      numberField('navigationTimeoutMs'),
      numberField('actionTimeoutMs'),
      listField('allowedSchemes'),
    ])
    this.store = this.form.bind(() => this.projection())
  }

  private projection(): BrowserUseState {
    return {
      ...this.form.shell(),
      headless: this.form.field('headless'),
      width: this.form.field('width'),
      height: this.form.field('height'),
      navigationTimeoutMs: this.form.field('navigationTimeoutMs'),
      actionTimeoutMs: this.form.field('actionTimeoutMs'),
      allowedSchemes: this.form.field('allowedSchemes'),
    }
  }

  /**
   * Build the face the section's slot registration injects.
   * @returns the section's snapshot and its form actions.
   */
  inject(): BrowserUseFace {
    return { hooks: { browserUse: this.store }, ...this.form.actions() }
  }
}
