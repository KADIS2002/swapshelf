import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { getAllOrders, updateOrderStatus } from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Skeleton from '../../components/common/Skeleton'
import EmptyState from '../../components/common/EmptyState'
import StatusBadge from '../../components/common/StatusBadge'
import { toList } from '../../utils/normalize'

const Toast = useToast

const ORDER_STATUSES = ['All', 'Pending', 'Confirmed', 'Completed', 'Cancelled']

const NEXT_STATUSES = {
  Pending: ['Pending', 'Confirmed', 'Cancelled'],
  Confirmed: ['Confirmed', 'Completed', 'Cancelled'],
  Completed: ['Completed'],
  Cancelled: ['Cancelled'],
}

const AdminOrders = () => {
  const { adminToken } = useAuth()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('All')
  const [busyId, setBusyId] = useState(null)
  const toast = Toast()

  useEffect(() => {
    loadOrders()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken])

  const loadOrders = async () => {
    setLoading(true)
    try {
      const res = await getAllOrders(adminToken)
      setOrders(toList(res, ['orders']))
    } catch (err) {
      toast.error(err.message || 'Failed to load orders')
    } finally {
      setLoading(false)
    }
  }

  const handleStatusChange = async (orderId, currentStatus, newStatus) => {
    if (newStatus === currentStatus) return

    if (
      newStatus === 'Cancelled' &&
      !window.confirm('Cancel this order? This cannot be undone.')
    ) {
      return
    }

    setBusyId(orderId)
    try {
      await updateOrderStatus({
        token: adminToken,
        orderId,
        status: newStatus,
      })
      toast.success(`Order marked ${newStatus.toLowerCase()}`)
      setOrders((current) =>
        current.map((order) =>
          order.OrderID === orderId
            ? { ...order, OrderStatus: newStatus }
            : order,
        ),
      )
    } catch (err) {
      toast.error(err.message || 'Status update failed')
    } finally {
      setBusyId(null)
    }
  }

  const filtered =
    statusFilter === 'All'
      ? orders
      : orders.filter((order) => order.OrderStatus === statusFilter)

  if (loading) {
    return (
      <div>
        <h2 className="font-serif font-bold text-2xl text-charcoal mb-8">
          All Orders
        </h2>
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="w-full h-24" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h2 className="font-serif font-bold text-2xl text-charcoal">
            All Orders
          </h2>
          <p className="text-charcoal/50 text-sm">Manage order statuses</p>
        </div>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-forest"
        >
          {ORDER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status === 'All' ? 'All Orders' : status}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          type="orders"
          title="No orders found"
          message="No orders match this status."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((order) => {
            const options =
              NEXT_STATUSES[order.OrderStatus] || [order.OrderStatus]
            const busy = busyId === order.OrderID

            return (
              <Card key={order.OrderID} className="p-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-charcoal">
                      {order.BookTitle || 'Book'}
                    </h3>
                    <p className="text-sm text-charcoal/60">
                      {order.BuyerName || 'Buyer'} →{' '}
                      {order.SellerName || 'Seller'}
                    </p>
                    <p className="text-sm text-charcoal/50">
                      Order #{order.OrderID}
                      {order.Date ? ` • ${order.Date}` : ''}
                      {order.PaymentStatus
                        ? ` • ${order.PaymentStatus}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center items-end gap-3">
                    <span className="text-forest font-semibold text-lg">
                      ₹{Number(order.Amount) || 0}
                    </span>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={order.OrderStatus} />
                      <select
                        value={order.OrderStatus}
                        disabled={
                          busy ||
                          (options.length === 1 &&
                            options[0] === order.OrderStatus)
                        }
                        onChange={(event) =>
                          handleStatusChange(
                            order.OrderID,
                            order.OrderStatus,
                            event.target.value,
                          )
                        }
                        className="rounded-xl border border-charcoal/10 bg-cream text-charcoal px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest disabled:opacity-50"
                      >
                        {options.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default AdminOrders
