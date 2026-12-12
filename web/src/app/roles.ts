// The role matrix from PRD §9, mirrored for the interface. The server decides every request;
// this only hides buttons a person could not use. Keep it in step with api/apps/core/policy.py.

export type Role = 'owner' | 'admin' | 'pm' | 'qa_lead' | 'qa_engineer' | 'developer' | 'viewer'

export const ROLE_WORD: Record<string, string> = {
  owner: 'Owner',
  admin: 'Admin',
  pm: 'Project manager',
  qa_lead: 'QA lead',
  qa_engineer: 'QA engineer',
  developer: 'Developer',
  viewer: 'Viewer',
}

const ADMINS: Role[] = ['owner', 'admin']
const LEADS: Role[] = ['owner', 'admin', 'qa_lead']
const DECIDERS: Role[] = [...LEADS, 'pm']
const TESTERS: Role[] = [...LEADS, 'qa_engineer']
const REPORTERS: Role[] = [...TESTERS, 'pm']

export type Action =
  | 'manage_members'
  | 'create_project'
  | 'write_testing'
  | 'file_defect'
  | 'assign'
  | 'manage_release'
  | 'raise_change'
  | 'sign_off'
  | 'approve_plan'
  | 'set_fixed'

const MATRIX: Record<Action, Role[]> = {
  manage_members: ADMINS,
  create_project: ADMINS,
  write_testing: TESTERS,
  file_defect: REPORTERS,
  assign: DECIDERS,
  manage_release: DECIDERS,
  raise_change: DECIDERS,
  sign_off: DECIDERS,
  approve_plan: DECIDERS,
  set_fixed: [...TESTERS, 'developer'],
}

export function can(role: string, action: Action): boolean {
  return (MATRIX[action] as string[]).includes(role)
}

export function roleWord(role: string): string {
  return ROLE_WORD[role] ?? role
}
