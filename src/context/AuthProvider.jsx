import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { AuthContext } from './authContext'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const checkedSession = useRef(false)
  useEffect(() => {
    if (checkedSession.current) return
    checkedSession.current = true
    api.me().then(({ user: current }) => setUser(current)).catch(() => setUser(null)).finally(() => setLoading(false))
  }, [])
  const value = useMemo(() => ({
    user, loading,
    async login(credentials) { const result = await api.login(credentials); setUser(result.user); return result.user },
    async register(details) { const result = await api.register(details); setUser(result.user); return result.user },
    async logout() { try { await api.logout() } finally { setUser(null) } },
  }), [user, loading])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
