/**
 * Arena tool plugin, node half. The empty apply exists so the plugin appears
 * in the host cordis.yml / Loader; the browser half ships through
 * `exports["./client"]`.
 *
 * @module @xlaunch/client-ui-workbench-arena
 */

/** Host plugin body — this package contributes browser presentation only. */
export function apply(): void {}
