import type { AppProps } from 'next/app'
import { useEffect, useState, createContext, useContext, useRef } from 'react'
import { supabase, type Profile } from '@/lib/supabase'
import { Toaster } from 'react-hot-toast'
import '@/styles/globals.css'

type AuthContextType = {
  user: any
  profile: Profile | null
  loading: boolean
  signOut: () => void
  refreshProfile: () => void
}

export const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  loading: true,
  signOut: () => {},
  refreshProfile: () => {},
})

export const useAuth = () => useContext(AuthContext)

export default function App({ Component, pageProps }: AppProps) {
  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const fetchingFor = useRef<string | null>(null)

  const fetchProfile = async (userId: string) => {
    // De-dupe concurrent fetches for the same user.
    if (fetchingFor.current === userId) return
    fetchingFor.current = userId
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()
      if (error) {
        // Profile row may not exist yet (signup trigger race). Will retry on next auth change.
        console.warn('fetchProfile error:', error.message)
        return
      }
      if (data) setProfile(data)
    } finally {
      fetchingFor.current = null
    }
  }

  const refreshProfile = () => {
    if (user) fetchProfile(user.id)
  }

  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return
      setUser(session?.user ?? null)
      if (session?.user) fetchProfile(session.user.id)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return
      setUser(session?.user ?? null)
      if (session?.user) fetchProfile(session.user.id)
      else setProfile(null)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Update last_active periodically (skip in dev to avoid hammering DB).
  useEffect(() => {
    if (!user) return
    if (process.env.NODE_ENV !== 'production') return
    const update = () => {
      supabase
        .from('profiles')
        .update({ last_active: new Date().toISOString() })
        .eq('id', user.id)
        .then(({ error }) => {
          if (error) console.warn('last_active update failed:', error.message)
        })
    }
    update()
    const interval = setInterval(update, 5 * 60 * 1000)
    return () => clearInterval(interval)
  }, [user])

  const signOut = async () => {
    await supabase.auth.signOut()
    setUser(null)
    setProfile(null)
  }

  return (
    <AuthContext.Provider value={{ user, profile, loading, signOut, refreshProfile }}>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#1a1a2e',
            color: '#e2e8f0',
            border: '1px solid #2a2a4a',
            fontFamily: 'Inter, sans-serif',
          },
        }}
      />
      <Component {...pageProps} />
    </AuthContext.Provider>
  )
}
