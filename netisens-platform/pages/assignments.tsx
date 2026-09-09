import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Post } from '@/lib/supabase'
import Link from 'next/link'
import { CheckSquare, Clock, Star, AlertCircle, CheckCircle } from 'lucide-react'
import { formatDistanceToNow, isPast } from 'date-fns'

type AssignmentWithStatus = Post & {
  submitted?: boolean
  graded?: boolean
  score?: number
  submission_count?: number
}

export default function Assignments() {
  const { profile } = useAuth()
  const [assignments, setAssignments] = useState<AssignmentWithStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'pending' | 'submitted' | 'graded'>('all')

  useEffect(() => {
    if (!profile) return
    loadAssignments()
  }, [profile])

  const loadAssignments = async () => {
    if (!profile) return
    try {
      let classId: string | null = null
      if (profile.role === 'instructor') {
        const { data: cls } = await supabase.from('classes').select('id').eq('instructor_id', profile.id).maybeSingle()
        classId = cls?.id ?? null
      } else {
        classId = profile.class_id ?? null
      }

      if (!classId) { setLoading(false); return }

      const { data: posts, error: postsErr } = await supabase
        .from('posts')
        .select('*, author:profiles(full_name)')
        .in('type', ['assignment', 'task'])
        .eq('class_id', classId)
        .order('created_at', { ascending: false })
        .limit(200)
      if (postsErr) throw postsErr
      if (!posts || posts.length === 0) { setAssignments([]); setLoading(false); return }

      if (profile.role === 'student') {
        // Batch fetch all submissions for this student across all the listed posts.
        const postIds = posts.map(p => p.id)
        const { data: subs, error: subsErr } = await supabase
          .from('submissions')
          .select('post_id, graded, score')
          .eq('student_id', profile.id)
          .in('post_id', postIds)
        if (subsErr) throw subsErr
        const subMap: Record<string, { graded: boolean; score?: number }> = {}
        ;(subs || []).forEach(s => { subMap[s.post_id] = { graded: s.graded, score: s.score ?? undefined } })
        const enriched = posts.map(post => {
          const sub = subMap[post.id]
          return { ...post, submitted: !!sub, graded: sub?.graded || false, score: sub?.score }
        })
        setAssignments(enriched)
      } else {
        // Instructor: batch fetch submission counts per post.
        const postIds = posts.map(p => p.id)
        const { data: subs, error: subsErr } = await supabase
          .from('submissions')
          .select('post_id')
          .in('post_id', postIds)
        if (subsErr) throw subsErr
        const countMap: Record<string, number> = {}
        ;(subs || []).forEach(s => { countMap[s.post_id] = (countMap[s.post_id] || 0) + 1 })
        const enriched = posts.map(post => ({ ...post, submission_count: countMap[post.id] || 0 }))
        setAssignments(enriched)
      }
    } catch (e: any) {
      console.warn('assignments load failed:', e?.message)
    } finally {
      setLoading(false)
    }
  }

  const filtered = assignments.filter(a => {
    if (filter === 'all') return true
    if (profile?.role === 'student') {
      if (filter === 'pending') return !a.submitted
      if (filter === 'submitted') return a.submitted && !a.graded
      if (filter === 'graded') return a.graded
    }
    return true
  })

  const getStatusBadge = (a: AssignmentWithStatus) => {
    if (profile?.role === 'instructor') {
      return (
        <span className="text-xs text-slate-500">
          {a.submission_count} submission{a.submission_count !== 1 ? 's' : ''}
        </span>
      )
    }
    if (a.graded) return (
      <span className="flex items-center gap-1 text-xs text-accent">
        <Star size={11} aria-hidden="true" /> {a.score}/100
      </span>
    )
    if (a.submitted) return (
      <span className="flex items-center gap-1 text-xs text-blue-400">
        <CheckCircle size={11} aria-hidden="true" /> Submitted
      </span>
    )
    if (a.due_date && isPast(new Date(a.due_date))) return (
      <span className="flex items-center gap-1 text-xs text-red-400">
        <AlertCircle size={11} aria-hidden="true" /> Overdue
      </span>
    )
    return (
      <span className="flex items-center gap-1 text-xs text-yellow-400">
        <Clock size={11} aria-hidden="true" /> Pending
      </span>
    )
  }

  return (
    <Layout title="Assignments">
      <div className="mb-6">
        <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
          <CheckSquare size={22} aria-hidden="true" />
          Assignments
        </h1>
        <p className="text-slate-400 text-sm mt-1">{assignments.length} total</p>
      </div>

      {/* Filter tabs (students only) */}
      {profile?.role === 'student' && (
        <div className="flex gap-2 mb-6" role="tablist" aria-label="Filter assignments">
          {(['all', 'pending', 'submitted', 'graded'] as const).map(f => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-all ${
                filter === f ? 'bg-primary-600 text-white' : 'bg-card border border-border text-slate-400 hover:text-white'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading assignments">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <CheckSquare size={32} className="text-slate-600 mx-auto mb-2" aria-hidden="true" />
          <p className="text-slate-500">No assignments found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(a => (
            <Link key={a.id} href={`/posts/${a.id}`} className="card p-5 block glow-hover transition-all">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${
                      a.type === 'assignment' ? 'badge-assignment' : 'badge-task'
                    }`}>
                      {a.type}
                    </span>
                    {a.points_value ? (
                      <span className="text-xs text-accent">+{a.points_value} pts</span>
                    ) : null}
                    {getStatusBadge(a)}
                  </div>
                  <h3 className="font-display font-semibold text-white mb-1">{a.title}</h3>
                  <p className="text-sm text-slate-400 line-clamp-2">{a.content}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  {a.due_date && (
                    <div className={`text-xs ${isPast(new Date(a.due_date)) && !a.submitted ? 'text-red-400' : 'text-slate-500'}`}>
                      <Clock size={11} className="inline mr-1" aria-hidden="true" />
                      {isPast(new Date(a.due_date))
                        ? `Ended ${formatDistanceToNow(new Date(a.due_date), { addSuffix: true })}`
                        : `Due ${formatDistanceToNow(new Date(a.due_date), { addSuffix: true })}`}
                    </div>
                  )}
                  <div className="text-xs text-slate-600 mt-1">
                    {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </Layout>
  )
}