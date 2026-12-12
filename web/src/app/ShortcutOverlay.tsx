import { Dialog } from '../design/overlays'

// The `?` overlay. It opens and closes instantly: it is summoned from the keyboard. On phones it
// is a bottom sheet like every other dialog (it is reached from the account sheet there).
const GROUPS: { title: string; keys: [string, string][] }[] = [
  {
    title: 'Anywhere',
    keys: [
      ['⌘K / Ctrl+K', 'Jump to project or page'],
      ['?', 'Show shortcuts'],
      ['g i', 'Go to Inbox'],
      ['g p', 'Go to Projects'],
      ['g s', 'Go to Settings'],
    ],
  },
  {
    title: 'Inbox',
    keys: [
      ['j / k', 'Next and previous item'],
      ['Enter', 'Open the item'],
      ['a', 'Take the next action'],
      ['s', 'Snooze with a reason'],
    ],
  },
  {
    title: 'Test runs',
    keys: [
      ['p', 'Passed'],
      ['f', 'Failed'],
      ['b', 'Blocked'],
      ['n', 'Not run'],
      ['e', 'Attach evidence'],
    ],
  },
  {
    title: 'Draft review',
    keys: [
      ['a', 'Accept'],
      ['r', 'Reject'],
      ['Enter', 'Edit'],
      ['j / k', 'Next and previous draft'],
    ],
  },
]

export function ShortcutOverlay({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Keyboard shortcuts"
      description="Shortcuts work when you are not typing in a field."
      size="lg"
      className="shortcuts instant"
    >
      <div className="shortcut-grid">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h2 className="overline">{g.title}</h2>
            <dl>
              {g.keys.map(([k, label]) => (
                <div key={k + label} className="shortcut-row">
                  <dt>
                    {k.split(' ').map((part, i) =>
                      part === '/' ? (
                        <span key={i} className="faint">
                          {' '}
                          /{' '}
                        </span>
                      ) : (
                        <kbd key={i}>{part}</kbd>
                      ),
                    )}
                  </dt>
                  <dd>{label}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
