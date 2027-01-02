type Options = {
  /** Switches the theme; called once, when the sweep ends or is skipped. */
  apply: (dark: boolean) => void
  /** Skips the sweep. */
  instant?: boolean
}
/** Spreads the dark theme from the button, or pulls it back. Calling it mid-sweep turns it round. */
export function sweep(button: HTMLElement, dark: boolean, options: Options): void
/** Whether a sweep is running. The 3D scenes hold still meanwhile: drawing both freezes slow computers. */
export function sweeping(): boolean
/** Ends a running sweep at once. */
export function settle(): void
