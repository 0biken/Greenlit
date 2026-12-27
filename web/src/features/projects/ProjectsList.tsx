import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useOrg } from '../../app/Gate'
import { can } from '../../app/roles'
import { Button } from '../../design/Button'
import { Dialog } from '../../design/overlays'
import { PageTitle } from '../../design/PageTitle'
import { ProjectForm } from './ProjectForm'
import { useProjects } from '../../api/queries'
import { EmptyState, ErrorState, SkeletonRows } from '../../design/states'
import { useListEnter } from '../../design/useListEnter'
import './projects.css'

export function ProjectsList() {
  const projects = useProjects()
  const navigate = useNavigate()
  const canCreate = can(useOrg().membership.role, 'create_project')
  const [creating, setCreating] = useState(false)
  const enter = useListEnter(!!projects.data)
  return (
    <div>
      <header className="page-head">
        <div>
          <PageTitle>Projects</PageTitle>
          <p className="page-sub">Every product your team is testing, by its key.</p>
        </div>
        {canCreate ? (
          <Button variant="primary" onClick={() => setCreating(true)}>
            New project
          </Button>
        ) : null}
      </header>
      {projects.isPending ? (
        <SkeletonRows rows={4} />
      ) : projects.isError ? (
        <ErrorState message="Couldn't load your projects." onRetry={() => projects.refetch()} />
      ) : !projects.data.length ? (
        <EmptyState title="No projects yet.">
          A project holds the requirements, plans, runs and defects for one product. {canCreate
            ? 'Create one to get started.'
            : 'You see the projects you are a member of. An owner or admin creates them.'}
        </EmptyState>
      ) : (
        <ul className={`ledger project-list ${enter}`.trim()}>
          {projects.data.map((p) => (
            <li key={p.id} className="ledger-row">
              <span className="ledger-margin">
                <span className="project-key">{p.key}</span>
              </span>
              <Link to={`/${p.key.toLowerCase()}`} className="ledger-body project-link">
                <span className="project-name">{p.name}</span>
                {p.client_name ? <span className="faint">{p.client_name}</span> : null}
                <svg className="chev" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                  <path d="M6 3.5l4.5 4.5L6 12.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={creating} onOpenChange={setCreating} title="New project">
        <ProjectForm className="dialog-form" onCreated={(p) => navigate(`/${p.key.toLowerCase()}`)} />
      </Dialog>
    </div>
  )
}
