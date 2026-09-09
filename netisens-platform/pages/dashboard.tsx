import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import {
  supabase, type Post, type Profile,
  getRankTitle, getNextRank, RANK_COLORS, POST_TYPE_STYLES,
} from '@/lib/supabase'
import Link from 'next/link'
import { formatDistanceToNow } from 'date-fns'
import {
  TrendingUp, Users, BookOpen, CheckSquare,
  Zap, Award, Target, Clock, Plus, ArrowRight, Flame
} from 'lucide-react'

export default function Dashboard() {
  const { profile } = useAuth()
  const [stats, setStats] = useState({ students: 0, posts: 0, submissions: 0, pending: 0 })
  const [recentPosts, setRecentPosts] = useState<Post[]>([])
  const [topStudents, setTopStudents] = useState<Profile[]>([])
  const [myClassId, setMyClassId] = useState<string | null>(null)
  const [myClassName, setMyClassName] = useState<string>('')
  const [mySubmissions, setMySubmissions] = useState(0)
  const [myPending, setMyPending] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!profile) return
    loadDashboard()
  }, [profile])

  const resolveClassId = async (): Promise<string | null> => {
    if (profile?.role === 'instructor') {
      const { data } = await supabase
        .from('classes')
        .select('id, name')
        .eq('instructor_id', profile.id)
        .maybeSingle()
      if (data) {
        setMyClassId(data.id)
        setMyClassName(data.name)
      }
      return data?.id ?? null
    }
    if (profile?.class_id) {
      setMyClassId(profile.class_id)
    }
    return profile?.class_id ?? null
  }

  const loadDashboard = async () => {
    if (!profile) return
    setLoading(true)
    const classId = await resolveClassId()

    // Recent posts: class-scoped + hub posts (instructors only).
    const recentQuery = supabase
      .from('posts')
      .select('*, author:profiles(full_name, role, rank_title)')
      .order('created_at', { ascending: false })
      .limit(5)

    if (profile.role === 'instructor') {
      // Class posts OR hub posts.
      const { data: posts } = await recentQuery
        .or(`class_id.eq.${classId ?? '00000000-0000-0000-0000-000000000000'},is_hub_post.eq.true`)
      setRecentPosts(posts || [])
    } else {
      const { data: posts } = await recentQuery.eq('class_id', classId ?? '')
      setRecentPosts(posts || [])
    }

    if (profile.role === 'instructor') {
      const [studentsRes, postsRes, subsRes, pendingRes, topRes] = await Promise.all([
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'student').eq('class_id', classId ?? ''),
        supabase.from('posts').select('*', { count: 'exact', head: true }).eq('class_id', classId ?? ''),
        supabase.from('submissions').select('*', { count: 'exact', head: true })
          .in('post_id', (await supabase.from('posts').select('id').eq('class_id', classId ?? '')).data?.map(p => p.id) ?? []),
        supabase.from('submissions').select('*', { count: 'exact', head: true })
          .eq('graded', false)
          .in('post_id', (await supabase.from('posts').select('id').eq('class_id', classId ?? '')).data?.map(p => p.id) ?? []),
        supabase.from('profiles').select('*').eq('role', 'student').eq('class_id', classId ?? '').order('points', { ascending: false }).limit(5),
      ])
      setStats({
        students: studentsRes.count || 0,
        posts: postsRes.count || 0,
        submissions: subsRes.count || 0,
        pending: pendingRes.count || 0,
      })
      setTopStudents(topRes.data || [])
    } else {
      const [{ data: assignmentPosts }, { count: submitted }, { data: top }] = await Promise.all([
        supabase.from('posts').select('id').eq('class_id', classId ?? '').eq('type', 'assignment'),
        supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('student_id', profile.id),
        supabase.from('profiles').select('*').eq('role', 'student').eq('class_id', classId ?? '').order('points', { ascending: false }).limit(5),
      ])
      const assignmentIds = assignmentPosts?.map(p => p.id) ?? []
      const submittedCount = submitted || 0
      setMySubmissions(submittedCount)
      setMyPending(Math.max(0, assignmentIds.length - submittedCount))
      setTopStudents(top || [])
    }
    setLoading(false)
  }

  const nextRank = getNextRank(profile?.rank_title || 'Novice')
  const currentRank = getRankTitle(profile?.points || 0)
  const points = profile?.points || 0
  const progressToNext = nextRank && nextRank.min !== currentRank.min
    ? ((points - currentRank.min) / (nextRank.min - currentRank.min)) * 100
    : 100

  return (
    <Layout title="Dashboard">
      {/* Welcome */}
      <div className="mb-8">
        <h1 className="text-2xl font-display font-bold text-white">
          Welcome back, {profile?.full_name?.split(' ')[0] ?? 'there'} 👋
        </h1>
        <p className="text-slate-400 text-sm mt-1">
          {profile?.role === 'instructor'
            ? myClassName ? `Here's your overview for ${myClassName}` : "Here's your class overview"
            : 'Keep learning and climbing the ranks'}
        </p>
      </div>

      {/* Stats Grid */}
      {profile?.role === 'instructor' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { icon: Users, label: 'Students', value: stats.students, color: '#6366f1' },
            { icon: BookOpen, label: 'Posts Made', value: stats.posts, color: '#34d399' },
            { icon: CheckSquare, label: 'Submissions', value: stats.submissions, color: '#f59e0b' },
            { icon: Clock, label: 'Pending Grades', value: stats.pending, color: '#f43f5e' },
          ].map(({ icon: Icon, label, value, color }) => (
            <div key={label} className="card p-5 glow-hover">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs text-slate-500 uppercase tracking-wide">{label}</span>
                <Icon size={16} style={{ color }} aria-hidden="true" />
              </div>
              <div className="text-3xl font-display font-bold text-white">{value}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { icon: Zap, label: 'Points', value: points, color: '#f59e0b' },
            { icon: Award, label: 'Rank', value: profile?.rank_title || 'Novice', color: RANK_COLORS[profile?.rank_title || 'Novice'] || RANK_COLORS.Novice, isText: true },
            { icon: CheckSquare, label: 'Submitted', value: mySubmissions, color: '#34d399' },
            { icon: Target, label: 'Pending', value: myPending, color: '#f43f5e' },
          ].map(({ icon: Icon, label, value, color, isText }) => (
            <div key={label} className="card p-5 glow-hover">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs text-slate-500 uppercase tracking-wide">{label}</span>
                <Icon size={16} style={{ color }} aria-hidden="true" />
              </div>
              <div className={`font-display font-bold text-white ${isText ? 'text-xl' : 'text-3xl'}`} style={isText ? { color } : {}}>
                {value}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Recent Posts */}
        <div className="lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-semibold text-white">Recent Activity</h2>
            <Link href="/posts" className="text-xs text-primary-400 hover:text-primary-300 flex items-center gap-1">
              View all <ArrowRight size={12} aria-hidden="true" />
            </Link>
          </div>
          <div className="space-y-3">
            {recentPosts.length === 0 && (
              <div className="card p-8 text-center">
                <BookOpen size={32} className="text-slate-600 mx-auto mb-2" aria-hidden="true" />
                <p className="text-slate-500 text-sm">No posts yet.</p>
                {profile?.role === 'instructor' && (
                  <Link href="/posts" className="text-primary-400 text-sm hover:underline mt-1 inline-block">
                    Create your first post →
                  </Link>
                )}
              </div>
            )}
            {recentPosts.map(post => (
              <Link key={post.id} href={`/posts/${post.id}`}
                className="card p-4 glow-hover block transition-all">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${POST_TYPE_STYLES[post.type] || ''}`}>
                        {post.type}
                      </span>
                      {post.due_date && (
                        <span className="text-xs text-slate-500">
                          Due {formatDistanceToNow(new Date(post.due_date), { addSuffix: true })}
                        </span>
                      )}
                    </div>
                    <h3 className="font-medium text-white text-sm truncate">{post.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{post.content}</p>
                  </div>
                  <span className="text-xs text-slate-600 flex-shrink-0">
                    {formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {profile?.role === 'instructor' && (
            <Link href="/posts"
              className="mt-4 flex items-center justify-center gap-2 w-full py-2.5 border border-dashed border-border rounded-lg text-slate-500 hover:text-primary-400 hover:border-primary-500/40 transition-colors text-sm">
              <Plus size={14} aria-hidden="true" />
              New Post
            </Link>
          )}
        </div>

        {/* Right column */}
        <div className="space-y-6">
          {/* XP Progress (students only) */}
          {profile?.role === 'student' && (
            <div className="card p-5">
              <div className="flex items-center gap-2 mb-4">
                <Flame size={16} className="text-accent" aria-hidden="true" />
                <span className="font-display font-semibold text-white text-sm">Your Progress</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 mb-2">
                <span style={{ color: RANK_COLORS[currentRank.title] || RANK_COLORS.Novice }}>{currentRank.title}</span>
                <span style={{ color: nextRank ? (RANK_COLORS[nextRank.title] || RANK_COLORS.Novice) : RANK_COLORS[currentRank.title] }}>
                  {nextRank?.title ?? 'Max Rank'}
                </span>
              </div>
              <div
                className="h-2 bg-surface rounded-full overflow-hidden"
                role="progressbar"
                aria-valuenow={Math.min(Math.round(progressToNext), 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Progress to next rank: ${Math.min(Math.round(progressToNext), 100)}%`}
              >
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(progressToNext, 100)}%`,
                    background: `linear-gradient(90deg, ${RANK_COLORS[currentRank.title] || RANK_COLORS.Novice}, ${nextRank ? (RANK_COLORS[nextRank.title] || RANK_COLORS.Novice) : (RANK_COLORS[currentRank.title] || RANK_COLORS.Novice)})`
                  }}
                />
              </div>
              <div className="flex justify-between text-xs mt-2">
                <span className="text-slate-500">{points} pts</span>
                <span className="text-slate-500">{nextRank ? `${nextRank.min} pts` : 'Max'}</span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Flame size={14} className="text-orange-400" aria-hidden="true" />
                <span className="text-xs text-slate-400">{profile?.streak_days ?? 0} day streak</span>
              </div>
            </div>
          )}

          {/* Leaderboard preview */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <TrendingUp size={16} className="text-accent" aria-hidden="true" />
                <span className="font-display font-semibold text-white text-sm">Top Students</span>
              </div>
              <Link href="/leaderboard" className="text-xs text-primary-400 hover:text-primary-300">
                Full board →
              </Link>
            </div>
            <div className="space-y-3">
              {topStudents.map((student, i) => (
                <div key={student.id} className="flex items-center gap-3">
                  <span className={`text-xs font-mono w-5 text-center font-bold ${
                    i === 0 ? 'text-yellow-400' : i === 1 ? 'text-slate-300' : i === 2 ? 'text-amber-600' : 'text-slate-600'
                  }`}>
                    {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`}
                  </span>
                  <div className="w-7 h-7 rounded-full bg-primary-700 flex items-center justify-center text-xs text-white font-medium flex-shrink-0">
                    {student.full_name?.charAt(0).toUpperCase() ?? '?'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-white truncate font-medium">{student.full_name}</div>
                    <div className="text-xs" style={{ color: RANK_COLORS[student.rank_title] || RANK_COLORS.Novice }}>
                      {student.rank_title}
                    </div>
                  </div>
                  <div className="text-xs text-accent font-mono font-medium">{student.points}p</div>
                </div>
              ))}
              {topStudents.length === 0 && (
                <p className="text-xs text-slate-600 text-center py-2">No students yet</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  )
}
