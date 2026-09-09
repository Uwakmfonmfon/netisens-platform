import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Profile, RANK_COLORS } from '@/lib/supabase'
import { Trophy, Flame, Zap } from 'lucide-react'

export default function Leaderboard() {
  const { profile } = useAuth()
  const [students, setStudents] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [myRank, setMyRank] = useState<number | null>(null)

  useEffect(() => {
    loadLeaderboard()
  }, [profile])

  const loadLeaderboard = async () => {
    if (!profile) return
    setLoading(true)
    try {
      let classId: string | null = null
      if (profile.role === 'instructor') {
        const { data: cls } = await supabase.from('classes').select('id').eq('instructor_id', profile.id).maybeSingle()
        classId = cls?.id ?? null
      } else {
        classId = profile.class_id ?? null
      }

      if (!classId) {
        setStudents([])
        setLoading(false)
        return
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', 'student')
        .eq('class_id', classId)
        .order('points', { ascending: false })
        .limit(100)
      if (error) throw error

      if (data) {
        setStudents(data)
        if (profile.role === 'student') {
          const idx = data.findIndex(s => s.id === profile.id)
          setMyRank(idx >= 0 ? idx + 1 : null)
        }
      }
    } catch (e: any) {
      console.warn('leaderboard load failed:', e?.message)
    } finally {
      setLoading(false)
    }
  }

  const podium = students.slice(0, 3)
  const rest = students.slice(3)

  return (
    <Layout title="Leaderboard">
      <div className="mb-8">
        <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
          <Trophy size={24} className="text-accent" aria-hidden="true" />
          Leaderboard
        </h1>
        <p className="text-slate-400 text-sm mt-1">Top performers in the class</p>
      </div>

      {/* My rank banner (students) */}
      {profile?.role === 'student' && myRank && (
        <div className="card p-4 mb-8 border-primary-500/30 bg-primary-600/5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-primary-700 flex items-center justify-center text-white font-display font-bold">
                {profile.full_name?.charAt(0).toUpperCase() ?? '?'}
              </div>
              <div>
                <div className="font-medium text-white">{profile.full_name} (You)</div>
                <div className="text-xs" style={{ color: RANK_COLORS[profile.rank_title] || RANK_COLORS.Novice }}>
                  {profile.rank_title} · {profile.points} pts
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-display font-bold text-white">#{myRank}</div>
              <div className="text-xs text-slate-500">your rank</div>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading leaderboard">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      ) : !profile?.class_id && profile?.role === 'student' ? (
        <div className="card p-12 text-center">
          <Trophy size={32} className="text-slate-600 mx-auto mb-2" aria-hidden="true" />
          <p className="text-slate-500">You're not assigned to a class yet.</p>
        </div>
      ) : students.length === 0 ? (
        <div className="card p-12 text-center">
          <Trophy size={32} className="text-slate-600 mx-auto mb-2" aria-hidden="true" />
          <p className="text-slate-500">No students yet</p>
        </div>
      ) : (
        <>
          {/* Top 3 Podium */}
          {podium.length >= 3 && (
            <div className="flex items-end justify-center gap-4 mb-10 px-4">
              {podium[1] && (
                <div className="flex flex-col items-center flex-1 max-w-[160px]">
                  <div className="w-14 h-14 rounded-full bg-slate-600 flex items-center justify-center text-xl font-display font-bold text-white mb-2 ring-2 ring-slate-400">
                    {podium[1].full_name?.charAt(0).toUpperCase() ?? '?'}
                  </div>
                  <div className="text-sm font-medium text-white text-center truncate w-full">{podium[1].full_name}</div>
                  <div className="text-xs mb-2" style={{ color: RANK_COLORS[podium[1].rank_title] || RANK_COLORS.Novice }}>{podium[1].rank_title}</div>
                  <div className="w-full bg-slate-600/30 rounded-t-lg text-center py-4 border border-slate-600/30">
                    <span className="text-2xl" aria-label="Second place">🥈</span>
                    <div className="text-xs text-accent mt-1 font-mono">{podium[1].points}p</div>
                  </div>
                </div>
              )}

              {podium[0] && (
                <div className="flex flex-col items-center flex-1 max-w-[160px]">
                  <div className="w-16 h-16 rounded-full bg-yellow-500/20 flex items-center justify-center text-2xl font-display font-bold text-yellow-400 mb-2 ring-2 ring-yellow-400">
                    {podium[0].full_name?.charAt(0).toUpperCase() ?? '?'}
                  </div>
                  <div className="text-sm font-medium text-white text-center truncate w-full">{podium[0].full_name}</div>
                  <div className="text-xs mb-2" style={{ color: RANK_COLORS[podium[0].rank_title] || RANK_COLORS.Novice }}>{podium[0].rank_title}</div>
                  <div className="w-full bg-yellow-500/10 rounded-t-lg text-center py-6 border border-yellow-500/20">
                    <span className="text-3xl" aria-label="First place">🥇</span>
                    <div className="text-xs text-accent mt-1 font-mono">{podium[0].points}p</div>
                  </div>
                </div>
              )}

              {podium[2] && (
                <div className="flex flex-col items-center flex-1 max-w-[160px]">
                  <div className="w-14 h-14 rounded-full bg-amber-800/30 flex items-center justify-center text-xl font-display font-bold text-amber-600 mb-2 ring-2 ring-amber-700">
                    {podium[2].full_name?.charAt(0).toUpperCase() ?? '?'}
                  </div>
                  <div className="text-sm font-medium text-white text-center truncate w-full">{podium[2].full_name}</div>
                  <div className="text-xs mb-2" style={{ color: RANK_COLORS[podium[2].rank_title] || RANK_COLORS.Novice }}>{podium[2].rank_title}</div>
                  <div className="w-full bg-amber-700/10 rounded-t-lg text-center py-2 border border-amber-700/20">
                    <span className="text-2xl" aria-label="Third place">🥉</span>
                    <div className="text-xs text-accent mt-1 font-mono">{podium[2].points}p</div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Full List */}
          <div className="card overflow-hidden">
            <div className="px-5 py-3 border-b border-border bg-surface/40">
              <span className="text-xs text-slate-500 uppercase tracking-wide">All Students</span>
            </div>
            {students.map((student, i) => (
              <div key={student.id}
                className={`flex items-center gap-4 px-5 py-3.5 border-b border-border/50 last:border-0 transition-colors ${
                  student.id === profile?.id ? 'bg-primary-600/5' : 'hover:bg-white/2'
                }`}>
                <span className={`text-sm font-mono font-bold w-7 text-center flex-shrink-0 ${
                  i === 0 ? 'text-yellow-400' : i === 1 ? 'text-slate-300' : i === 2 ? 'text-amber-600' : 'text-slate-600'
                }`}>
                  {i < 3 ? ['🥇', '🥈', '🥉'][i] : `#${i + 1}`}
                </span>
                <div className="w-9 h-9 rounded-full bg-primary-800 flex items-center justify-center text-sm text-white font-medium flex-shrink-0">
                  {student.full_name?.charAt(0).toUpperCase() ?? '?'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-white truncate">{student.full_name}</span>
                    {student.id === profile?.id && (
                      <span className="text-xs text-primary-400">(you)</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-0.5">
                    <span className="text-xs" style={{ color: RANK_COLORS[student.rank_title] || RANK_COLORS.Novice }}>
                      <Zap size={10} className="inline mr-0.5" aria-hidden="true" />
                      {student.rank_title}
                    </span>
                    {student.streak_days > 0 && (
                      <span className="text-xs text-orange-400 flex items-center gap-0.5">
                        <Flame size={10} aria-hidden="true" /> {student.streak_days}d
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-sm font-mono font-bold text-accent">{student.points}</div>
                  <div className="text-xs text-slate-600">points</div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </Layout>
  )
}