import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

function cn(...inputs) {
  return twMerge(clsx(inputs))
}

const Card = ({ className, children, ...props }) => {
  return (
    <div
      className={cn(
        'bg-white rounded-3xl overflow-hidden shadow-soft border border-line transition-all duration-300 hover:-translate-y-0.5 hover:shadow-card',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

Card.CardHeader = ({ className, children, ...props }) => (
  <div className={cn('p-6 border-b border-line', className)} {...props}>
    {children}
  </div>
)

Card.CardBody = ({ className, children, ...props }) => (
  <div className={cn('p-6', className)} {...props}>
    {children}
  </div>
)

Card.CardFooter = ({ className, children, ...props }) => (
  <div className={cn('p-6 border-t border-line', className)} {...props}>
    {children}
  </div>
)

export default Card
