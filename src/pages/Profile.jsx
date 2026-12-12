import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getUserProfile, updateUserProfile } from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Input from '../components/common/Input'
import Button from '../components/common/Button'
import { Save, User as UserIcon } from 'lucide-react'
import { toObject } from '../utils/normalize'

const Toast = useToast

const Profile = () => {
  const { userToken, user, logoutUser, updateUser } = useAuth()
  const [profile, setProfile] = useState(null)
  const [form, setForm] = useState({
    name: '',
    phone: '',
    district: '',
    currentPassword: '',
    newPassword: '',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const toast = Toast()

  useEffect(() => {
    loadProfile()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userToken])

  const loadProfile = async () => {
    setLoading(true)
    try {
      const res = await getUserProfile(userToken)
      const data = toObject(res)
      setProfile(data)
      setForm((current) => ({
        ...current,
        name: data.Name || '',
        phone: data.Phone || '',
        district: data.District || '',
        currentPassword: '',
        newPassword: '',
      }))
    } catch (err) {
      toast.error(err.message || 'Failed to load profile')
    } finally {
      setLoading(false)
    }
  }

  const handleChange = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }))
    setError('')
    setSuccess('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSuccess('')

    if (!form.name.trim()) {
      setError('Name is required')
      return
    }

    if (form.newPassword && !form.currentPassword) {
      setError('Enter your current password to set a new one')
      return
    }

    if (form.newPassword && form.newPassword.length < 6) {
      setError('New password must be at least 6 characters')
      return
    }

    setSaving(true)
    try {
      const res = await updateUserProfile({
        token: userToken,
        name: form.name.trim(),
        phone: form.phone.trim(),
        district: form.district.trim(),
        ...(form.currentPassword && { currentPassword: form.currentPassword }),
        ...(form.newPassword && { newPassword: form.newPassword }),
      })

      const returned = toObject(res)
      const updatedProfile = returned.UserID
        ? returned
        : returned.user && returned.user.UserID
          ? returned.user
          : {}

      const merged = {
        ...(profile || {}),
        ...updatedProfile,
        Name: form.name.trim(),
        Phone: form.phone.trim(),
        District: form.district.trim(),
      }

      setProfile(merged)
      updateUser(merged)
      setForm((current) => ({
        ...current,
        currentPassword: '',
        newPassword: '',
      }))
      setSuccess('Profile updated successfully!')
      toast.success('Profile updated')
    } catch (err) {
      setError(err.message || 'Update failed')
      toast.error(err.message || 'Update failed')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="container-page py-12">
        <div className="flex justify-center py-20">
          <div className="animate-pulse bg-sage rounded-xl h-64 w-full" />
        </div>
      </div>
    )
  }

  return (
    <div className="container-page py-8">
      <nav className="mb-8 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h2 className="font-serif font-medium tracking-tight text-forest text-3xl">
            My Profile
          </h2>
          <p className="text-charcoal/50 text-sm">Manage your account details</p>
        </div>
        <Button variant="outline" onClick={() => logoutUser()}>
          Logout
        </Button>
      </nav>

      {error && (
        <div className="mb-6 p-3 rounded-xl bg-red-50 text-red-700 text-sm border border-red-100">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-6 p-3 rounded-xl bg-forest/10 text-forest/90 text-sm border border-forest/20">
          {success}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2">
          <Card>
            <div className="p-6 border-b border-charcoal/5">
              <h3 className="font-serif font-semibold text-lg text-charcoal">
                Account Information
              </h3>
            </div>
            <div className="p-6">
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Input
                    label="Full Name"
                    value={form.name}
                    onChange={handleChange('name')}
                    required
                  />
                  <Input
                    label="Email"
                    type="email"
                    value={profile?.Email || user?.Email || ''}
                    onChange={() => {}}
                    disabled
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <Input
                    label="Phone"
                    placeholder="9876543210"
                    value={form.phone}
                    onChange={handleChange('phone')}
                  />
                  <Input
                    label="District"
                    placeholder="Kozhikode"
                    value={form.district}
                    onChange={handleChange('district')}
                  />
                </div>
                <div className="pt-4 border-t border-charcoal/5">
                  <h4 className="font-medium text-charcoal mb-4">
                    Change Password
                  </h4>
                  <Input
                    label="Current Password"
                    type="password"
                    autoComplete="current-password"
                    value={form.currentPassword}
                    onChange={handleChange('currentPassword')}
                  />
                  <Input
                    label="New Password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Leave blank to keep current password"
                    value={form.newPassword}
                    onChange={handleChange('newPassword')}
                  />
                </div>
                <Button
                  variant="primary"
                  type="submit"
                  loading={saving}
                  disabled={saving}
                  className="w-full"
                >
                  <Save className="w-4 h-4 mr-2" /> Save Changes
                </Button>
              </form>
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6 text-center">
            <div className="w-16 h-16 bg-sage rounded-full flex items-center justify-center mx-auto mb-4">
              <UserIcon className="w-8 h-8 text-forest" />
            </div>
            <h3 className="font-serif font-semibold text-charcoal">
              {profile?.Name || form.name || 'User'}
            </h3>
            <p className="text-charcoal/60 text-sm">
              {profile?.Email || user?.Email || ''}
            </p>
            <p className="text-sm text-charcoal/50 mt-2">
              Member since {profile?.JoinedDate || '—'}
            </p>
          </Card>

          <Card className="p-6">
            <h3 className="font-serif font-semibold text-lg text-charcoal mb-4">
              Account Status
            </h3>
            <div className="flex items-center gap-3">
              <span className="w-2 h-2 rounded-full bg-forest" />
              <span className="text-forest font-medium text-sm">
                {profile?.Status || 'Active'}
              </span>
            </div>
            <Link
              to="/report"
              className="mt-5 inline-block text-sm text-forest hover:underline font-medium"
            >
              Report a listing or user
            </Link>
          </Card>
        </div>
      </div>
    </div>
  )
}

export default Profile

