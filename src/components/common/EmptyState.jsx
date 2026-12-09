import { BookOpen, Search, PackageSearch, Users, FileText } from 'lucide-react'

const icons = {
  books: BookOpen,
  search: Search,
  orders: PackageSearch,
  users: Users,
  reports: FileText,
}

const EmptyState = ({ type = 'books', title, message, action, actionLabel }) => {
  const Icon = icons[type] || BookOpen

  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-16 h-16 bg-sage rounded-2xl flex items-center justify-center mb-4">
        <Icon className="w-8 h-8 text-forest" />
      </div>
      <h3 className="font-serif font-semibold text-charcoal text-lg mb-1">
        {title || 'No books found'}
      </h3>
      <p className="text-charcoal/60 text-sm font-sans max-w-xs">
        {message || 'Try adjusting your search or filters.'}
      </p>
      {action && actionLabel && (
        <button
          onClick={action}
          className="mt-6 inline-flex items-center gap-2 bg-forest text-white px-6 py-2 rounded-xl font-medium hover:bg-forest/90 transition-colors"
        >
          {actionLabel}
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
          </svg>
        </button>
      )}
    </div>
  )
}

export default EmptyState
