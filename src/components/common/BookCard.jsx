import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import BookCover from './BookCover'

const BookCard = ({ book, variant = 'default' }) => {
  const price = Number(book.Price) || 0
  const isSell = String(book.ListingType || '').toLowerCase().includes('sell')
  const isExchange = String(book.ListingType || '').toLowerCase().includes('exchange')

  return (
    <motion.div
      whileHover={{ y: -6 }}
      className="group cursor-pointer"
    >
      <Link to={`/books/${book.BookID}`}>
        <div className="bg-white rounded-3xl overflow-hidden shadow-soft border border-charcoal/5 transition-all hover:shadow-card h-full flex flex-col">
          <div className="relative h-64 overflow-hidden">
            <BookCover
              imageURL={book.ImageURL}
              className="w-full h-full object-cover"
            />
            <span className="absolute top-3 left-3 bg-forest text-white text-xs font-medium px-2.5 py-1 rounded-lg shadow-sm font-sans">
              {book.Condition}
            </span>
            {book.Status && book.Status !== 'Available' && (
              <span className="absolute top-3 right-3 bg-charcoal text-white text-xs font-medium px-2.5 py-1 rounded-lg shadow-sm font-sans">
                {book.Status}
              </span>
            )}
          </div>
          <div className="p-4 flex-1 flex flex-col">
            <h3 className="font-serif font-semibold text-charcoal text-lg mb-1 leading-tight">
              {book.Title}
            </h3>
            <p className="text-charcoal/60 text-sm font-sans mb-3">
              by {book.Author}
            </p>
            <div className="flex items-center gap-2 mb-3">
              <span className="text-forest font-semibold font-sans">
                {isSell ? `₹${price}` : 'For exchange'}
              </span>
              {book.SellerDistrict && (
                <span className="text-xs text-charcoal/50 font-sans">
                  • {book.SellerDistrict}
                </span>
              )}
            </div>
            <div className="flex gap-2">
              {isSell && (
                <span className="flex-1 bg-sage text-charcoal/80 text-xs font-medium px-2 py-1.5 rounded-lg text-center border border-charcoal/10">
                  Sell
                </span>
              )}
              {isExchange && (
                <span className="flex-1 bg-sage text-charcoal/80 text-xs font-medium px-2 py-1.5 rounded-lg text-center border border-charcoal/10">
                  Exchange
                </span>
              )}
            </div>
          </div>
        </div>
      </Link>
    </motion.div>
  )
}

export default BookCard
