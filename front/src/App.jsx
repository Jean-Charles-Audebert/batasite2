import { useState } from 'react'
import { LoginPage } from './pages/LoginPage'
import { PublicPage } from './pages/PublicPage'
import { DashboardPage } from './pages/DashboardPage'
import { SetPasswordPage } from './pages/SetPasswordPage'
import { useAuth } from './hooks/useAuth'
import { authService } from './services/api'
import './App.css'

// Vue de départ selon l'URL : lien de mot de passe (?token=), session expirée (?login), session ouverte
const initialView = (hasToken) => {
  const params = new URLSearchParams(window.location.search)
  if (params.has('token')) return 'set-password'
  if (params.has('login')) return 'login'
  return hasToken ? 'dashboard' : 'public'
}

function App() {
  const { token, admin, setAuthData } = useAuth()
  const [view, setView] = useState(() => initialView(Boolean(token)))

  const handleLogin = (newToken, newAdmin) => {
    setAuthData(newToken, newAdmin)
    window.history.replaceState(null, '', '/')
    setView('dashboard')
  }

  const handleLogout = async () => {
    await authService.logout()
    setAuthData(null, null)
    setView('public')
  }

  return (
    <div className="app">
      {view === 'public' && <PublicPage />}
      {view === 'login' && <LoginPage onLogin={handleLogin} />}
      {view === 'set-password' && <SetPasswordPage setView={setView} />}
      {view === 'dashboard' && token && admin ? (
        <DashboardPage admin={admin} onLogout={handleLogout} />
      ) : null}

      {/* Bouton flottant d'accès à l'administration */}
      {view === 'public' && (
        <button
          type="button"
          className="admin-toggle"
          onClick={() => setView(token ? 'dashboard' : 'login')}
          aria-label={token ? 'Ouvrir le tableau de bord' : "Connexion à l'administration"}
        >
          {token ? 'Dashboard' : <span aria-hidden="true">🔐</span>}
        </button>
      )}
    </div>
  )
}

export default App
