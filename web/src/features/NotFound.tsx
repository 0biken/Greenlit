import { Link } from 'react-router'
import { EmptyState } from '../design/states'

// Records you cannot see look exactly like records that do not exist (SEC: 404, never 403).
export function NotFound() {
  return (
    <EmptyState
      as="h1"
      title="This page isn't here."
      art="missing"
      actions={
        <Link className="btn btn-secondary" to="/inbox">
          Go to Inbox
        </Link>
      }
    >
      It doesn't exist, or it belongs to a project you aren't a member of. Check the link, or start again from your
      Inbox.
    </EmptyState>
  )
}
