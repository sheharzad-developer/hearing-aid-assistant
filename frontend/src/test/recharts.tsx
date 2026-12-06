import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react'

/**
 * jsdom has no layout, so Recharts' ResponsiveContainer measures 0×0 and draws nothing. Tests that need the
 * real SVG replace it with this, which hands the chart a fixed size.
 */
export function FixedSizeContainer({ children, height }: { children: ReactNode; height?: number | string }) {
  return isValidElement(children)
    ? cloneElement(children as ReactElement<{ width?: number; height?: number }>, {
        width: 800,
        height: typeof height === 'number' ? height : 400,
      })
    : null
}
