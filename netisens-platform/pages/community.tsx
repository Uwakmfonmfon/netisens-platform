import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Profile, type Connection, RANK_COLORS } from '@/lib/supabase'
import { Users, UserPlus, UserCheck, Search, MessageSquare, Zap } from 'lucide-react'
import { useRouter } from 'next/router'
import toast from 'react-hot-toast'

export default function Community() {
  const { profile } = useAuth()
  const router = useRouter()
  const [students, setStudents] = useState<Profile[]>([])
  const [connections, setConnections] = useState<Connection[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [pendingId, setPendingId] = useState<string | null>(null)

  useEffect(() => {
    if (!profile) return
    if (profile.role === 'instructor') { router.push('/students'); return }
    loadData()
  }, [profile])

  const loadData = async () => {
    if (!profile?.class_id) { setLoading(false); return }
    try {
      const [{ data: s, error: sErr }, { data: c, error: cErr }] = await Promise.all([
        supabase.from('profiles').select('*')
          .eq('role', 'student')
          .eq('class_id', profile.class_id)
          .neq('id', profile.id)
          .order('points', { ascending: false })
          .limit(200),
        supabase.from('connections').select('*')
          .or(`requester_id.eq.${profile.id},receiver_id.eq.${profile.id}`)
          .limit(200),
      ])
      if (sErr) throw sErr
      if (cErr) throw cErr
      setStudents(s || [])
      setConnections(c || [])
    } catch (e: any) {
      toast.error('Failed to load community: ' + (e?.message ?? 'unknown error'))
    } finally {
      setLoading(false)
    }
  }

  const getConnectionStatus = (studentId: string) => {
    const conn = connections.find(c =>
      (c.requester_id === profile?.id && c.receiver_id === studentId) ||
      (c.receiver_id === profile?.id && c.requester_id === studentId)
    )
    if (!conn) return 'none'
    return conn.status === 'accepted' ? 'connected' : conn.requester_id === profile?.id ? 'pending' : 'incoming'
  }

  const connect = async (studentId: string) => {
    if (!profile) return
    setPendingId(studentId)
    try {
      const { error } = await supabase.from('connections').insert({
        requester_id: profile.id,
        receiver_id: studentId,
      })
      if (error) {
        if (error.code === '23505') toast.error('Already requested')
        else toast.error(error.message)
        return
      }
      await supabase.from('notifications').insert({
        user_id: studentId,
        message: `${profile.full_name} wants to connect with you`,
        link: '/community',
      })
      toast.success('Connection request sent!')
      await loadData()
    } finally {
      setPendingId(null)
    }
  }

  const acceptConnection = async (studentId: string) => {
    if (!profile) return
    setPendingId(studentId)
    try {
      // Update connection row
      const { error: connErr } = await supabase.from('connections')
        .update({ status: 'accepted' })
        .eq('requester_id', studentId)
        .eq('receiver_id', profile.id)
      if (connErr) throw connErr

      // Parallel: notify + atomic points increment for the accepter
      const [, { error: ptsErr }] = await Promise.all([
        supabase.from('notifications').insert({
          user_id: studentId,
          message: `${profile.full_name} accepted your connection request`,
          link: '/community',
        }),
        supabase.rpc('increment_points', { user_id: profile.id, delta: 10 }),
      ])
      if (ptsErr) {
        // Fallback to direct update if RPC doesn't exist yet.
        const { data: cur } = await supabase.from('profiles').select('points').eq('id', profile.id).single()
        if (cur) {
          await supabase.from('profiles').update({ points: (cur.points || 0) + 10 }).eq('id', profile.id)
        }
      }
      toast.success('Connected! +10 points')
      await loadData()
    } catch (e: any) {
      toast.error('Failed to accept: ' + (e?.message ?? 'unknown error'))
    } finally {
      setPendingId(null)
    }
  }

  const filtered = students.filter(s =>
    !search || s.full_name.toLowerCase().includes(search.toLowerCase())
  )

  const incoming = students.filter(s => getConnectionStatus(s.id) === 'incoming')

  return (
    <Layout title="Community">
      <div className="mb-6">
        <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
          <Users size={22} aria-hidden="true" />
          Community
        </h1>
        <p className="text-slate-400 text-sm mt-1">Connect with your classmates</p>
      </div>

      {!profile?.class_id ? (
        <div className="card p-12 text-center">
          <Users size={32} className="text-slate-600 mx-auto mb-2" aria-hidden="true" />
          <p className="text-slate-500">You're not assigned to a class yet.</p>
        </div>
      ) : (
      <>
      {/* Incoming requests */}
      {incoming.length > 0 && (
        <div className="card p-4 mb-6 border-primary-500/30">
          <h2 className="text-sm font-medium text-white mb-3">Connection Requests ({incoming.length})</h2>
          <div className="space-y-2">
            {incoming.map(student => (
              <div key={student.id} className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-primary-700 flex items-center justify-center text-sm text-white">
                  {student.full_name?.charAt(0).toUpperCase() ?? '?'}
                </div>
                <div className="flex-1">
                  <div className="text-sm font-medium text-white">{student.full_name}</div>
                  <div className="text-xs" style={{ color: RANK_COLORS[student.rank_title] || RANK_COLORS.Novice }}>{student.rank_title}</div>
                </div>
                <button
                  onClick={() => acceptConnection(student.id)}
                  disabled={pendingId === student.id}
                  className="flex items-center gap-1.5 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white text-xs px-3 py-1.5 rounded-lg transition-colors"
                >
                  <UserCheck size={12} aria-hidden="true" /> Accept
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative mb-6">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Find classmates..."
          aria-label="Search classmates"
          className="w-full bg-card border border-border rounded-lg pl-9 pr-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-primary-500"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(student => {
            const status = getConnectionStatus(student.id)
            return (
              <div key={student.id} className="card p-5 glow-hover">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 rounded-full bg-primary-700 flex items-center justify-center text-xl font-display font-bold text-white">
                    {student.full_name?.charAt(0).toUpperCase() ?? '?'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-white truncate">{student.full_name}</div>
                    <div className="flex items-center gap-1 text-xs mt-0.5">
                      <Zap size={10} style={{ color: RANK_COLORS[student.rank_title] || RANK_COLORS.Novice }} aria-hidden="true" />
                      <span style={{ color: RANK_COLORS[student.rank_title] || RANK_COLORS.Novice }}>{student.rank_title}</span>
                    </div>
                  </div>
                </div>

                {student.bio && (
                  <p className="text-xs text-slate-500 italic mb-3 line-clamp-2">"{student.bio}"</p>
                )}

                <div className="flex items-center justify-between">
                  <span className="text-xs text-accent font-mono">{student.points} pts</span>
                  <div className="flex gap-2">
                    {status === 'connected' && (
                      <>
                        <button
                          onClick={() => router.push('/messages')}
                          className="flex items-center gap-1 text-xs border border-border text-slate-400 hover:text-white px-2 py-1.5 rounded-lg transition-colors"
                        >
                          <MessageSquare size={11} aria-hidden="true" /> Message
                        </button>
                        <span className="flex items-center gap-1 text-xs text-green-400">
                          <UserCheck size={12} aria-hidden="true" /> Connected
                        </span>
                      </>
                    )}
                    {status === 'none' && (
                      <button
                        onClick={() => connect(student.id)}
                        disabled={pendingId === student.id}
                        className="flex items-center gap-1.5 text-xs bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg transition-colors"
                      >
                        <UserPlus size={12} aria-hidden="true" /> Connect
                      </button>
                    )}
                    {status === 'pending' && (
                      <span className="text-xs text-slate-500 border border-border px-2 py-1.5 rounded-lg">Requested</span>
                    )}
                    {status === 'incoming' && (
                      <button
                        onClick={() => acceptConnection(student.id)}
                        disabled={pendingId === student.id}
                        className="flex items-center gap-1.5 text-xs bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg transition-colors"
                      >
                        <UserCheck size={12} aria-hidden="true" /> Accept
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
          {filtered.length === 0 && (
            <div className="col-span-full text-center py-12 text-slate-500">No classmates found</div>
          )}
        </div>
      )}
      </>
      )}
    </Layout>
  )
}
