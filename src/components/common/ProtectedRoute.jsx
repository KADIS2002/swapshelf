import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'

const ProtectedRoute = ({ role = 'user', children }) => {
  const { userToken, adminToken, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return null
  }

  const isAuthed = role === 'admin' ? !!adminToken : !!userToken

  if (!isAuthed) {
    if (role === 'admin') {
      return <Navigate to="/admin/login" replace />
    }

    const from = `${location.pathname}${location.search}`
    return <Navigate to="/login" replace state={{ from }} />
  }

  return children
}

export default ProtectedRoute
