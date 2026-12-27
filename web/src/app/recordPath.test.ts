import { describe, expect, it } from 'vitest'
import { recordPath } from './recordPath'

describe('recordPath', () => {
  it.each([
    ['BUG-1042', '/hube/bugs/1042'],
    ['TC-0088', '/hube/cases/88'],
    ['REQ-102', '/hube/requirements/102'],
    ['RUN-019', '/hube/runs/19'],
    ['TP-3', '/hube/plans/3'],
    ['CR-12', '/hube/changes'],
  ])('%s opens %s', (id, path) => {
    expect(recordPath('HUBE', id)).toBe(path)
  })

  it.each(['EV-0310', 'RPT-14', 'XYZ-1', 'BUG', 'constructor-1'])('%s has no page of its own', (id) => {
    expect(recordPath('HUBE', id)).toBeNull()
  })
})
