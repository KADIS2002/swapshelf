import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { addBook } from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Input from '../components/common/Input'
import Button from '../components/common/Button'
import ImagePreview from '../components/common/ImagePreview'
import { BookOpen, ArrowLeft } from 'lucide-react'
import { normalizeImageUrl } from '../utils/image'
import { BOOK_CATEGORIES } from '../constants/categories'

const Toast = useToast

const CONDITIONS = ['New', 'Like New', 'Good', 'Fair', 'Poor']
const LISTING_TYPES = ['Sell', 'Exchange', 'Sell & Exchange']
const listingLabel = (value) => String(value).replace(/sell/gi, 'BUY').replace(/exchange/gi, 'EXCHANGE')

const MAX_DESCRIPTION = 1000

const emptyForm = {
  title: '',
  author: '',
  category: '',
  condition: 'Good',
  imageURL: '',
  listingType: 'Sell',
  price: '',
  district: '',
  description: '',
}

const AddBook = () => {
  const navigate = useNavigate()
  const { userToken } = useAuth()
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const toast = Toast()

  const handleChange = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  const validate = () => {
    const next = {}
    const isSell = form.listingType.toLowerCase().includes('sell')

    if (!form.title.trim()) next.title = 'Title is required'
    if (!form.author.trim()) next.author = 'Author is required'
    if (!form.category.trim()) next.category = 'Category is required'

    if (isSell) {
      const price = Number(form.price)
      if (!form.price || !Number.isFinite(price) || price <= 0) {
        next.price = 'Enter a valid price for a book you are selling'
      }
    }

    if (form.imageURL.trim() && !normalizeImageUrl(form.imageURL)) {
      next.imageURL =
        'Enter a valid image link (http/https or a public Google Drive link)'
    }

    if (form.description.length > MAX_DESCRIPTION) {
      next.description = `Description must be ${MAX_DESCRIPTION} characters or less`
    }

    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (!validate()) {
      toast.error('Please fix the highlighted fields')
      return
    }

    const isSell = form.listingType.toLowerCase().includes('sell')

    setLoading(true)
    try {
      await addBook({
        token: userToken,
        title: form.title.trim(),
        author: form.author.trim(),
        category: form.category.trim(),
        condition: form.condition,
        imageURL: normalizeImageUrl(form.imageURL) || undefined,
        listingType: form.listingType,
        price: isSell ? Number(form.price) : 0,
        district: form.district.trim() || undefined,
        description: form.description.trim(),
      })
      toast.success('Book submitted for approval!')
      navigate('/my-books')
    } catch (err) {
      toast.error(err.message || 'Failed to add book')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="container-page py-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <button
            type="button"
            onClick={() => navigate('/books')}
            className="inline-flex items-center gap-1 text-charcoal/50 hover:text-forest transition-colors text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4" /> Back to browse
          </button>
          <h2 className="font-serif font-bold text-2xl text-charcoal mt-4">
            Add a Book
          </h2>
          <p className="text-charcoal/50 text-sm">
            New listings are reviewed by an admin before they appear publicly.
          </p>
        </div>
      </div>

      <Card className="max-w-2xl mx-auto p-8">
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Input
              label="Title"
              placeholder="Atomic Habits"
              value={form.title}
              onChange={handleChange('title')}
              error={errors.title}
              required
            />
            <Input
              label="Author"
              placeholder="James Clear"
              value={form.author}
              onChange={handleChange('author')}
              error={errors.author}
              required
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <Input
                label="Category"
                placeholder="Self-help"
                list="add-book-categories"
                value={form.category}
                onChange={handleChange('category')}
                error={errors.category}
                required
              />
              <datalist id="add-book-categories">
                {BOOK_CATEGORIES.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-sm font-medium text-charcoal mb-1.5 font-sans">
                Condition
              </label>
              <select
                value={form.condition}
                onChange={handleChange('condition')}
                className="w-full rounded-xl border border-line bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
              >
                {CONDITIONS.map((condition) => (
                  <option key={condition} value={condition}>
                    {condition}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-sm font-medium text-charcoal mb-1.5 font-sans">
                Listing Type
              </label>
              <select
                value={form.listingType}
                onChange={handleChange('listingType')}
                className="w-full rounded-xl border border-line bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
              >
                {LISTING_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {listingLabel(type)}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label={
                form.listingType.toLowerCase().includes('sell')
                  ? 'Price (₹)'
                  : 'Price (₹, not used for exchange)'
              }
              type="number"
              min="0"
              inputMode="numeric"
              placeholder="250"
              value={form.price}
              onChange={handleChange('price')}
              error={errors.price}
              disabled={!form.listingType.toLowerCase().includes('sell')}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <Input
                label="Book cover image URL (optional)"
                placeholder="https://example.com/book.jpg"
                value={form.imageURL}
                onChange={handleChange('imageURL')}
                error={errors.imageURL}
              />
              <ImagePreview url={form.imageURL} />
            </div>
            <Input
              label="District (optional)"
              placeholder="Kozhikode"
              value={form.district}
              onChange={handleChange('district')}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <label htmlFor="book-description" className="block text-sm font-medium text-charcoal font-sans">
                About This Book <span className="text-charcoal/40 font-normal">(optional)</span>
              </label>
              <span className={`text-xs font-sans ${form.description.length > MAX_DESCRIPTION ? 'text-red-600' : 'text-charcoal/45'}`}>
                {form.description.length}/{MAX_DESCRIPTION}
              </span>
            </div>
            <textarea
              id="book-description"
              rows={5}
              maxLength={MAX_DESCRIPTION}
              placeholder="Tell readers a little about this book, its content, condition, or anything they should know..."
              value={form.description}
              onChange={handleChange('description')}
              className={`w-full rounded-xl border bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest resize-y min-h-[120px] ${errors.description ? 'border-red-500' : 'border-line'}`}
            />
            {errors.description && (
              <p className="mt-1.5 text-sm text-red-600">{errors.description}</p>
            )}
          </div>

          <Button
            variant="primary"
            type="submit"
            loading={loading}
            disabled={loading}
            className="w-full"
          >
            <BookOpen className="w-4 h-4 mr-2" /> Submit Book for Review
          </Button>
        </form>
      </Card>
    </div>
  )
}

export default AddBook
