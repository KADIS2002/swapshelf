import { Link } from 'react-router-dom'

const Footer = () => {
  return (
    <footer className="bg-charcoal text-sage/60 border-t border-charcoal/10 mt-auto">
      <div className="container-page py-10">
        <div className="flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-forest rounded-lg flex items-center justify-center">
              <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 8.088 9.246 9.131 7.83 10.079a8.131 8.131 0 00-1.696 4.546A10.081 10.081 0 003 20.053c0 2.011.678 3.919 1.849 5.407a10.06 10.06 0 005.614 1.407c3.392 0 6.45-1.665 8.43-4.324a10.05 10.05 0 004.09-2.36c.396-.605.61-1.293.61-1.956v-1.593c0-2-1.094-3.816-2.73-5.06a10.06 10.06 0 00-5.023-2.472c-1.73-.756-3.465-1.01-5.202-.782C5.845 12.88 5 13.971 5 15.876v1.593c0 .663.214 1.351.61 1.956a10.05 10.05 0 004.09 2.36c1.342.473 2.727.71 4.123.71 2.061 0 4.028-.554 5.73-1.485a10.03 10.03 0 005.614-1.407c1.171-1.488 1.849-3.396 1.849-5.407v-1.593c0-1.904-.845-3.996-2.167-5.698" />
              </svg>
            </div>
            <span className="font-serif font-bold text-lg text-white">SwapShelf</span>
          </div>
          <div className="flex items-center gap-4 text-sm font-sans">
            <p>
              Give Books a Second Chapter. &copy; {new Date().getFullYear()}{' '}
              SwapShelf
            </p>
            <Link
              to="/admin/login"
              className="text-sage/40 hover:text-white transition-colors"
            >
              Admin
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}

export default Footer
