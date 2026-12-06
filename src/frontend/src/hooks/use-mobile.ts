import * as React from "react"

const MOBILE_BREAKPOINT = 768

/**
 * Tracks whether the current viewport is below the mobile navigation breakpoint
 * (or below `breakpoint`, e.g. 1024 for layouts that stack under Tailwind's `lg`).
 */
export function useIsMobile(breakpoint = MOBILE_BREAKPOINT) {
  // In rem like Tailwind's own breakpoints (lg is 64rem), so a larger browser font moves both together.
  const query = `(width < ${breakpoint / 16}rem)`
  const [isMobile, setIsMobile] = React.useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : false,
  )

  React.useEffect(() => {
    const mql = window.matchMedia(query)
    const onChange = () => setIsMobile(mql.matches)
    onChange()
    mql.addEventListener("change", onChange)
    return () => mql.removeEventListener("change", onChange)
  }, [query])

  return isMobile
}
