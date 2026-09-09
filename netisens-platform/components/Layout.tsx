import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import { useAuth } from '@/pages/_app'
import { supabase, RANK_COLORS } from '@/lib/supabase'
import {
  Home, BookOpen, CheckSquare, Users, Trophy, Bell,
  MessageSquare, LogOut, Menu, X, ChevronRight,
  Zap, BookMarked, Shield
} from 'lucide-react'

type Props = { children: React.ReactNode; title?: string }

export default function Layout({ children, title = 'Dashboard' }: Props) {
  const { profile, loading, signOut } = useAuth()
  const router = useRouter()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)

  // Lock body scroll when mobile sidebar is open.
  useEffect(() => {
    if (sidebarOpen) {
      document.body.style.overflow = 'hidden'
      return () => { document.body.style.overflow = '' }
    }
  }, [sidebarOpen])

  useEffect(() => {
    if (loading) return
    if (!profile) { router.push('/'); return }

    // New instructors must set up their class first
    if (profile.role === 'instructor' && router.pathname !== '/setup-class') {
      supabase
        .from('classes')
        .select('id')
        .eq('instructor_id', profile.id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) { console.warn('class lookup failed:', error.message); return }
          if (!data) router.push('/setup-class')
        })
    }
  }, [profile, loading, router.pathname])

  // Fetch unread notifications + subscribe. Channel is keyed to profile.id so it's stable
  // across renders and only re-created on logout/login (not on every profile refresh).
  useEffect(() => {
    if (!profile) return
    const userId = profile.id
    let cancelled = false

    const fetchUnread = async () => {
      const { count, error } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('read', false)
      if (!cancelled && !error) setUnreadCount(count || 0)
    }
    fetchUnread()

    const sub = supabase
      .channel(`notifications-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        fetchUnread
      )
      .subscribe()

    return () => {
      cancelled = true
      supabase.removeChannel(sub)
    }
  }, [profile?.id])

  const navItems = profile?.role === 'instructor'
    ? [
        { href: '/dashboard', icon: Home, label: 'Dashboard' },
        { href: '/posts', icon: BookOpen, label: 'Posts & Feed' },
        { href: '/assignments', icon: CheckSquare, label: 'Assignments' },
        { href: '/students', icon: Users, label: 'Students' },
        { href: '/leaderboard', icon: Trophy, label: 'Leaderboard' },
        { href: '/instructor-hub', icon: Shield, label: 'Instructor Hub' },
        { href: '/messages', icon: MessageSquare, label: 'Messages' },
        { href: '/notifications', icon: Bell, label: 'Notifications' },
      ]
    : [
        { href: '/dashboard', icon: Home, label: 'Dashboard' },
        { href: '/posts', icon: BookOpen, label: 'Class Feed' },
        { href: '/assignments', icon: CheckSquare, label: 'Assignments' },
        { href: '/community', icon: Users, label: 'Community' },
        { href: '/leaderboard', icon: Trophy, label: 'Leaderboard' },
        { href: '/messages', icon: MessageSquare, label: 'Messages' },
        { href: '/notifications', icon: Bell, label: 'Notifications' },
        { href: '/resources', icon: BookMarked, label: 'Resources' },
        { href: '/switch-class', icon: ChevronRight, label: 'Switch Class' },
      ]

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface" role="status" aria-label="Loading">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
          <span className="text-slate-400 text-sm">Loading...</span>
        </div>
      </div>
    )
  }

  const Sidebar = () => {
    const rankColor = RANK_COLORS[profile?.rank_title || 'Novice'] || RANK_COLORS.Novice
    return (
      <div className="flex flex-col h-full">
        {/* Logo */}
        <div className="p-6 border-b border-border">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary-600 flex items-center justify-center flex-shrink-0">
              <span className="font-display font-bold text-white text-sm">N</span>
            </div>
            <div>
              <div className="font-display font-bold text-white text-sm">Netisens</div>
              <div className="text-xs text-slate-500">Learning Platform</div>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {navItems.map(({ href, icon: Icon, label }) => {
            const active = router.pathname === href
            const showBadge = href === '/notifications' && unreadCount > 0
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setSidebarOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-all ${
                  active
                    ? 'bg-primary-600/20 text-primary-400 font-medium'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon size={16} aria-hidden="true" />
                  {label}
                </div>
                {showBadge && (
                  <span
                    className="bg-primary-600 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center motion-reduce:animate-none"
                    style={{ animation: 'pulse-dot 2s ease-in-out infinite' }}
                    aria-label={`${unreadCount} unread notifications`}
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
                {active && <ChevronRight size={14} className="text-primary-400" aria-hidden="true" />}
              </Link>
            )
          })}
        </nav>

        {/* Profile */}
        <div className="p-4 border-t border-border">
          <Link
            href="/profile"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-3 p-2 rounded-lg hover:bg-white/5 transition-colors mb-2"
          >
            <div className="w-9 h-9 rounded-full bg-primary-700 flex items-center justify-center flex-shrink-0">
              <span className="text-sm font-medium text-white">
                {profile?.full_name?.charAt(0).toUpperCase()}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-white truncate">{profile?.full_name}</div>
              <div className="text-xs flex items-center gap-1">
                <Zap size={10} style={{ color: rankColor }} aria-hidden="true" />
                <span style={{ color: rankColor }}>{profile?.rank_title}</span>
                <span className="text-slate-600">·</span>
                <span className="text-slate-500">{profile?.points} pts</span>
              </div>
            </div>
          </Link>
          <button
            onClick={signOut}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-500 hover:text-red-400 hover:bg-red-400/5 rounded-lg transition-colors"
          >
            <LogOut size={14} aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex bg-surface">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-64 border-r border-border flex-shrink-0 h-screen sticky top-0">
        <Sidebar />
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 w-72 bg-card border-r border-border h-full"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <Sidebar />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Mobile topbar */}
        <div className="md:hidden flex items-center justify-between px-4 py-3 border-b border-border sticky top-0 bg-surface/90 backdrop-blur z-30">
          <button
            onClick={() => setSidebarOpen(true)}
            className="text-slate-400 hover:text-white p-1"
            aria-label="Open menu"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <span className="font-display font-semibold text-white text-sm">{title}</span>
          <Link
            href="/notifications"
            className="relative text-slate-400 hover:text-white p-1"
            aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
          >
            <Bell size={20} aria-hidden="true" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-primary-600 rounded-full text-xs text-white flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </Link>
        </div>

        <div className="flex-1 p-4 md:p-8 max-w-5xl w-full mx-auto">
          {children}
        </div>
      </main>
    </div>
  )
}
