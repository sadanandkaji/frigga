import { createContext, useEffect, useState } from 'react'
import client, { tokenStore, setUnauthorizedHandler } from '../api/client'

const AuthContext = createContext()

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setUnauthorizedHandler(() => {
      tokenStore.clear()
      setUser(null)
    })
  }, [])

  useEffect(() => {
    const token = tokenStore.get()
    let mounted = true

    const fetchUser = async () => {
      if (token) {
        try {
          const res = await client.get('/auth/me')
          if (mounted) setUser(res.data.user)
        } catch {
          if (mounted) {
            tokenStore.clear()
            setUser(null)
          }
        }
      }
      if (mounted) setLoading(false)
    }

    fetchUser()

    return () => {
      mounted = false
    }
  }, [])

  const login = async (email, password) => {
    const res = await client.post('/auth/login', { email, password })
    tokenStore.set(res.data.token)
    setUser(res.data.user)
  }

  const register = async (username, email, password) => {
    const res = await client.post('/auth/register', {
      username,
      email,
      password,
    })
    tokenStore.set(res.data.token)
    setUser(res.data.user)
  }

  const logout = () => {
    tokenStore.clear()
    setUser(null)
  }

  const value = { user, loading, login, register, logout }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export default AuthContext