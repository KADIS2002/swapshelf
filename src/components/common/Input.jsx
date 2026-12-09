import { forwardRef } from 'react'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

function cn(...inputs) {
  return twMerge(clsx(inputs))
}

const Input = forwardRef(({ className, label, error, ...props }, ref) => {
  return (
    <div className="mb-4">
      {label && (
        <label
          className="block text-sm font-medium text-charcoal mb-1.5 font-sans"
        >
          {label}
        </label>
      )}
      <input
        ref={ref}
        className={cn(
          'block w-full rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-3 text-base font-sans transition-colors focus:outline-none focus:ring-2 focus:ring-forest focus:border-forest placeholder:text-charcoal/40',
          error && 'border-red-500 focus:ring-red-500',
          className,
        )}
        {...props}
      />
      {error && (
        <p className="mt-1 text-xs text-red-500 font-sans">{error}</p>
      )}
    </div>
  )
})

Input.displayName = 'Input'
export default Input
