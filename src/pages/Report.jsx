import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { submitReport } from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Input from '../components/common/Input'
import Button from '../components/common/Button'

const Toast = useToast

const REASONS = [
  'Inappropriate content',
  'Incorrect book details',
  'Fake listing',
  'Unreachable seller',
  'Other',
]

const emptyForm = {
  bookId: '',
  reason: '',
  description: '',
}

const Report = () => {
  const { userToken } = useAuth()
  const [searchParams] = useSearchParams()
  const [form, setForm] = useState(() => ({
    ...emptyForm,
    bookId: searchParams.get('bookId') || '',
  }))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const toast = Toast()

  const handleChange = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }))
    setError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (!form.bookId.trim()) {
      setError('Book ID is required')
      return
    }

    if (!form.reason) {
      setError('Please choose a reason')
      return
    }

    setLoading(true)
    try {
      await submitReport({
        token: userToken,
        bookId: form.bookId.trim(),
        reason: form.reason,
        description: form.description.trim(),
      })
      setSubmitted(true)
      setForm(emptyForm)
      toast.success('Report submitted. Thank you!')
    } catch (err) {
      setError(err.message || 'Report failed')
      toast.error(err.message || 'Report failed')
    } finally {
      setLoading(false)
    }
  }

  if (submitted) {
    return (
      <div className="container-page py-12">
        <div className="max-w-md mx-auto text-center py-20">
          <div className="w-16 h-16 bg-forest/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg
              className="w-8 h-8 text-forest"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>
          <h2 className="font-serif font-bold text-2xl text-charcoal mb-2">
            Report Submitted
          </h2>
          <p className="text-charcoal/60">
            Thank you for helping keep SwapShelf safe.
          </p>
          <Button
            variant="outline"
            onClick={() => setSubmitted(false)}
            className="mt-6"
          >
            Submit another report
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="container-page py-8">
      <div className="max-w-md mx-auto">
        <h2 className="font-serif font-bold text-2xl text-charcoal mb-2">
          Submit a Report
        </h2>
        <p className="text-charcoal/50 text-sm mb-8">
          Tell us about a listing or user that breaks the rules. You can find the
          book ID on the listing page.
        </p>

        <Card className="p-6">
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {error && (
              <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-100">
                {error}
              </div>
            )}

            <Input
              label="Book ID"
              placeholder="e.g. B002"
              value={form.bookId}
              onChange={handleChange('bookId')}
              required
            />

            <div>
              <label className="block text-sm font-medium text-charcoal mb-1.5">
                Reason
              </label>
              <select
                value={form.reason}
                onChange={handleChange('reason')}
                className="w-full rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                required
              >
                <option value="">Select a reason</option>
                {REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-charcoal mb-1.5">
                Description (optional)
              </label>
              <textarea
                placeholder="Tell us more about the issue..."
                value={form.description}
                onChange={handleChange('description')}
                className="w-full rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                rows={4}
              />
            </div>

            <Button
              variant="primary"
              type="submit"
              loading={loading}
              disabled={loading}
              className="w-full"
            >
              Submit Report
            </Button>
          </form>
        </Card>
      </div>
    </div>
  )
}

export default Report
