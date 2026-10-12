/** Browser entry for the Web client. */
import { AppWebEntry } from '@xlaunch/client-web'
// The shadcn surface's theme: token-mapped Tailwind, compiled into the client
// bundle. The vite config aliases this specifier to the package's source file
// so the Tailwind plugin processes it as a repository file.
import '@xlaunch/client-ui-shadcn/styles.css'

const el = document.getElementById('root')
if (el === null) throw new Error('web app: missing #root')
void new AppWebEntry(el).run()
