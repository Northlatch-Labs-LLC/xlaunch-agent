/**
 * Client face: the shadcn component ports, themed entirely by the Xlaunch
 * token mapping in styles.css — Button, Badge, Switch, Tabs, and Dialog.
 * Consumers import components from `@xlaunch/client-ui-shadcn/client` and the
 * compiled theme rides the web bundle through the `styles.css` export; the
 * components never reference a color the platform does not own.
 * @module @xlaunch/client-ui-shadcn/client
 */
export { Button, buttonVariants, type ButtonProps } from './button.tsx'
export { Badge, badgeVariants, type BadgeProps } from './badge.tsx'
export { Switch } from './switch.tsx'
export { Tabs, TabsList, TabsTrigger, TabsContent } from './tabs.tsx'
export {
  Dialog, DialogTrigger, DialogPortal, DialogClose, DialogOverlay,
  DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
} from './dialog.tsx'
export { cn } from './lib/utils.ts'

export const clientFaceVersion = 2
