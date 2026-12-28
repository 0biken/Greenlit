/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatDate, formatUsd, FLAG_NAMES, planName } from './staffFormat'

const DIR = path.resolve('src/features/staff')
// Words only someone who has read the code would know.
const INSIDER =
  /StaffAuditEvent|\bRLS\b|\bMTD\b|TOTP|X-Org|tenant|kill switch|Killed|immutable|slug|soft-delet|purge|\bprobes?\b|\bM9-\d|\(F2\)|error class|unit economics|re-queue|rollup|bounce|comped|\borgs?\b|\.\.\.$/i

/** Text a person can read: what sits between tags, and quoted text with a space or a capital. */
function readable(source: string) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const between = [...code.matchAll(/>([^<>{}=;]*[A-Za-z][^<>{}=;]*)</g)].map((m) => m[1])
  const quoted = [...code.matchAll(/(["'`])((?:(?!\1)[^\\\n])*)\1/g)].map((m) => m[2])
  return [...between, ...quoted.filter((text) => /^[A-Z]|[a-z] [a-z]/.test(text) && !/^(staff-|chip|btn|mono)/.test(text))]
    .map((text) => text.replace(/\$\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim())
    .filter((text) => text && !text.startsWith(')')) // `) : failed ? (` between tags is code
}

describe('Admin Portal wording', () => {
  for (const file of readdirSync(DIR).filter((f) => /\.tsx$/.test(f))) {
    it(`${file} uses plain words`, () => {
      expect(readable(readFileSync(path.join(DIR, file), 'utf8')).filter((text) => INSIDER.test(text))).toEqual([])
    })
  }

  it('names every feature and plan', () => {
    expect(FLAG_NAMES.shot).toBe('Screens')
    expect(planName('design_partner')).toBe('Design partner')
    expect(planName('custom_deal')).toBe('custom_deal')
  })
})

describe('Admin Portal numbers', () => {
  it('shows dates one way, on a 24-hour clock', () => {
    expect(formatDate('2026-12-27T17:05:00')).toBe('27 Dec 2026, 17:05')
    expect(formatDate(null)).toBe('—')
  })
  it('shows cents, and more only when there is less than a cent', () => {
    expect(formatUsd('0.420000')).toBe('$0.42')
    expect(formatUsd('1234.5')).toBe('$1,234.50')
    expect(formatUsd('0.0042')).toBe('$0.0042')
    expect(formatUsd('0')).toBe('$0.00')
  })
})
