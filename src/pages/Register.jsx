import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { registerUser } from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Input from '../components/common/Input'
import Button from '../components/common/Button'
import { ArrowRight } from 'lucide-react'

const Toast = useToast

const Register = () => {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    district: '',
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const { loginAsUser } = useAuth()
  const toast = Toast()

  const handleChange = (key) => (e) => setForm({ ...form, [key]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await registerUser(form)
      // Auto login after registration
      await loginAsUser(form.email, form.password)
      toast.success('Account created successfully!')
      navigate('/books')
    } catch (err) {
      setError(err.message || 'Registration failed')
      toast.error(err.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="container-page py-12">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-8">
          <Link to="/" className="flex items-center gap-2 justify-center mb-4">
            <div className="w-8 h-8 bg-forest rounded-lg flex items-center justify-center">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 8.088 9.246 9.131 7.83 10.079a8.131 8.131 0 00-1.696 4.546A10.081 10.081 0 003 20.053c0 2.011.678 3.919 1.849 5.407a10.06 10.06 0 005.614 1.407c3.392 0 6.45-1.665 8.43-4.324a10.05 10.05 0 004.09-2.36c.396-.605.61-1.293.61-1.956v-1.593c0-2-1.094-3.816-2.73-5.06a10.06 10.06 0 00-5.023-2.472c-1.73-.756-3.465-1.01-5.202-.782C5.845 12.88 5 13.971 5 15.876v1.593c0 .663.214 1.351.61 1.956a10.05 10.05 0 004.09 2.36c1.342.473 2.727.71 4.123.71 2.061 0 4.028-.554 5.73-1.485a10.03 10.03 0 005.614-1.407c1.171-1.488 1.849-3.396 1.849-5.407v-1.593c0-1.904-.845-3.996-2.167-5.698" />
              </svg>
            </div>
            <span className="font-serif font-bold text-2xl text-charcoal">SwapShelf</span>
          </Link>
          <h2 className="font-serif font-semibold text-2xl text-charcoal mb-2">Create account</h2>
          <p className="text-charcoal/60 text-sm">Join Swapshelf today</p>
        </div>

        <Card className="p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-100">
                {error}
              </div>
            )}
            <Input
              label="Full Name"
              placeholder="Ravi Kumar"
              autoComplete="name"
              value={form.name}
              onChange={handleChange('name')}
              required
            />
            <Input
              label="Email"
              placeholder="you@example.com"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={handleChange('email')}
              required
            />
            <Input
              label="Phone"
              placeholder="9876543210"
              autoComplete="tel"
              value={form.phone}
              onChange={handleChange('phone')}
              required
            />
            <Input
              label="District"
              placeholder="Kozhikode"
              autoComplete="address-level2"
              value={form.district}
              onChange={handleChange('district')}
              required
            />
            <Input
              label="Password"
              type="password"
              placeholder="At least 6 characters"
              autoComplete="new-password"
              minLength={6}
              value={form.password}
              onChange={handleChange('password')}
              required
            />
            <Button
              variant="primary"
              size="lg"
              loading={loading}
              disabled={loading}
              type="submit"
              className="w-full"
            >
              Create Account <ArrowRight className="w-4 h-4" />
            </Button>
          </form>
        </Card>

        <p className="text-center text-charcoal/60 text-sm mt-6">
          Already have an account?{' '}
          <Link to="/login" className="text-forest hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}

export default Register
