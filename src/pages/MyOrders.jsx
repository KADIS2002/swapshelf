import { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { getMyOrders, cancelOrder } from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Skeleton from '../components/common/Skeleton'
import EmptyState from '../components/common/EmptyState'
import Button from '../components/common/Button'
import StatusBadge from '../components/common/StatusBadge'
import { toList } from '../utils/normalize'

const Toast = useToast

const MyOrders = () => {
  const { userToken } = useAuth()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [cancellingId, setCancellingId] = useState(null)
  const toast = Toast()

  useEffect(() => {
    loadOrders()
  }, [userToken])

  const loadOrders = async () => {
    setLoading(true)
    try {
      const res = await getMyOrders(userToken)
      setOrders(toList(res, ['orders']))
    } catch (err) {
      toast.error(err.message || 'Failed to load orders')
    } finally {
      setLoading(false)
    }
  }

  const handleCancel = async (orderId) => {
    if (!window.confirm('Cancel this order?')) return

    setCancellingId(orderId)
    try {
      await cancelOrder({ token: userToken, orderId })
      toast.success('Order cancelled')
      setOrders((current) =>
        current.map((order) =>
          order.OrderID === orderId
            ? { ...order, OrderStatus: 'Cancelled' }
            : order,
        ),
      )
    } catch (err) {
      toast.error(err.message || 'Cancel failed')
    } finally {
      setCancellingId(null)
    }
  }

  if (loading) {
    return (
      <div className="container-page py-12">
        <div className="flex flex-col gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="w-full h-24" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="container-page py-8">
      <h2 className="font-serif font-bold text-2xl text-charcoal mb-8">
        My Orders
      </h2>

      {orders.length === 0 ? (
        <EmptyState
          type="orders"
          title="No orders yet"
          message="Your purchased and sold books will appear here."
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Card key={order.OrderID} className="p-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="font-semibold text-charcoal">
                    {order.BookTitle || 'Book'}
                  </h3>
                  <p className="text-sm text-charcoal/60">
                    {order.MyRole === 'Buyer'
                      ? `Buying from ${order.SellerName || 'Seller'}`
                      : `Selling to ${order.BuyerName || 'Buyer'}`}
                  </p>
                  <p className="text-xs text-charcoal/45 mt-1">
                    Order #{order.OrderID}
                    {order.Date ? ` • ${order.Date}` : ''}
                    {order.PaymentStatus ? ` • ${order.PaymentStatus}` : ''}
                  </p>
                  {order.CounterpartName && (
                    <p className="text-xs text-charcoal/50 mt-1">
                      Contact: {order.CounterpartName}
                      {order.CounterpartPhone
                        ? ` • ${order.CounterpartPhone}`
                        : ''}
                    </p>
                  )}
                </div>

                <div className="flex flex-col md:flex-row items-end gap-3">
                  <span className="text-forest font-semibold text-lg">
                    ₹{Number(order.Amount) || 0}
                  </span>
                  <StatusBadge status={order.OrderStatus} />
                  {order.OrderStatus === 'Pending' && (
                    <Button
                      variant="outline"
                      size="sm"
                      loading={cancellingId === order.OrderID}
                      disabled={cancellingId === order.OrderID}
                      onClick={() => handleCancel(order.OrderID)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

export default MyOrders
