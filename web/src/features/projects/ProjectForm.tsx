import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError } from '../../api/client'
import { serverMessage, useCreateProject, type Project } from '../../api/queries'
import { Button } from '../../design/Button'
import { Field, FormError } from '../auth/AuthLayout'
import { suggestKey } from '../orgs/setupSteps'

type Errors = { name?: string; key?: string; form?: string }

/** Create a project: during setup, and from the Projects page. */
export function ProjectForm({
  className,
  onCreated,
  onType,
  actions,
}: {
  className: string
  onCreated: (project: Project) => void
  onType?: (typed: { name: string; key: string }) => void
  actions?: ReactNode
}) {
  const create = useCreateProject()
  const form = useRef<HTMLFormElement>(null)
  const [name, setName] = useState('')
  // Follows the name until someone types their own.
  const [ownKey, setOwnKey] = useState<string>()
  const [errors, setErrors] = useState<Errors>({})
  const key = ownKey ?? suggestKey(name)

  function show(found: Errors) {
    setErrors(found)
    const first = found.name ? 'name' : found.key ? 'key' : null
    if (first) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (create.isPending) return
    const client_name = String(new FormData(e.currentTarget).get('client_name') ?? '').trim()
    const found: Errors = {
      name: name.trim() ? undefined : 'Enter a name for the project.',
      key: /^[A-Z]{2,6}$/.test(key) ? undefined : 'Use 2 to 6 letters, like SHOP.',
    }
    show(found)
    if (found.name || found.key) return
    create.mutate(
      { name: name.trim(), key, client_name },
      {
        onSuccess: onCreated,
        onError: (error) => {
          // The name is checked above, so what the server refuses is the key.
          const said = error instanceof ApiError && error.status === 400 ? serverMessage(error) : null
          show(said ? { key: said } : { form: "Couldn't create the project. Try again." })
        },
      },
    )
  }

  return (
    <form ref={form} className={className} onSubmit={submit} noValidate>
      <FormError message={errors.form} />
      <Field
        label="Project name"
        name="name"
        maxLength={200}
        required
        autoFocus
        placeholder="Checkout app"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          onType?.({ name: e.target.value, key: ownKey ?? suggestKey(e.target.value) })
        }}
        error={errors.name}
      />
      <Field
        label="Project key"
        name="key"
        maxLength={6}
        autoComplete="off"
        required
        hint="2 to 6 letters. It is part of the project's address."
        value={key}
        onChange={(e) => {
          const typed = e.target.value.toUpperCase()
          setOwnKey(typed)
          onType?.({ name, key: typed })
        }}
        error={errors.key}
      />
      <Field label="Client (optional)" name="client_name" maxLength={200} />
      <div className="form-buttons">
        <Button type="submit" variant="primary" disabled={create.isPending}>
          {create.isPending ? 'Creating…' : 'Create project'}
        </Button>
        {actions}
      </div>
    </form>
  )
}
