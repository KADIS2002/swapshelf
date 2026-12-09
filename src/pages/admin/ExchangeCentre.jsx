import { useState, useEffect } from 'react'
import { Building2, Save } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { adminSetExchangeCentre, getExchangeCentre } from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import Input from '../../components/common/Input'

const AdminExchangeCentre = () => {
  const { adminToken } = useAuth()
  const [form, setForm] = useState({
    centreName: '',
    centreAddress: '',
    centrePhone: '',
    centreHours: '',
    centreContact: '',
  })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const toast = useToast()

  useEffect(() => {
    const load = async () => {
      try {
        const res = await getExchangeCentre(adminToken)
        if (res) {
          setForm({
            centreName: res.name || '',
            centreAddress: res.address || '',
            centrePhone: res.phone || '',
            centreHours: res.hours || '',
            centreContact: res.contact || '',
          })
        }
      } catch {
        // Non-blocking: centre may not be configured yet.
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [adminToken])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.centreName.trim()) {
      toast.error('Centre name is required')
      return
    }
    setSaving(true)
    try {
      await adminSetExchangeCentre({ token: adminToken, ...form })
      toast.success('Exchange centre details saved')
    } catch (err) {
      toast.error(err.message || 'Could not save centre details')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="mb-8">
        <h2 className="font-serif font-bold text-2xl text-charcoal flex items-center gap-2">
          <Building2 className="w-6 h-6 text-forest" /> Exchange Centre
        </h2>
        <p className="text-charcoal/50 text-sm">
          The SwapShelf collection and dispatch centre shown to users on
          approved exchanges.
        </p>
      </div>

      <Card className="p-6 max-w-2xl">
        <div className="rounded-2xl bg-sage/40 border border-forest/10 p-4 text-sm text-charcoal/65 mb-6">
          These details are stored in Apps Script Script Properties (not
          hardcoded). Users see them on their exchange details so they know
          where couriers are taking their books. Users still never arrange
          courier bookings themselves.
        </div>

        {loading ? (
          <p className="text-sm text-charcoal/50">Loading current settings…</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Centre name"
              value={form.centreName}
              onChange={(e) =>
                setForm({ ...form, centreName: e.target.value })
              }
              placeholder="SwapShelf Exchange Centre"
              required
            />
            <div>
              <label className="block text-sm font-medium text-charcoal mb-1.5">
                Centre address
              </label>
              <textarea
                value={form.centreAddress}
                onChange={(e) =>
                  setForm({ ...form, centreAddress: e.target.value })
                }
                rows={3}
                className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                placeholder="Full postal address"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Phone"
                value={form.centrePhone}
                onChange={(e) =>
                  setForm({ ...form, centrePhone: e.target.value })
                }
                placeholder="Contact number"
              />
              <Input
                label="Operating hours"
                value={form.centreHours}
                onChange={(e) =>
                  setForm({ ...form, centreHours: e.target.value })
                }
                placeholder="Mon-Sat 10:00-17:00"
              />
            </div>
            <Input
              label="Support contact"
              value={form.centreContact}
              onChange={(e) =>
                setForm({ ...form, centreContact: e.target.value })
              }
              placeholder="support@swapshelf.example / admin name"
            />
            <Button type="submit" loading={saving} disabled={saving}>
              <Save className="w-4 h-4 mr-2" /> Save centre details
            </Button>
          </form>
        )}
      </Card>
    </div>
  )
}

export default AdminExchangeCentre
