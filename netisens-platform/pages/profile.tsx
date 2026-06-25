import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, getRankTitle } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { User, Zap, Flame, Award, Edit2, Save, X } from 'lucide-react'

const RANK_COLORS: Record<string, string> = {
  'Novice': '#9ca3af', 'Apprentice': '#60a5fa', 'Scholar': '#34d399',
  'Expert': '#a78bfa', 'Master': '#f59e0b', 'Elite': '#f43f5e',
}

const RANK_TIERS = [
  { title: 'Novice', min: 0, color: '#9ca3af' },
  { title: 'Apprentice', min: 100, color: '#60a5fa' },
  { title: 'Scholar', min: 300, color: '#34d399' },
  { title: 'Expert', min: 600, color: '#a78bfa' },
  { title: 'Master', min: 1000, color: '#f59e0b' },
  { title: 'Elite', min: 2000, color: '#f43f5e' },
]

export default function ProfilePage() {
  const { profile, refreshProfile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ full_name: '', bio: '' })
  const [badges, setBadges] = useState<any[]>([])
  const [stats, setStats] = useState({ submissions: 0, replies: 0, connections: 0 })

  useEffect(() => {
    if (!profile) return
    setForm({ full_name: profile.full_name, bio: profile.bio || '' })
    loadExtras()
  }, [profile])

  const loadExtras = async () => {
    if (!profile) return
    const [{ data: b }, { count: s }, { count: r }, { count: c }] = await Promise.all([
      supabase.from('badges').select('*').eq('student_id', profile.id).order('awarded_at', { ascending: false }),
      supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('student_id', profile.id),
      supabase.from('replies').select('*', { count: 'exact', head: true }).eq('author_id', profile.id),
      supabase.from('connections').select('*', { count: 'exact', head: true })
        .or(`requester_id.eq.${profile.id},receiver_id.eq.${profile.id}`)
        .eq('status', 'accepted'),
    ])
    setBadges(b || [])
    setStats({ submissions: s || 0, replies: r || 0, connections: c || 0 })
  }

  const saveProfile = async () => {
    if (!form.full_name.trim()) { toast.error('Name is required'); return }
    const { error } = await supabase.from('profiles')
      .update({ full_name: form.full_name, bio: form.bio })
      .eq('id', profile!.id)
    if (error) { toast.error('Failed to save'); return }
    toast.success('Profile updated!')
    refreshProfile()
    setEditing(false)
  }

  const currentRank = getRankTitle(profile?.points || 0)
  const nextRankIdx = RANK_TIERS.findIndex(r => r.title === currentRank.title) + 1
  const nextRank = RANK_TIERS[nextRankIdx]
  const progress = nextRank
    ? ((profile?.points || 0) - currentRank.min) / (nextRank.min - currentRank.min) * 100
    : 100

  return (
    <Layout title="Profile">
      <div className="max-w-2xl mx-auto">
        {/* Profile Card */}
        <div className="card p-6 mb-6">
          <div className="flex items-start justify-between mb-6">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-primary-700 flex items-center justify-center text-2xl font-display font-bold text-white">
                {profile?.full_name?.charAt(0).toUpperCase()}
              </div>
              <div>
                {editing ? (
                  <input
                    value={form.full_name}
                    onChange={e => setForm({ ...form, full_name: e.target.value })}
                    className="bg-surface border border-border rounded-lg px-3 py-1.5 text-white text-lg font-display font-bold focus:outline-none focus:border-primary-500 mb-1"
                  />
                ) : (
                  <h1 className="text-xl font-display font-bold text-white">{profile?.full_name}</h1>
                )}
                <div className="text-sm text-slate-400">{profile?.email}</div>
                <div className="flex items-center gap-1 mt-1">
                  <span className="text-xs px-2 py-0.5 rounded-full border capitalize"
                    style={{
                      color: RANK_COLORS[profile?.rank_title || 'Novice'],
                      borderColor: RANK_COLORS[profile?.rank_title || 'Novice'] + '40',
                      background: RANK_COLORS[profile?.rank_title || 'Novice'] + '10',
                    }}>
                    {profile?.role === 'instructor' ? '👨‍🏫 Instructor' : profile?.rank_title}
                  </span>
                </div>
              </div>
            </div>
            {!editing ? (
              <button onClick={() => setEditing(true)}
                className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white border border-border px-3 py-1.5 rounded-lg transition-colors">
                <Edit2 size={13} /> Edit
              </button>
            ) : (
              <div className="flex gap-2">
                <button onClick={() => setEditing(false)}
                  className="p-2 text-slate-500 hover:text-white border border-border rounded-lg transition-colors">
                  <X size={14} />
                </button>
                <button onClick={saveProfile}
                  className="flex items-center gap-1.5 text-sm bg-primary-600 hover:bg-primary-700 text-white px-3 py-1.5 rounded-lg transition-colors">
                  <Save size={13} /> Save
                </button>
              </div>
            )}
          </div>

          {/* Bio */}
          <div className="mb-6">
            {editing ? (
              <textarea
                value={form.bio}
                onChange={e => setForm({ ...form, bio: e.target.value })}
                placeholder="Tell your classmates about yourself..."
                rows={3}
                className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none"
              />
            ) : (
              <p className="text-sm text-slate-400 italic">
                {profile?.bio || 'No bio yet. Click Edit to add one.'}
              </p>
            )}
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-4 gap-3">
            {[
              { label: 'Points', value: profile?.points || 0, icon: '⚡' },
              { label: 'Submitted', value: stats.submissions, icon: '📝' },
              { label: 'Replies', value: stats.replies, icon: '💬' },
              { label: 'Connections', value: stats.connections, icon: '🤝' },
            ].map(({ label, value, icon }) => (
              <div key={label} className="bg-surface rounded-xl p-3 text-center">
                <div className="text-lg mb-0.5">{icon}</div>
                <div className="text-lg font-bold font-mono text-white">{value}</div>
                <div className="text-xs text-slate-600">{label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Rank Progress (students) */}
        {profile?.role === 'student' && (
          <div className="card p-5 mb-6">
            <h2 className="font-display font-semibold text-white mb-4 flex items-center gap-2">
              <Zap size={16} className="text-accent" /> Rank Progress
            </h2>
            <div className="flex justify-between text-xs mb-2">
              <span style={{ color: RANK_COLORS[currentRank.title] }} className="font-medium">{currentRank.title}</span>
              {nextRank && <span style={{ color: RANK_COLORS[nextRank.title] }} className="font-medium">{nextRank.title}</span>}
            </div>
            <div className="h-3 bg-surface rounded-full overflow-hidden mb-2">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(progress, 100)}%`,
                  background: `linear-gradient(90deg, ${RANK_COLORS[currentRank.title]}, ${nextRank ? RANK_COLORS[nextRank.title] : RANK_COLORS[currentRank.title]})`
                }}
              />
            </div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>{profile.points} pts</span>
              {nextRank && <span>{nextRank.min - (profile.points || 0)} pts to {nextRank.title}</span>}
            </div>

            {/* All ranks */}
            <div className="grid grid-cols-3 gap-2 mt-5">
              {RANK_TIERS.map(rank => {
                const unlocked = (profile.points || 0) >= rank.min
                return (
                  <div key={rank.title} className={`rounded-lg p-2.5 text-center border ${
                    unlocked
                      ? 'border-opacity-30'
                      : 'opacity-40 border-border'
                  }`} style={unlocked ? { borderColor: rank.color + '40', background: rank.color + '08' } : {}}>
                    <div className="text-xs font-medium" style={{ color: unlocked ? rank.color : '#4b5563' }}>
                      {rank.title}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">{rank.min}+ pts</div>
                    {unlocked && <div className="text-xs mt-0.5">✓</div>}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Badges */}
        {badges.length > 0 && (
          <div className="card p-5">
            <h2 className="font-display font-semibold text-white mb-4 flex items-center gap-2">
              <Award size={16} className="text-accent" /> Badges ({badges.length})
            </h2>
            <div className="flex flex-wrap gap-3">
              {badges.map(badge => (
                <div key={badge.id} className="flex items-center gap-2 bg-surface border border-border rounded-lg px-3 py-2">
                  <span className="text-xl">{badge.badge_icon}</span>
                  <span className="text-sm text-white">{badge.badge_name}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Layout>
  )
}
