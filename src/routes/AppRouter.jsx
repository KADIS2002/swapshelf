import { Suspense, lazy, useEffect } from 'react'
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

// Layouts
const PublicLayout = lazy(() => import('../components/layout/PublicLayout'))
const UserLayout = lazy(() => import('../components/layout/UserLayout'))
const AdminLayout = lazy(() => import('../components/layout/AdminLayout'))

// Pages (lazy-loaded to reduce initial bundle / speed up first paint)
const Home = lazy(() => import('../pages/Home'))
const Login = lazy(() => import('../pages/Login'))
const Register = lazy(() => import('../pages/Register'))
const Books = lazy(() => import('../pages/Books'))
const BookDetail = lazy(() => import('../pages/BookDetail'))
const ExchangeOffer = lazy(() => import('../pages/ExchangeOffer'))
const AddBook = lazy(() => import('../pages/AddBook'))
const EditBook = lazy(() => import('../pages/EditBook'))
const Profile = lazy(() => import('../pages/Profile'))
const MyBooks = lazy(() => import('../pages/MyBooks'))
const Connections = lazy(() => import('../pages/Connections'))
const Notifications = lazy(() => import('../pages/Notifications'))
const Report = lazy(() => import('../pages/Report'))
const Wishlist = lazy(() => import('../pages/Wishlist'))
const AdminLogin = lazy(() => import('../pages/admin/Login'))
const AdminDashboard = lazy(() => import('../pages/admin/Dashboard'))
const AdminUsers = lazy(() => import('../pages/admin/Users'))
const AdminBooks = lazy(() => import('../pages/admin/Books'))
const AdminReports = lazy(() => import('../pages/admin/Reports'))
const AdminConnections = lazy(() => import('../pages/admin/Connections'))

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
      <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-cream"><div className="w-10 h-10 rounded-full border-4 border-sage border-t-forest animate-spin" /></div>}>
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
      </Suspense>
    </BrowserRouter>
  )
}

export default AppRouter
