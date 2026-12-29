import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { Field } from './AuthLayout'

afterEach(cleanup)

test('a password can be shown and hidden again without losing what was typed', () => {
  render(<Field label="Password" name="password" type="password" />)
  const input = screen.getByLabelText<HTMLInputElement>('Password')
  fireEvent.change(input, { target: { value: 'correct horse battery' } })
  expect(input.type).toBe('password')

  fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
  expect(input.type).toBe('text')
  expect(input.value).toBe('correct horse battery')

  fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
  expect(input.type).toBe('password')
})

test('other fields have no show button', () => {
  render(<Field label="Email" name="email" type="email" />)
  expect(screen.queryByRole('button')).toBeNull()
})
