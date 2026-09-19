/** Browser Use settings section: how the Host-driven browser launches, waits, and what it may open. */

import type { InjectFace, PropsLocale, PropsRuntime } from '@xlaunch/client-ui-slots'
import { ChoiceField, ValueField } from './fields.tsx'
import { PluginCard } from './PluginCard.tsx'
import type { BrowserUseFace } from './browser-use-controller.ts'
import type {} from './PluginsSettingsSection.tsx'
import css from './PluginsSettingsSection.module.css'

/** Props the renderer binds for the section. */
export type BrowserUseSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'settings.plugins'>
  & InjectFace<BrowserUseFace>

/**
 * Render the Browser Use section.
 * @param props - locale copy, the form snapshot, and its actions.
 * @returns the section; a deployment without the browser says so instead of showing dead controls.
 */
export function BrowserUseSection(props: BrowserUseSectionProps) {
  const { t } = props
  const state = props.useBrowserUse(snapshot => snapshot)
  const disabled = !state.writable
  const shared = {
    overriddenLabel: t('overridden'),
    resetLabel: t('reset'),
    disabled,
  }
  return (
    <div className={css.section}>
      <h2 className={css.heading}>{t('browserNav')}</h2>
      <p className={css.intro}>{t('browserIntro')}</p>
      {!state.available ? <p className={css.empty}>{t('browserAbsent')}</p> : (
        <ul className={css.cards}>
          <PluginCard
            t={t}
            titleKey="browserTitle"
            descriptionKey="browserDescription"
            state={state}
            onSave={props.save}
            onDiscard={props.discard}
            defaultOpen
          >
            <ChoiceField
              id="browser-use-window"
              label={t('browserWindow')}
              hint={t('browserWindowHint')}
              invalidLabel={t('invalidChoice')}
              options={[
                { value: 'true', label: t('browserWindowHidden') },
                { value: 'false', label: t('browserWindowVisible') },
              ]}
              {...shared}
              {...state.headless}
              onEdit={(text) => { props.edit('headless', text) }}
              onReset={() => { props.resetField('headless') }}
            />
            <ValueField
              id="browser-use-width"
              label={t('browserWidth')}
              hint={t('browserWidthHint')}
              invalidLabel={t('invalidNumber')}
              numeric
              {...shared}
              {...state.width}
              onEdit={(text) => { props.edit('width', text) }}
              onReset={() => { props.resetField('width') }}
            />
            <ValueField
              id="browser-use-height"
              label={t('browserHeight')}
              hint={t('browserHeightHint')}
              invalidLabel={t('invalidNumber')}
              numeric
              {...shared}
              {...state.height}
              onEdit={(text) => { props.edit('height', text) }}
              onReset={() => { props.resetField('height') }}
            />
            <ValueField
              id="browser-use-navigation-timeout"
              label={t('browserNavigationTimeoutMs')}
              hint={t('browserNavigationTimeoutMsHint')}
              invalidLabel={t('invalidNumber')}
              numeric
              {...shared}
              {...state.navigationTimeoutMs}
              onEdit={(text) => { props.edit('navigationTimeoutMs', text) }}
              onReset={() => { props.resetField('navigationTimeoutMs') }}
            />
            <ValueField
              id="browser-use-action-timeout"
              label={t('browserActionTimeoutMs')}
              hint={t('browserActionTimeoutMsHint')}
              invalidLabel={t('invalidNumber')}
              numeric
              {...shared}
              {...state.actionTimeoutMs}
              onEdit={(text) => { props.edit('actionTimeoutMs', text) }}
              onReset={() => { props.resetField('actionTimeoutMs') }}
            />
            <ValueField
              id="browser-use-schemes"
              label={t('browserAllowedSchemes')}
              hint={t('browserAllowedSchemesHint')}
              invalidLabel={t('invalidList')}
              {...shared}
              {...state.allowedSchemes}
              onEdit={(text) => { props.edit('allowedSchemes', text) }}
              onReset={() => { props.resetField('allowedSchemes') }}
            />
          </PluginCard>
        </ul>
      )}
    </div>
  )
}
