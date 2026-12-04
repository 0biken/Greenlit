import type { ReportSection } from '../../api/records'
import { Linkified } from '../../features/projects/ProjectHome'
import { IdTag } from '../IdTag'

// The body of any report template (FR-RPT-07, docs/report-templates.md): sections in the
// template's order, each line with the record IDs it came from. Used by the release page, the
// shared link and (later) the change-request page, so every report reads the same.
// With `projectKey` the IDs link to their records; without it (a shared link) they are plain.

export function ReportSections({
  sections,
  projectKey,
  heading = 'h3',
}: {
  sections: ReportSection[]
  projectKey?: string
  heading?: 'h2' | 'h3'
}) {
  const H = heading
  return (
    <>
      {sections
        .filter((section) => section.lines.length)
        .map((section) => (
          <section key={section.key || section.heading} className="report-section" data-key={section.key || undefined}>
            <H className={heading === 'h2' ? 'overline shared-h' : undefined}>{section.heading}</H>
            <ul>
              {section.lines.map((line, i) => (
                <li key={i}>
                  {projectKey ? <Linkified text={line.text} refs={line.refs} projectKey={projectKey} /> : line.text}
                  <span className="report-refs">
                    {line.refs
                      .filter((ref) => !projectKey || !line.text.includes(ref))
                      .map((ref) => (
                        <IdTag key={ref} id={ref} />
                      ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </>
  )
}
