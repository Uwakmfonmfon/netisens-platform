import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, getRankTitle, getNextRank, RANK_TITLES, RANK_COLORS } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { Zap, Award, Edit2, Save, X } from 'lucide-react'

type Badge = { id: string; badge_name: string; badge_icon: string }

export default function ProfilePage() {
  const { profile, refreshProfile } = useAuth()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ full_name: '', bio: '' })
  const [badges, setBadges] = useState<Badge[]>([])
  const [stats, setStats] = useState({ submissions: 0, replies: 0, connections: 0 })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!profile) return
    setForm({ full_name: profile.full_name ?? '', bio: profile.bio ?? '' })
    loadExtras()
  }, [profile])

  const loadExtras = async () => {
    if (!profile) return
    try {
      const [{ data: b, error: bErr }, { count: s, error: sErr }, { count: r, error: rErr }, { count: c, error: cErr }] = await Promise.all([
        supabase.from('badges').select('*').eq('student_id', profile.id).order('awarded_at', { ascending: false }).limit(50),
        supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('student_id', profile.id),
        supabase.from('replies').select('*', { count: 'exact', head: true }).eq('author_id', profile.id),
        supabase.from('connections').select('*', { count: 'exact', head: true })
          .or(`requester_id.eq.${profile.id},receiver_id.eq.${profile.id}`)
          .eq('status', 'accepted'),
      ])
      if (bErr) throw bErr
      if (sErr) throw sErr
      if (rErr) throw rErr
      if (cErr) throw cErr
      setBadges(b || [])
      setStats({ submissions: s || 0, replies: r || 0, connections: c || 0 })
    } catch (e: any) {
      console.warn('profile extras load failed:', e?.message)
    }
  }

  const saveProfile = async () => {
    if (!profile) return
    if (!form.full_name.trim()) { toast.error('Name is required'); return }
    setSaving(true)
    try {
      const { error } = await supabase.from('profiles')
        .update({ full_name: form.full_name, bio: form.bio })
        .eq('id', profile.id)
      if (error) { toast.error('Failed to save: ' + error.message); return }
      toast.success('Profile updated!')
      refreshProfile()
      setEditing(false)
    } catch (e: any) {
      toast.error('Save failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setSaving(false)
    }
  }

  const points = profile?.points || 0
  const currentRank = getRankTitle(points)
  const nextRank = getNextRank(profile?.rank_title || 'Novice') ?? getNextRank(currentRank.title)
  const progress = nextRank && nextRank.min !== currentRank.min
    ? ((points - currentRank.min) / (nextRank.min - currentRank.min)) * 100
    : 100

  return (
    <Layout title="Profile">
      <div className="max-w-2xl mx-auto">
        {/* Profile Card */}
        <div className="card p-6 mb-6">
          <div className="flex items-start justify-between mb-6">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-primary-700 flex items-center justify-center text-2xl font-display font-bold text-white">
                {profile?.full_name?.charAt(0).toUpperCase() ?? '?'}
              </div>
              <div>
                {editing ? (
                  <label htmlFor="edit-name" className="sr-only">Full name</label>
                ) : null}
                {editing ? (
                  <input
                    id="edit-name"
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
                      color: RANK_COLORS[profile?.rank_title || 'Novice'] || RANK_COLORS.Novice,
                      borderColor: (RANK_COLORS[profile?.rank_title || 'Novice'] || RANK_COLORS.Novice) + '40',
                      background: (RANK_COLORS[profile?.rank_title || 'Novice'] || RANK_COLORS.Novice) + '10',
                    }}>
                    {profile?.role === 'instructor' ? '👨‍🏫 Instructor' : (profile?.rank_title ?? 'Novice')}
                  </span>
                </div>
              </div>
            </div>
            {!editing ? (
              <button onClick={() => setEditing(true)}
                className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white border border-border px-3 py-1.5 rounded-lg transition-colors"
                aria-label="Edit profile">
                <Edit2 size={13} aria-hidden="true" /> Edit
              </button>
            ) : (
              <div className="flex gap-2">
                <button onClick={() => setEditing(false)}
                  className="p-2 text-slate-500 hover:text-white border border-border rounded-lg transition-colors"
                  aria-label="Cancel editing">
                  <X size={14} aria-hidden="true" />
                </button>
                <button onClick={saveProfile} disabled={saving}
                  className="flex items-center gap-1.5 text-sm bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white px-3 py-1.5 rounded-lg transition-colors">
                  <Save size={13} aria-hidden="true" /> {saving ? 'Saving...' : 'Save'}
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
                aria-label="Bio"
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
              { label: 'Points', value: points, icon: '⚡' },
              { label: 'Submitted', value: stats.submissions, icon: '📝' },
              { label: 'Replies', value: stats.replies, icon: '💬' },
              { label: 'Connections', value: stats.connections, icon: '🤝' },
            ].map(({ label, value, icon }) => (
              <div key={label} className="bg-surface rounded-xl p-3 text-center">
                <div className="text-lg mb-0.5" aria-hidden="true">{icon}</div>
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
              <Zap size={16} className="text-accent" aria-hidden="true" /> Rank Progress
            </h2>
            <div className="flex justify-between text-xs mb-2">
              <span style={{ color: RANK_COLORS[currentRank.title] || RANK_COLORS.Novice }} className="font-medium">{currentRank.title}</span>
              {nextRank && <span style={{ color: RANK_COLORS[nextRank.title] || RANK_COLORS.Novice }} className="font-medium">{nextRank.title}</span>}
            </div>
            <div
              className="h-3 bg-surface rounded-full overflow-hidden mb-2"
              role="progressbar"
              aria-valuenow={Math.min(Math.round(progress), 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progress to next rank: ${Math.min(Math.round(progress), 100)}%`}
            >
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${Math.min(progress, 100)}%`,
                  background: `linear-gradient(90deg, ${RANK_COLORS[currentRank.title] || RANK_COLORS.Novice}, ${nextRank ? (RANK_COLORS[nextRank.title] || RANK_COLORS.Novice) : (RANK_COLORS[currentRank.title] || RANK_COLORS.Novice)})`
                }}
              />
            </div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>{points} pts</span>
              {nextRank && <span>{Math.max(0, nextRank.min - points)} pts to {nextRank.title}</span>}
            </div>

            {/* All ranks */}
            <div className="grid grid-cols-3 gap-2 mt-5">
              {RANK_TITLES.map(rank => {
                const unlocked = points >= rank.min
                return (
                  <div key={rank.title} className={`rounded-lg p-2.5 text-center border ${
                    unlocked ? 'border-opacity-30' : 'opacity-40 border-border'
                  }`} style={unlocked ? { borderColor: rank.color + '40', background: rank.color + '08' } : {}}>
                    <div className="text-xs font-medium" style={{ color: unlocked ? rank.color : '#4b5563' }}>
                      {rank.title}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">{rank.min}+ pts</div>
                    {unlocked && <div className="text-xs mt-0.5" aria-label="Unlocked">✓</div>}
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
              <Award size={16} className="text-accent" aria-hidden="true" /> Badges ({badges.length})
            </h2>
            <div className="flex flex-wrap gap-3">
              {badges.map(badge => (
                <div key={badge.id} className="flex items-center gap-2 bg-surface border border-border rounded-lg px-3 py-2">
                  <span className="text-xl" aria-hidden="true">{badge.badge_icon}</span>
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