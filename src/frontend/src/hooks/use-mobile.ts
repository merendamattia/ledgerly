import * as React from "react"

const MOBILE_BREAKPOINT = 768

/**
 * Tracks whether the current viewport is below the mobile navigation breakpoint
 * (or below `breakpoint`, e.g. 1024 for layouts that stack under Tailwind's `lg`).
 */
export function useIsMobile(breakpoint = MOBILE_BREAKPOINT) {
  const [isMobile, setIsMobile] = React.useState(() =>
    typeof window !== "undefined" ? window.innerWidth < breakpoint : false,
  )

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${breakpoint - 1}px)`)
    const onChange = () => setIsMobile(window.innerWidth < breakpoint)
    onChange()
    mql.addEventListener("change", onChange)
    return () => mql.removeEventListener("change", onChange)
  }, [breakpoint])

  return isMobile
}
