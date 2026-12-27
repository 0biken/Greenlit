import * as RCheckbox from '@radix-ui/react-checkbox'
import { Check } from 'lucide-react'
import './controls.css'

// Our own checkbox in place of the browser's, written like one: `checked` or `defaultChecked`,
// `name` for forms, and `onChange` with `target.checked`. A <label> around it works as usual.

type Props = {
  checked?: boolean
  defaultChecked?: boolean
  onChange?: (event: { target: { checked: boolean } }) => void
  name?: string
  id?: string
  disabled?: boolean
  'aria-label'?: string
}

export function Checkbox({ onChange, ...rest }: Props) {
  return (
    <RCheckbox.Root
      {...rest}
      className="checkbox"
      onCheckedChange={(next) => onChange?.({ target: { checked: next === true } })}
    >
      <RCheckbox.Indicator className="checkbox-mark">
        <Check size={14} strokeWidth={3} aria-hidden="true" />
      </RCheckbox.Indicator>
    </RCheckbox.Root>
  )
}
