import { FolderKanban, Inbox, Settings } from 'lucide-react'
import { ROLE_WORD } from '../../app/roles'
import { Avatar } from '../../design/Avatar'
import { Logo } from '../../design/Logo'

export type Teammate = { email: string; role: string }

type Props = {
  personName: string
  orgName: string
  projectName?: string
  projectKey?: string
  teammates?: Teammate[]
  logo?: string | null
  photo?: string | null
}

/** Typed text, or a grey stand-in until there is some. */
function Typed({ text = '', empty }: { text?: string; empty: string }) {
  return <span className={text.trim() ? 'setup-typed' : 'setup-typed is-empty'}>{text.trim() || empty}</span>
}

/** The workspace as it will look, filling in as people type. A picture: hidden from screen readers. */
export function SetupPreview({ personName, orgName, projectName, projectKey, teammates = [], logo, photo }: Props) {
  return (
    <div className="setup-preview" aria-hidden="true">
      <div className="setup-window">
        <div className="setup-window-side">
          <Logo width={72} />
          <div className="setup-window-org">
            {logo ? <Avatar square name={orgName} src={logo} /> : null}
            <Typed text={orgName} empty="Your organisation" />
            <span className="setup-window-role">Owner</span>
          </div>
          <span className="setup-window-nav">
            <Inbox size={14} /> Inbox
          </span>
          <span className="setup-window-nav is-active">
            <FolderKanban size={14} /> Projects
          </span>
          <span className="setup-window-nav">
            <Settings size={14} /> Settings
          </span>
        </div>
        <div className="setup-window-main">
          <p className="setup-window-title">Projects</p>
          <div className="setup-window-card">
            <div className="setup-window-row">
              <span className={projectKey ? 'setup-window-key' : 'setup-window-key is-empty'}>{projectKey || 'KEY'}</span>
              <Typed text={projectName} empty="Your first project" />
            </div>
          </div>
          <p className="setup-window-title">People</p>
          <div className="setup-window-card">
            <div className="setup-window-row">
              {photo ? <Avatar size="sm" name={personName} src={photo} /> : null}
              <Typed text={personName} empty="You" />
              <span className="setup-window-role">Owner</span>
            </div>
            {teammates.length ? (
              teammates.map((t, i) => (
                <div key={i} className="setup-window-row">
                  <Typed text={t.email} empty="Teammate" />
                  <span className="setup-window-role">{ROLE_WORD[t.role]}</span>
                </div>
              ))
            ) : (
              <div className="setup-window-row">
                <Typed empty="Your teammates" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
