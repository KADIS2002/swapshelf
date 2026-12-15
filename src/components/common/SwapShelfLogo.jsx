import { BookOpen } from 'lucide-react'

/**
 * Canonical SwapShelf brand mark (matches the main website header).
 * Use `tone="light"` for the dark/transparent home hero header.
 */
export default function SwapShelfLogo({
  tone = 'dark',
  iconClassName = 'h-5 w-5',
  textClassName,
  className = '',
}) {
  const light = tone === 'light'
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`.trim()}>
      <span
        className={`flex h-9 w-9 items-center justify-center rounded-lg shadow-sm ${
          light ? 'bg-cream text-primary' : 'bg-primary text-cream'
        }`}
      >
        <BookOpen className={iconClassName} />
      </span>
      <span
        className={
          textClassName ||
          `font-serif text-xl font-bold leading-tight tracking-tight ${
            light ? 'text-cream' : 'text-charcoal'
          }`
        }
      >
        SwapShelf
      </span>
    </span>
  )
}
