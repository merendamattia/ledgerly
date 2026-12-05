"use client";

import type { ReactElement, ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * Hover/focus hint on any element, drawn with the shadcn Tooltip. Use it instead of the native
 * `title` attribute, whose browser tooltip ignores the theme. No label → the child as is.
 */
export function Hint({
  label,
  children,
  side,
  delay = 300,
}: {
  label?: ReactNode;
  /** One element that accepts a ref and DOM props (a DOM node or a component that spreads them). */
  children: ReactElement;
  side?: "top" | "bottom" | "left" | "right";
  /** Milliseconds before it opens; long enough not to flash while the pointer crosses a list. */
  delay?: number;
}) {
  if (label == null || label === "") return children;
  return (
    <Tooltip>
      <TooltipTrigger delay={delay} render={children} />
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}
