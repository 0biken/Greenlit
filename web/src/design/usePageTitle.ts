import { createContext, useContext, useEffect, type RefObject } from 'react'

/** The portal a page belongs to, added to its tab title: "Organisations · Admin · Greenlit". */
export const TitleSection = createContext<string | null>(null)

/** Name the browser tab after the page's own heading, so the two never disagree. */
export function usePageTitle(heading: RefObject<HTMLElement | null>) {
  const section = useContext(TitleSection)
  // After every render: the heading changes when its record arrives or is renamed.
  useEffect(() => {
    const text = heading.current?.textContent?.replace(/\s+/g, ' ').trim().replace(/\.$/, '')
    if (text) document.title = [text, section, 'Greenlit'].filter(Boolean).join(' · ')
  })
}
