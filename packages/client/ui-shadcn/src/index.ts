/**
 * shadcn/ui component ports themed by the Xlaunch token mapping in
 * `styles.css` — Button, Badge, Switch, Tabs, and Dialog. A statically
 * assembled component library: `apps/web` bundles the barrel and compiles the
 * theme, and consumers import components from `@xlaunch/client-ui-shadcn`;
 * the components never reference a color the platform does not own.
 * @module @xlaunch/client-ui-shadcn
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
