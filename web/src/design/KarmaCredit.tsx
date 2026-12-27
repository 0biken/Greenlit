/** Who owns Greenlit. The last line of every public page, Settings and the Admin Portal. */
export function KarmaCredit({ className }: { className?: string }) {
  return (
    <p className={className ? `karma-credit ${className}` : 'karma-credit'}>
      A property of <a href="https://karmagroups.tech">Karma Groups</a>
    </p>
  )
}
