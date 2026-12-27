import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { useOrg } from '../../app/Gate'
import { useProjects } from '../../api/queries'
import { Button } from '../../design/Button'
import { ProjectForm } from '../projects/ProjectForm'
import { SetupLayout } from './SetupLayout'
import { SetupPreview } from './SetupPreview'
import { isSettingUp, SETUP_TEAM } from './setupSteps'

const teamStep = (key: string) => `${SETUP_TEAM}?project=${key.toLowerCase()}`

/** Step 3: the first project. It can wait. */
export function SetupProject() {
  const { me, membership } = useOrg()
  const navigate = useNavigate()
  const projects = useProjects()
  const [settingUp] = useState(() => isSettingUp(membership.organisation.slug))
  const [typed, setTyped] = useState({ name: '', key: '' })

  if (!settingUp) return <Navigate to="/inbox" replace />
  // Already made, then came back: carry on from there.
  if (projects.data?.length) return <Navigate to={teamStep(projects.data[0].key)} replace />

  return (
    <SetupLayout
      step={3}
      title="Add your first project"
      lead="A project holds the requirements, plans, runs and defects for one product."
      preview={
        <SetupPreview
          personName={me.name}
          orgName={membership.organisation.name}
          projectName={typed.name}
          projectKey={typed.key}
        />
      }
    >
      <ProjectForm
        className="auth-form"
        onType={setTyped}
        onCreated={(project) => navigate(teamStep(project.key), { replace: true })}
        actions={
          <Button variant="quiet" onClick={() => navigate(SETUP_TEAM, { replace: true })}>
            Do this later
          </Button>
        }
      />
    </SetupLayout>
  )
}
