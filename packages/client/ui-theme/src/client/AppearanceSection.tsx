/** The Appearance section: one column rendering look-and-feel preference rows. */
import type { PropsRenderSlots, PropsRuntime } from '@xlaunch/client-ui-slots'
import css from './AppearanceSection.module.css'

/** Full component props: section owner share plus item render share. */
export type AppearanceSectionComponentProps =
  PropsRuntime<'settings.section'> & PropsRenderSlots<'settings.appearance.item'>

/**
 * Render the Appearance section content column.
 * @param props - composed slot props (ui-settings contract/slots.ts).
 * @returns the section element tree.
 */
export function AppearanceSection({ renderSlot }: AppearanceSectionComponentProps) {
  return (
    <div className={css.section}>
      {renderSlot('settings.appearance.item', {})}
    </div>
  )
}
