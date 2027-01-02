import { PageTitle } from './PageTitle'
import type { ReactNode } from 'react'

type PageHeaderProps = {
  crumbs?: ReactNode
  title: ReactNode
  titleClassName?: string
  subtitle?: ReactNode
  subtitleClassName?: string
  actions?: ReactNode
}

/** Shared page header matching the house `.page-head` layout (Step 7). */
export function PageHeader({
  crumbs,
  title,
  titleClassName,
  subtitle,
  subtitleClassName,
  actions,
}: PageHeaderProps) {
  return (
    <header className="page-head">
      <div>
        {crumbs ? <p className="crumbs">{crumbs}</p> : null}
        <PageTitle className={titleClassName ? `page-title ${titleClassName}` : 'page-title'}>{title}</PageTitle>
        {subtitle ? (
          <p className={subtitleClassName ? `page-sub ${subtitleClassName}` : 'page-sub'}>{subtitle}</p>
        ) : null}
      </div>
      {actions ? <div className="page-head-actions">{actions}</div> : null}
    </header>
  )
}
