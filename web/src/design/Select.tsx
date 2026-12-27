import * as RSelect from '@radix-ui/react-select'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { Children, Fragment, isValidElement, useState, type ReactElement, type ReactNode } from 'react'
import './controls.css'

// Our own dropdown in place of the browser's. It is written like one: <option> children, `value`
// or `defaultValue`, `name` for forms, and `onChange` with `target.value`.

type Option = { value: string; label: ReactNode; disabled?: boolean }
type OptionProps = { value?: string | number; children?: ReactNode; disabled?: boolean }

type Props = {
  children: ReactNode
  value?: string
  defaultValue?: string
  onChange?: (event: { target: { value: string } }) => void
  name?: string
  id?: string
  className?: string
  disabled?: boolean
  required?: boolean
  'aria-label'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

/** Radix refuses an empty string as a value, and "Nobody" or "All" is usually exactly that. */
const EMPTY = '__empty__'
const inside = (value: string) => value || EMPTY
const outside = (value: string) => (value === EMPTY ? '' : value)

function readOptions(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement(child)) return []
    const { value, children: label, disabled } = (child as ReactElement<OptionProps>).props
    if (child.type === Fragment) return readOptions(label)
    return [{ value: String(value ?? ''), label, disabled }]
  })
}

export function Select({
  children,
  value,
  defaultValue,
  onChange,
  name,
  className = 'input',
  disabled,
  required,
  ...rest
}: Props) {
  const options = readOptions(children)
  const [picked, setPicked] = useState<string>()
  // As with the browser's own: with nothing chosen, the first option is.
  const current = value ?? picked ?? defaultValue ?? options[0]?.value
  return (
    <>
      <RSelect.Root
        value={current === undefined ? '' : inside(current)}
        disabled={disabled}
        onValueChange={(next) => {
          // Radix reports '' when the chosen option leaves the list. Nobody picked that.
          if (!next) return
          setPicked(outside(next))
          onChange?.({ target: { value: outside(next) } })
        }}
      >
        <RSelect.Trigger className={`${className} select-trigger`} aria-required={required} {...rest}>
          <span className="select-value">
            <RSelect.Value />
          </span>
          <RSelect.Icon className="select-icon">
            <ChevronDown size={16} aria-hidden="true" />
          </RSelect.Icon>
        </RSelect.Trigger>
        <RSelect.Portal>
          <RSelect.Content className="select-content" position="popper" sideOffset={6} collisionPadding={8}>
            <RSelect.ScrollUpButton className="select-scroll">
              <ChevronUp size={14} aria-hidden="true" />
            </RSelect.ScrollUpButton>
            <RSelect.Viewport className="select-viewport">
              {options.map((o) => (
                <RSelect.Item key={o.value} value={inside(o.value)} disabled={o.disabled} className="select-item">
                  <RSelect.ItemText>{o.label}</RSelect.ItemText>
                  <RSelect.ItemIndicator className="select-check">
                    <Check size={14} aria-hidden="true" />
                  </RSelect.ItemIndicator>
                </RSelect.Item>
              ))}
            </RSelect.Viewport>
            <RSelect.ScrollDownButton className="select-scroll">
              <ChevronDown size={14} aria-hidden="true" />
            </RSelect.ScrollDownButton>
          </RSelect.Content>
        </RSelect.Portal>
      </RSelect.Root>
      {/* What a form reads: the value as written, not Radix's stand-in for an empty one. */}
      {name ? <input type="hidden" name={name} value={current ?? ''} disabled={disabled} /> : null}
    </>
  )
}
