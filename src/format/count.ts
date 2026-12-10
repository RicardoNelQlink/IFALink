/**
 * A count as the report screens write it (frames 59b, 59e and 59g): whole numbers with a space between the thousands, as
 * South African English groups them ("1 114"). The space is the no-break space `Intl` puts there, so a figure never breaks
 * across lines.
 */
const COUNT = new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 0 })

export function formatCount(value: number): string {
  return COUNT.format(value)
}
