import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Input from '../../components/common/Input'
import Button from '../../components/common/Button'
import { ArrowLeft } from 'lucide-react'

const Toast = useToast

const AdminLogin = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const { loginAsAdmin } = useAuth()
  const toast = Toast()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await loginAsAdmin(email, password)
      toast.success('Admin access granted')
      navigate('/admin/dashboard')
    } catch (err) {
      setError(err.message || 'Admin login failed')
      toast.error(err.message || 'Admin login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-cream flex items-center justify-center px-4">
      <div className="max-w-md w-full">
        <div className="text-center mb-8">
          <Link to="/" className="flex items-center gap-2 justify-center mb-4 text-charcoal hover:text-forest transition-colors">
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Swapshelf</span>
          </Link>
          <h2 className="font-serif font-bold text-2xl text-charcoal mb-2">Admin Login</h2>
          <p className="text-charcoal/60 text-sm">Administrator access only</p>
        </div>

        <Card className="p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-100">
                {error}
              </div>
            )}
            <Input
              label="Admin Email"
              type="email"
              autoComplete="email"
              placeholder="admin@example.com"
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
              Sign in as Admin
            </Button>
          </form>
        </Card>
      </div>
    </div>
  )
}

export default AdminLogin
