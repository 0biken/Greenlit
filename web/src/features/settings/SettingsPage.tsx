import { useRef, useState } from 'react'
import { NavLink, useParams } from 'react-router'
import { useOrg } from '../../app/Gate'
import { can } from '../../app/roles'
import { Button } from '../../design/Button'
import { KarmaCredit } from '../../design/KarmaCredit'
import { PageHeader } from '../../design/PageHeader'
import { useTabIndicator } from '../../design/useTabIndicator'
import { AiUsageSection } from './AiUsageSection'
import { ExportSection } from './ExportSection'
import { MembersSection } from './MembersSection'
import { ProfileSection } from './ProfileSection'
import { ProjectSettingsSection } from './ProjectsSection'
import { TrashSection } from './TrashSection'
import './settings.css'

type SettingsSection = 'members' | 'projects' | 'ai-usage' | 'trash' | 'profile'

export function SettingsPage() {
  const { section } = useParams<{ section?: string }>()
  const { membership } = useOrg()
  const canManageMembers = can(membership.role, 'manage_members')
  const canEditProjects = can(membership.role, 'create_project')
  const active: SettingsSection =
    section === 'projects' || section === 'ai-usage' || section === 'trash' || section === 'profile'
      ? section
      : 'members'

  const [inviting, setInviting] = useState(false)
  const tabsRef = useRef<HTMLElement>(null)
  const onClickCapture = useTabIndicator(tabsRef, 'settings', active)

  const tabs: { key: SettingsSection; label: string; to: string; visible: boolean }[] = [
    { key: 'members', label: 'Members', to: '/settings/members', visible: true },
    { key: 'projects', label: 'Projects', to: '/settings/projects', visible: canEditProjects },
    { key: 'ai-usage', label: 'AI usage', to: '/settings/ai-usage', visible: true },
    { key: 'trash', label: 'Trash', to: '/settings/trash', visible: canManageMembers },
    { key: 'profile', label: 'Profile', to: '/settings/profile', visible: true },
  ]

  return (
    <div className="settings-page">
      <PageHeader
        title="Settings"
        subtitle={
          <>
            {membership.organisation.name} <span className="mono faint">/{membership.organisation.slug}</span>
          </>
        }
        actions={
          canManageMembers && active === 'members' ? (
            <Button variant="primary" onClick={() => setInviting(true)}>
              Invite member
            </Button>
          ) : null
        }
      />

      <nav ref={tabsRef} className="settings-tabs tab-slide" aria-label="Settings sections" onClickCapture={onClickCapture}>
        {tabs
          .filter((t) => t.visible)
          .map((t) => (
            <NavLink
              key={t.key}
              to={t.to}
              className={() => (active === t.key ? 'settings-tab is-active' : 'settings-tab')}
            >
              {t.label}
            </NavLink>
          ))}
      </nav>

      <div className="settings-stack">
        {active === 'members' ? <MembersSection inviting={inviting} setInviting={setInviting} /> : null}
        {active === 'members' && canManageMembers ? <ExportSection /> : null}
        {active === 'projects' && canEditProjects ? <ProjectSettingsSection /> : null}
        {active === 'ai-usage' ? <AiUsageSection orgName={membership.organisation.name} /> : null}
        {active === 'trash' && canManageMembers ? <TrashSection /> : null}
        {active === 'profile' ? <ProfileSection /> : null}
      </div>
      <KarmaCredit className="page-credit" />
    </div>
  )
}
