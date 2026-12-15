import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { registerUser } from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Input from '../components/common/Input'
import Button from '../components/common/Button'
import { ArrowRight } from 'lucide-react'
import SwapShelfLogo from '../components/common/SwapShelfLogo'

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
          <Link to="/" className="inline-flex justify-center mb-4" aria-label="SwapShelf home">
            <SwapShelfLogo />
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
