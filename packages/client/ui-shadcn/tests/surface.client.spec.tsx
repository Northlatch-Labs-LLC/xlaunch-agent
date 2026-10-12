// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button } from '../src/button.tsx'
import { Badge } from '../src/badge.tsx'
import { Switch } from '../src/switch.tsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../src/tabs.tsx'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '../src/dialog.tsx'

afterEach(cleanup)

describe('Button', () => {
  it('applies the default ink variant and fires clicks', () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Save</Button>)
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button.className).toContain('bg-primary')
    fireEvent.click(button)
    expect(once(onClick)).toBe(1)
  })

  it('blocks interaction when disabled', () => {
    const onClick = vi.fn()
    render(<Button disabled onClick={onClick}>Save</Button>)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('renders the outline variant with a consumer class merged after it', () => {
    render(<Button variant="outline" className="w-full">Open</Button>)
    const className = screen.getByRole('button', { name: 'Open' }).className
    expect(className).toContain('border-border')
    expect(className).toContain('w-full')
  })
})

describe('Badge', () => {
  it('renders a status pill with the default ink fill', () => {
    render(<Badge>3</Badge>)
    expect(screen.getByText('3').className).toContain('bg-primary')
  })

  it('renders the outline variant without a fill', () => {
    render(<Badge variant="outline">beta</Badge>)
    const className = screen.getByText('beta').className
    expect(className).toContain('text-foreground')
    expect(className).not.toContain('bg-primary')
  })
})

describe('Switch', () => {
  it('exposes role=switch and toggles checked on click', () => {
    render(<Switch aria-label="Telemetry" />)
    const control = screen.getByRole('switch', { name: 'Telemetry' })
    expect(control.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(control)
    expect(control.getAttribute('aria-checked')).toBe('true')
  })

  it('honors controlled state', () => {
    render(<Switch aria-label="Locked" checked disabled />)
    const control = screen.getByRole('switch', { name: 'Locked' })
    expect(control.getAttribute('aria-checked')).toBe('true')
    expect(control.className).toContain('disabled:opacity-50')
  })
})

describe('Tabs', () => {
  it('marks the selected trigger and shows only its panel', () => {
    render(
      <Tabs value="two">
        <TabsList aria-label="Views">
          <TabsTrigger value="one">One</TabsTrigger>
          <TabsTrigger value="two">Two</TabsTrigger>
        </TabsList>
        <TabsContent value="one">first panel</TabsContent>
        <TabsContent value="two">second panel</TabsContent>
      </Tabs>,
    )
    expect(screen.getByRole('tab', { name: 'Two' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: 'One' }).getAttribute('aria-selected')).toBe('false')
    expect(screen.getByText('second panel')).toBeTruthy()
    expect(screen.queryByText('first panel')).toBeNull()
  })
})

describe('Dialog', () => {
  it('opens from the trigger and closes from the keyboard', () => {
    render(
      <Dialog>
        <DialogTrigger>Open settings</DialogTrigger>
        <DialogContent>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Paper-tuned dialog.</DialogDescription>
        </DialogContent>
      </Dialog>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open settings' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('dialog').className).toContain('bg-card')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

/** Call count of a vi mock, expressed once for readability. */
function once(fn: ReturnType<typeof vi.fn>): number {
  return fn.mock.calls.length
}
