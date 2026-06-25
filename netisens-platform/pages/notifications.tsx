import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Notification } from '@/lib/supabase'
import { Bell, Check, CheckCheck } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import Link from 'next/link'

export default function Notifications() {
  const { profile } = useAuth()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!profile) return
    loadNotifications()
    const sub = supabase
      .channel('notifs-page')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` }, loadNotifications)
      .subscribe()
    return () => { supabase.removeChannel(sub) }
  }, [profile])

  const loadNotifications = async () => {
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', profile!.id)
      .order('created_at', { ascending: false })
      .limit(50)
    setNotifications(data || [])
    setLoading(false)
  }

  const markAllRead = async () => {
    await supabase.from('notifications').update({ read: true }).eq('user_id', profile!.id).eq('read', false)
    loadNotifications()
  }

  const markRead = async (id: string) => {
    await supabase.from('notifications').update({ read: true }).eq('id', id)
    loadNotifications()
  }

  const unreadCount = notifications.filter(n => !n.read).length

  return (
    <Layout title="Notifications">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <Bell size={22} />
            Notifications
            {unreadCount > 0 && (
              <span className="bg-primary-600 text-white text-xs rounded-full px-2 py-0.5">{unreadCount}</span>
            )}
          </h1>
        </div>
        {unreadCount > 0 && (
          <button
            onClick={markAllRead}
            className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white border border-border px-3 py-1.5 rounded-lg transition-colors"
          >
            <CheckCheck size={14} />
            Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
        </div>
      ) : notifications.length === 0 ? (
        <div className="card p-12 text-center">
          <Bell size={32} className="text-slate-600 mx-auto mb-2" />
          <p className="text-slate-500">No notifications yet</p>
        </div>
      ) : (
        <div className="space-y-2">
          {notifications.map(notif => (
            <div
              key={notif.id}
              className={`card p-4 flex items-start gap-4 transition-all ${!notif.read ? 'border-primary-500/20 bg-primary-600/3' : ''}`}
            >
              <div className={`w-2 h-2 rounded-full mt-2 flex-shrink-0 ${notif.read ? 'bg-slate-700' : 'bg-primary-500 pulse-dot'}`} />
              <div className="flex-1">
                {notif.link ? (
                  <Link href={notif.link} className="text-sm text-white hover:text-primary-300 transition-colors" onClick={() => markRead(notif.id)}>
                    {notif.message}
                  </Link>
                ) : (
                  <p className="text-sm text-white">{notif.message}</p>
                )}
                <p className="text-xs text-slate-600 mt-1">{formatDistanceToNow(new Date(notif.created_at), { addSuffix: true })}</p>
              </div>
              {!notif.read && (
                <button onClick={() => markRead(notif.id)} className="text-slate-600 hover:text-primary-400 transition-colors flex-shrink-0">
                  <Check size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </Layout>
  )
}
