import { useEffect } from 'react'
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import ProtectedRoute from '../components/common/ProtectedRoute'

// Pages
import Home from '../pages/Home'
import Login from '../pages/Login'
import Register from '../pages/Register'
import Books from '../pages/Books'
import BookDetail from '../pages/BookDetail'
import ExchangeOffer from '../pages/ExchangeOffer'
import AddBook from '../pages/AddBook'
import EditBook from '../pages/EditBook'
import Profile from '../pages/Profile'
import MyBooks from '../pages/MyBooks'
import Connections from '../pages/Connections'
import Notifications from '../pages/Notifications'
import Report from '../pages/Report'
import Wishlist from '../pages/Wishlist'
import AdminLogin from '../pages/admin/Login'
import AdminDashboard from '../pages/admin/Dashboard'
import AdminUsers from '../pages/admin/Users'
import AdminBooks from '../pages/admin/Books'
import AdminReports from '../pages/admin/Reports'
import AdminConnections from '../pages/admin/Connections'

// Layouts
import PublicLayout from '../components/layout/PublicLayout'
import UserLayout from '../components/layout/UserLayout'
import AdminLayout from '../components/layout/AdminLayout'

const ScrollToTop = () => {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname])

  return null
}

const AppRouter = () => {
  const { loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream">
        <div className="w-10 h-10 rounded-full border-4 border-sage border-t-forest animate-spin" />
      </div>
    )
  }

  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        {/* Public routes */}
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="books" element={<Books />} />
          <Route path="books/:id" element={<BookDetail />} />
          <Route path="wishlist" element={<ProtectedRoute role="user"><Wishlist /></ProtectedRoute>} />
          <Route path="exchange-offer/:id" element={<ProtectedRoute role="user"><ExchangeOffer /></ProtectedRoute>} />
        </Route>

        {/* User-protected routes */}
        <Route element={<ProtectedRoute role="user"><UserLayout /></ProtectedRoute>}>
          <Route path="profile" element={<Profile />} />
          <Route path="my-books" element={<MyBooks />} />
          <Route path="connections" element={<Connections />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="report" element={<Report />} />
          <Route path="add-book" element={<AddBook />} />
          <Route path="edit-book/:id" element={<EditBook />} />
        </Route>

        {/* Admin routes */}
        <Route path="admin" element={<AdminLayout />}>
          <Route path="login" element={<AdminLogin />} />
          <Route element={<ProtectedRoute role="admin"><Outlet /></ProtectedRoute>}>
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="books" element={<AdminBooks />} />
            <Route path="reports" element={<AdminReports />} />
            <Route path="connections" element={<AdminConnections />} />
          </Route>
        </Route>

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default AppRouter
