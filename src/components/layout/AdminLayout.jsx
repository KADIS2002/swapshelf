import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import AdminSidebar from './AdminSidebar'

const AdminLayout = () => {
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024,
  )
  const location = useLocation()

  const isLogin = location.pathname === '/admin/login'

  return (
    <div className="min-h-screen bg-cream">
      {!isLogin && (
        <>
          <AdminSidebar
            collapsed={collapsed}
            onToggle={() => setCollapsed(!collapsed)}
          />
          <main
            className={`transition-all duration-300 ${
              collapsed ? 'ml-16' : 'ml-16 md:ml-64'
            }`}
          >
            <div className="container-page py-6">
              <Outlet />
            </div>
          </main>
        </>
      )}
      {isLogin && <Outlet />}
    </div>
  )
}

export default AdminLayout
