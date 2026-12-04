# Report templates (FR-RPT-07)

Every document Greenlit writes for people outside the tool has the same shape. The template sets the order of sections, their headings and which ones are required; the content comes from the records. Today there are two templates: `release_report` and `change_request`. Later ones (`test_plan`, `bug_report`) follow the same rules.

## The shape

```json
{
  "template": "release_report",
  "title": "Release report",
  "summary": "Not ready yet. 82% of requirements are verified with evidence and 2 blockers remain.",
  "sections": [
    { "key": "results", "heading": "Results by area",
      "lines": [{ "text": "Checkout: 14 of 16 cases passed in RUN-019.", "refs": ["RUN-019"] }] }
  ]
}
```

- `apps/reports/templates.py` holds the templates. `document(template, summary, sections_by_key)` builds a body. Sections come out in template order, empty optional sections are left out, and an unknown section key is refused.
- The same body is rendered three ways, and they must read the same:
  - the web page: `web/src/design/report/ReportSections.tsx`, used by the release page and the shared link;
  - the PDF: `apps/reports/pdf.py`;
  - the signed copy in the database.

## The release report

| Key | Heading | Required | What goes in |
|---|---|---|---|
| `results` | Results by area | yes | One line per plan/area: cases passed and failed, with the run ID |
| `open_defects` | Open defects | no | Each open defect, with its severity |
| `risks` | Risks | no | Uncovered critical requirements, stale cases, the deadline when it is near |
| `recommendations` | What to do next | no | The top items from `apps/reports/recommend.py` |

Who writes it:

1. **Greenlit** writes it from the facts whenever the page is read (`services.report_body`). Nothing is stored.
2. **The AI (F5, F8)** writes a draft when a lead or project manager presses Draft with AI (`apps/reports/drafting.py`).
   - Every line is checked against the facts (`apps.ai.checks.check_lines`). A line that cites an unknown record, uses a number the facts do not hold, or speaks of shipping while the release is Not ready yet is dropped.
   - A summary that misstates readiness drops the whole draft, and Greenlit's wording is stored instead, with a notice.
3. **A person** edits the draft. The words are theirs; every line must still cite records from this release.

A stored draft carries a hash of the facts it was written from. If the records change, the draft is shown as stale and cannot be signed until it is redrafted or discarded. Signing off freezes the draft row itself.

## House rules (from the brand guidelines)

- **Ledger layout:** marks and IDs in the margin, the text to their right. In the PDF the margin column is 24 mm and the content column 149 mm.
- **Type:** Newsreader for headings and the summary, IBM Plex Sans for text, Plex Mono for record IDs.
- **Status:** shown as a mark, a word and a colour together. Green only for verified.
- **Numbers and IDs:** exact; never "most" or "several". Every claim cites the records it came from.
- **Wording:** British spelling. No exclamation marks, no adjectives about quality, and never "ready to ship" unless readiness is Ready.
- **Signed copies:** end with the sign-off line (name, date and, when signing off while not ready, the reason).

## Adding a template

1. Add a `Template` to `TEMPLATES` in `apps/reports/templates.py` with its sections.
2. Write the filler that builds the body from records (like `services.report_body`).
3. If an AI feature drafts it, give that feature a schema whose section keys are an enum of the template's keys, and check its lines with `check_lines`.
4. Render it with `ReportSections` on the web; the PDF needs no change for a new template unless it adds a section kind other than lines.
