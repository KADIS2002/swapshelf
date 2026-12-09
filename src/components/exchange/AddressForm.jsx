import { useEffect, useState } from 'react'
import { Lock, MapPin, Truck } from 'lucide-react'
import { saveMyExchangeAddress } from '../../api/endpoints'
import { useToast } from '../common/Toast'
import Button from '../common/Button'
import Input from '../common/Input'

const emptyForm = {
  fullName: '',
  phone: '',
  pickupAddressLine1: '',
  pickupAddressLine2: '',
  pickupCity: '',
  pickupDistrict: '',
  pickupState: '',
  pickupPincode: '',
  sameAsPickup: true,
  deliveryAddressLine1: '',
  deliveryAddressLine2: '',
  deliveryCity: '',
  deliveryDistrict: '',
  deliveryState: '',
  deliveryPincode: '',
}

const fromAddress = (address) => {
  if (!address) return emptyForm
  return {
    fullName: address.FullName || '',
    phone: address.Phone || '',
    pickupAddressLine1: address.PickupAddressLine1 || '',
    pickupAddressLine2: address.PickupAddressLine2 || '',
    pickupCity: address.PickupCity || '',
    pickupDistrict: address.PickupDistrict || '',
    pickupState: address.PickupState || '',
    pickupPincode: address.PickupPincode || '',
    sameAsPickup: true,
    deliveryAddressLine1: address.DeliveryAddressLine1 || '',
    deliveryAddressLine2: address.DeliveryAddressLine2 || '',
    deliveryCity: address.DeliveryCity || '',
    deliveryDistrict: address.DeliveryDistrict || '',
    deliveryState: address.DeliveryState || '',
    deliveryPincode: address.DeliveryPincode || '',
  }
}

const Field = ({ label, children }) => (
  <label className="block">
    <span className="block text-xs font-medium text-charcoal/70 mb-1">
      {label}
    </span>
    {children}
  </label>
)

const AddressForm = ({ token, exchangeId, initial, locked, onSaved }) => {
  const [form, setForm] = useState(() => fromAddress(initial))
  const [saving, setSaving] = useState(false)
  const toast = useToast()

  useEffect(() => {
    setForm(fromAddress(initial))
  }, [initial])

  const set = (key) => (event) => {
    const value =
      event.target.type === 'checkbox' ? event.target.checked : event.target.value
    setForm((current) => ({ ...current, [key]: value }))
  }

  const validate = () => {
    if (!form.fullName.trim()) return 'Enter the full name for pickup and delivery'
    if (!/^[6-9]\d{9}$/.test(form.phone.replace(/[^\d]/g, '').slice(-10))) {
      return 'Enter a valid 10-digit mobile number'
    }
    if (!form.pickupAddressLine1.trim()) return 'Enter the pickup address'
    if (!form.pickupCity.trim()) return 'Enter the pickup city'
    if (!form.pickupDistrict.trim()) return 'Enter the pickup district'
    if (!form.pickupState.trim()) return 'Enter the pickup state'
    if (!/^\d{4,10}$/.test(form.pickupPincode.trim())) {
      return 'Pickup PIN code must be numeric'
    }
    if (!form.sameAsPickup) {
      if (!form.deliveryAddressLine1.trim()) return 'Enter the delivery address'
      if (!form.deliveryCity.trim()) return 'Enter the delivery city'
      if (!form.deliveryDistrict.trim()) return 'Enter the delivery district'
      if (!form.deliveryState.trim()) return 'Enter the delivery state'
      if (!/^\d{4,10}$/.test(form.deliveryPincode.trim())) {
        return 'Delivery PIN code must be numeric'
      }
    }
    return ''
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const problem = validate()
    if (problem) {
      toast.error(problem)
      return
    }

    setSaving(true)
    try {
      const saved = await saveMyExchangeAddress({
        token,
        exchangeId,
        ...form,
      })
      toast.success('Private address saved')
      if (onSaved) onSaved(saved)
    } catch (err) {
      toast.error(err.message || 'Could not save address')
    } finally {
      setSaving(false)
    }
  }

  if (locked) {
    const a = initial || {}
    return (
      <div className="rounded-2xl border border-charcoal/10 bg-cream/60 p-4">
        <p className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal">
          <Lock className="w-4 h-4 text-charcoal/50" /> Address locked
        </p>
        <p className="text-xs text-charcoal/55 mt-1">
          Your courier has been booked. Contact SwapShelf support if these
          details need correcting.
        </p>
        <div className="mt-3 text-sm text-charcoal/75 space-y-0.5">
          <p className="font-medium">{a.FullName}</p>
          <p>{a.Phone}</p>
          <p>
            {[a.PickupAddressLine1, a.PickupAddressLine2, a.PickupCity,
              a.PickupDistrict, a.PickupState, a.PickupPincode]
              .filter(Boolean)
              .join(', ')}
          </p>
        </div>
        <p className="mt-2 text-[11px] text-charcoal/40">
          Only SwapShelf administrators can see this. The other reader never
          sees your address.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="rounded-2xl bg-sage/40 border border-forest/10 p-3 text-xs text-charcoal/65">
        These details are private. They are used only for the SwapShelf courier
        and are never shown to the other reader, in listings or in chat.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          label="Full name"
          value={form.fullName}
          onChange={set('fullName')}
          placeholder="Name on the courier label"
          required
        />
        <Input
          label="Mobile number"
          value={form.phone}
          onChange={set('phone')}
          placeholder="10-digit mobile"
          inputMode="tel"
          required
        />
      </div>

      <div>
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-charcoal mb-2">
          <MapPin className="w-4 h-4 text-forest" /> Pickup address
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <Input
              label="Address line 1"
              value={form.pickupAddressLine1}
              onChange={set('pickupAddressLine1')}
              required
            />
          </div>
          <div className="sm:col-span-2">
            <Input
              label="Address line 2 (optional)"
              value={form.pickupAddressLine2}
              onChange={set('pickupAddressLine2')}
            />
          </div>
          <Input
            label="City"
            value={form.pickupCity}
            onChange={set('pickupCity')}
            required
          />
          <Input
            label="District"
            value={form.pickupDistrict}
            onChange={set('pickupDistrict')}
            required
          />
          <Input
            label="State"
            value={form.pickupState}
            onChange={set('pickupState')}
            required
          />
          <Input
            label="PIN code"
            value={form.pickupPincode}
            onChange={set('pickupPincode')}
            inputMode="numeric"
            required
          />
        </div>
      </div>

      <label className="flex items-start gap-2 rounded-xl border border-charcoal/10 p-3 cursor-pointer">
        <input
          type="checkbox"
          checked={form.sameAsPickup}
          onChange={set('sameAsPickup')}
          className="mt-0.5 w-4 h-4 accent-forest"
        />
        <span>
          <span className="block text-sm font-medium text-charcoal">
            Delivery address is the same as pickup
          </span>
          <span className="block text-xs text-charcoal/50">
            Uncheck to send your exchanged book to a different address.
          </span>
        </span>
      </label>

      {!form.sameAsPickup && (
        <div>
          <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-charcoal mb-2">
            <Truck className="w-4 h-4 text-forest" /> Delivery address
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <Field label="Address line 1">
                <Input
                  value={form.deliveryAddressLine1}
                  onChange={set('deliveryAddressLine1')}
                  required
                />
              </Field>
            </div>
            <div className="sm:col-span-2">
              <Field label="Address line 2 (optional)">
                <Input
                  value={form.deliveryAddressLine2}
                  onChange={set('deliveryAddressLine2')}
                />
              </Field>
            </div>
            <Field label="City">
              <Input
                value={form.deliveryCity}
                onChange={set('deliveryCity')}
                required
              />
            </Field>
            <Field label="District">
              <Input
                value={form.deliveryDistrict}
                onChange={set('deliveryDistrict')}
                required
              />
            </Field>
            <Field label="State">
              <Input
                value={form.deliveryState}
                onChange={set('deliveryState')}
                required
              />
            </Field>
            <Field label="PIN code">
              <Input
                value={form.deliveryPincode}
                onChange={set('deliveryPincode')}
                inputMode="numeric"
                required
              />
            </Field>
          </div>
        </div>
      )}

      <Button type="submit" loading={saving} disabled={saving}>
        {initial ? 'Update private address' : 'Save private address'}
      </Button>
    </form>
  )
}

export default AddressForm
