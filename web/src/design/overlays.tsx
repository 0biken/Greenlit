import * as RDialog from '@radix-ui/react-dialog'
import * as RMenu from '@radix-ui/react-dropdown-menu'
import * as RTooltip from '@radix-ui/react-tooltip'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Drawer } from 'vaul'
import { SHEET_QUERY, useMediaQuery } from './useMediaQuery'

// Thin wrappers over Radix so every overlay shares one motion and one look.
// Motion lives in components.css: popovers grow from their trigger, dialogs stay centred.
// On phones (under 640 px) a dialog is a bottom sheet instead: vaul, which is Radix Dialog
// underneath, so titles, focus trapping, Escape and DialogClose all behave the same.

type DialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  children: ReactNode
  /** Max width, from the --dialog-* tokens: sm 520, md 600, lg 720. */
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function Dialog(props: DialogProps) {
  const phone = useMediaQuery(SHEET_QUERY)
  // Sheet or centred dialog is decided while closed and held while open: rotating a phone
  // across 640 px must not remount the dialog and lose what was typed in it.
  const [asSheet, setAsSheet] = useState(phone)
  if (!props.open && asSheet !== phone) setAsSheet(phone)
  return asSheet ? <Sheet {...props} /> : <CentredDialog {...props} />
}

// What each open sheet returns focus to, so a sheet opened from inside another sheet can fall
// back to the outer sheet's opener when the control that opened it has gone (account sheet ->
// Shortcuts: the row unmounts with the account sheet, focus goes back to the Account tab).
const openers = new WeakMap<Element, HTMLElement>()

function focusable(el: HTMLElement | null | undefined): el is HTMLElement {
  return !!el && el.isConnected
}

function CentredDialog({ open, onOpenChange, title, description, children, size = 'sm', className = '' }: DialogProps) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className={`dialog-overlay ${className}`.trim()} />
        <RDialog.Content className={['dialog', size === 'sm' ? '' : `dialog-${size}`, className].filter(Boolean).join(' ')}>
          <RDialog.Title className="dialog-title">{title}</RDialog.Title>
          {description ? (
            <RDialog.Description className="dialog-desc">{description}</RDialog.Description>
          ) : (
            <RDialog.Description className="sr-only">{title}</RDialog.Description>
          )}
          {children}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  )
}

/**
 * A bottom sheet: grab handle, drag down to dismiss, at most about 90% of the screen tall, its
 * body scrolls. `hideHeading` keeps the title and description for screen readers only, for
 * sheets that draw their own heading (the account sheet).
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  className = '',
  hideHeading = false,
}: Omit<DialogProps, 'size'> & { hideHeading?: boolean }) {
  const extra = className ? ` ${className}` : ''
  const content = useRef<HTMLDivElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)
  const fallback = useRef<HTMLElement | null>(null)
  // Remember what had focus as the sheet opens. This runs before the portal mounts its content,
  // so it sees the opener even when a field inside takes focus with autoFocus.
  useLayoutEffect(() => {
    if (!open) return
    const before = document.activeElement
    returnTo.current = before instanceof HTMLElement && before !== document.body ? before : null
    const host = before?.closest('[data-vaul-drawer]')
    fallback.current = host ? (openers.get(host) ?? null) : null
  }, [open])
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className={`sheet-overlay${extra}`} />
        <Drawer.Content
          ref={content}
          className={`sheet${extra}`}
          // Focus moves into the sheet itself, so a screen reader announces its title and Tab
          // starts inside it, without raising the keyboard for the first field. A field that
          // asks for focus (autoFocus, as in the command palette) still gets it. On close, focus
          // goes back to what opened the sheet (these sheets have no Radix Trigger to return to).
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            const el = content.current
            if (!el) return
            const target = focusable(returnTo.current) ? returnTo.current : fallback.current
            if (target) openers.set(el, target)
            if (!el.contains(document.activeElement)) el.focus()
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            const target = focusable(returnTo.current) ? returnTo.current : fallback.current
            returnTo.current = null
            fallback.current = null
            // If another dialog has opened meanwhile (Shortcuts from the account sheet), it owns
            // focus now; pulling focus out would fight its focus trap.
            const other = document.querySelector('[role="dialog"][data-state="open"]')
            if (other && other !== content.current) return
            if (focusable(target)) target.focus()
          }}
        >
          <div className="sheet-handle" aria-hidden="true" />
          <div className="sheet-body">
            <Drawer.Title className={hideHeading ? 'sr-only' : 'dialog-title'}>{title}</Drawer.Title>
            {description ? (
              <Drawer.Description className={hideHeading ? 'sr-only' : 'dialog-desc'}>{description}</Drawer.Description>
            ) : (
              <Drawer.Description className="sr-only">{title}</Drawer.Description>
            )}
            {children}
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

// vaul's Content is Radix Dialog's Content, so Radix's Close works inside a sheet too. That relies
// on the app and vaul sharing one copy of @radix-ui/react-dialog: a dependency bump that splits
// them into two copies would leave DialogClose inside a sheet unable to find its dialog.
export const DialogClose = RDialog.Close

export function Menu({
  trigger,
  children,
  align = 'end',
  side = 'bottom',
}: {
  trigger: ReactNode
  children: ReactNode
  align?: 'start' | 'end'
  side?: 'top' | 'right' | 'bottom' | 'left'
}) {
  return (
    <RMenu.Root>
      <RMenu.Trigger asChild>{trigger}</RMenu.Trigger>
      <RMenu.Portal>
        <RMenu.Content className="menu" align={align} side={side} sideOffset={6} collisionPadding={12}>
          {children}
        </RMenu.Content>
      </RMenu.Portal>
    </RMenu.Root>
  )
}

export function MenuItem({ children, onSelect }: { children: ReactNode; onSelect?: () => void }) {
  return (
    <RMenu.Item className="menu-item" onSelect={onSelect}>
      {children}
    </RMenu.Item>
  )
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <RMenu.Label className="menu-label">{children}</RMenu.Label>
}

export const MenuSeparator = () => <RMenu.Separator className="menu-sep" />

export function TooltipProvider({ children }: { children: ReactNode }) {
  // First tooltip waits; neighbours open at once (skipDelayDuration).
  return (
    <RTooltip.Provider delayDuration={500} skipDelayDuration={400}>
      {children}
    </RTooltip.Provider>
  )
}

export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content className="tooltip" sideOffset={6}>
          {content}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  )
}
