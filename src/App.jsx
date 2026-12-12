import { Toaster } from 'sonner'
import { AuthProvider } from './contexts/AuthContext'
import { NotificationProvider } from './contexts/NotificationContext'
import { WishlistProvider } from './contexts/WishlistContext'
import AppRouter from './routes/AppRouter'

function App() {
  return (
    <AuthProvider>
      <NotificationProvider>
        <WishlistProvider>
          <div className="min-h-svh flex flex-col">
            <AppRouter />
            <Toaster position="top-right" richColors closeButton className="px-4" />
          </div>
        </WishlistProvider>
      </NotificationProvider>
    </AuthProvider>
  )
}

export default App
