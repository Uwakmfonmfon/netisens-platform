import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Post, type Profile, getRankTitle } from '@/lib/supabase'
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
  const [mySubmissions, setMySubmissions] = useState(0)
  const [myPending, setMyPending] = useState(0)

  useEffect(() => {
    if (!profile) return
    loadDashboard()
  }, [profile])

  const loadDashboard = async () => {
    // Recent posts
    const { data: posts } = await supabase
      .from('posts')
      .select('*, author:profiles(full_name, role, rank_title)')
      .order('created_at', { ascending: false })
      .limit(5)
    setRecentPosts(posts || [])

    if (profile?.role === 'instructor') {
      const [{ count: students }, { count: posts_count }, { count: subs }, { count: pending }] = await Promise.all([
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'student'),
        supabase.from('posts').select('*', { count: 'exact', head: true }),
        supabase.from('submissions').select('*', { count: 'exact', head: true }),
        supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('graded', false),
      ])
      setStats({ students: students || 0, posts: posts_count || 0, submissions: subs || 0, pending: pending || 0 })

      const { data: top } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', 'student')
        .order('points', { ascending: false })
        .limit(5)
      setTopStudents(top || [])
    } else {
      // Student stats
      const assignmentPosts = await supabase
        .from('posts')
        .select('id')
        .eq('type', 'assignment')
      const assignmentIds = assignmentPosts.data?.map(p => p.id) || []

      const { count: submitted } = await supabase
        .from('submissions')
        .select('*', { count: 'exact', head: true })
        .eq('student_id', profile!.id)
      setMySubmissions(submitted || 0)

      setMyPending(Math.max(0, assignmentIds.length - (submitted || 0)))

      const { data: top } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', 'student')
        .order('points', { ascending: false })
        .limit(5)
      setTopStudents(top || [])
    }
  }

  const postTypeStyles: Record<string, string> = {
    announcement: 'badge-announcement',
    assignment: 'badge-assignment',
    question: 'badge-question',
    resource: 'badge-resource',
    task: 'badge-task',
  }

  const getRankColor = (rank: string) => {
    const colors: Record<string, string> = {
      'Novice': '#9ca3af', 'Apprentice': '#60a5fa', 'Scholar': '#34d399',
      'Expert': '#a78bfa', 'Master': '#f59e0b', 'Elite': '#f43f5e',
    }
    return colors[rank] || '#9ca3af'
  }

  const nextRank = getRankTitle((profile?.points || 0) + 1)
  const currentRank = getRankTitle(profile?.points || 0)
  const progressToNext = ((profile?.points || 0) - currentRank.min) / (nextRank.min - currentRank.min) * 100

  return (
    <Layout title="Dashboard">
      {/* Welcome */}
      <div className="mb-8">
        <h1 className="text-2xl font-display font-bold text-white">
          Welcome back, {profile?.full_name?.split(' ')[0]} 👋
        </h1>
        <p className="text-slate-400 text-sm mt-1">
          {profile?.role === 'instructor'
            ? 'Here\'s your class overview'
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
                <Icon size={16} style={{ color }} />
              </div>
              <div className="text-3xl font-display font-bold text-white">{value}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { icon: Zap, label: 'Points', value: profile?.points || 0, color: '#f59e0b' },
            { icon: Award, label: 'Rank', value: profile?.rank_title || 'Novice', color: getRankColor(profile?.rank_title || 'Novice'), isText: true },
            { icon: CheckSquare, label: 'Submitted', value: mySubmissions, color: '#34d399' },
            { icon: Target, label: 'Pending', value: myPending, color: '#f43f5e' },
          ].map(({ icon: Icon, label, value, color, isText }) => (
            <div key={label} className="card p-5 glow-hover">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs text-slate-500 uppercase tracking-wide">{label}</span>
                <Icon size={16} style={{ color }} />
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
              View all <ArrowRight size={12} />
            </Link>
          </div>
          <div className="space-y-3">
            {recentPosts.length === 0 && (
              <div className="card p-8 text-center">
                <BookOpen size={32} className="text-slate-600 mx-auto mb-2" />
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
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${postTypeStyles[post.type]}`}>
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
              <Plus size={14} />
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
                <Flame size={16} className="text-accent" />
                <span className="font-display font-semibold text-white text-sm">Your Progress</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 mb-2">
                <span style={{ color: getRankColor(currentRank.title) }}>{currentRank.title}</span>
                <span style={{ color: getRankColor(nextRank.title) }}>{nextRank.title}</span>
              </div>
              <div className="h-2 bg-surface rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(progressToNext || 0, 100)}%`,
                    background: `linear-gradient(90deg, ${getRankColor(currentRank.title)}, ${getRankColor(nextRank.title)})`
                  }}
                />
              </div>
              <div className="flex justify-between text-xs mt-2">
                <span className="text-slate-500">{profile.points} pts</span>
                <span className="text-slate-500">{nextRank.min} pts</span>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Flame size={14} className="text-orange-400" />
                <span className="text-xs text-slate-400">{profile.streak_days} day streak</span>
              </div>
            </div>
          )}

          {/* Leaderboard preview */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <TrendingUp size={16} className="text-accent" />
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
                    {student.full_name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-white truncate font-medium">{student.full_name}</div>
                    <div className="text-xs" style={{ color: getRankColor(student.rank_title) }}>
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
