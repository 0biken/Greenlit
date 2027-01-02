import { beforeEach, expect, it } from 'vitest'
import { clearSetup, isSettingUp, startSetup, suggestKey } from './setupSteps'

beforeEach(() => clearSetup())

it.each([
  ['Checkout app', 'CA'],
  ['Acme Mobile Banking', 'AMB'],
  ['Hube', 'HUBE'],
  ['Marketplace', 'MARK'],
  ['Café 24', 'CAFE'],
  ['One two three four five six seven', 'OTTFFS'],
  ['24', ''],
  ['X', ''],
  ['', ''],
])('suggests a key for "%s"', (name, key) => expect(suggestKey(name)).toBe(key))

it('remembers which organisation is being set up, and only that one', () => {
  startSetup('acme-studio')
  expect(isSettingUp('acme-studio')).toBe(true)
  expect(isSettingUp('other')).toBe(false)
  clearSetup()
  expect(isSettingUp('acme-studio')).toBe(false)
})
