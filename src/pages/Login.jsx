import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Input from '../components/common/Input'
import Button from '../components/common/Button'
import { ArrowRight } from 'lucide-react'
import SwapShelfLogo from '../components/common/SwapShelfLogo'

const Toast = useToast

const Login = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const { loginAsUser } = useAuth()
  const toast = Toast()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await loginAsUser(email, password)
      toast.success('Welcome back!')
      navigate(location.state?.from || '/books', { replace: true })
    } catch (err) {
      setError(err.message || 'Login failed')
      toast.error(err.message || 'Login failed')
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
          <h2 className="font-serif font-semibold text-2xl text-charcoal mb-2">Welcome back</h2>
          <p className="text-charcoal/60 text-sm">Sign in to your account</p>
        </div>

        <Card className="p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-100">
                {error}
              </div>
            )}
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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
              Sign in <ArrowRight className="w-4 h-4" />
            </Button>
          </form>
        </Card>

        <p className="text-center text-charcoal/60 text-sm mt-6">
          Don't have an account?{' '}
          <Link to="/register" className="text-forest hover:underline font-medium">
            Create one
          </Link>
        </p>
      </div>
    </div>
  )
}

export default Login
