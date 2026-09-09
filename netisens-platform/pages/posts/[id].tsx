import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import {
  supabase, type Post, type Reply, type Submission,
  POST_TYPE_STYLES,
} from '@/lib/supabase'
import toast from 'react-hot-toast'
import { formatDistanceToNow } from 'date-fns'
import { ArrowLeft, Send, CheckCircle, Star, Trash2, Award } from 'lucide-react'
import Link from 'next/link'

type SubmissionWithStudent = Submission & { student?: { full_name?: string; points?: number; rank_title?: string } }

export default function PostDetail() {
  const router = useRouter()
  const { id } = router.query
  const { profile, refreshProfile } = useAuth()
  const [post, setPost] = useState<Post | null>(null)
  const [replies, setReplies] = useState<Reply[]>([])
  const [submission, setSubmission] = useState<Submission | null>(null)
  const [allSubmissions, setAllSubmissions] = useState<SubmissionWithStudent[]>([])
  const [replyText, setReplyText] = useState('')
  const [submissionText, setSubmissionText] = useState('')
  const [gradeModal, setGradeModal] = useState<SubmissionWithStudent | null>(null)
  const [gradeForm, setGradeForm] = useState({ score: '', feedback: '' })
  const [loading, setLoading] = useState(true)
  const [submittingReply, setSubmittingReply] = useState(false)
  const [submittingAssignment, setSubmittingAssignment] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    loadPost()

    // Subscribe to replies AND submissions so the student's view updates after grading
    // and so new replies appear live.
    const sub = supabase
      .channel(`post-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'replies', filter: `post_id=eq.${id}` }, loadPost)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'submissions', filter: `post_id=eq.${id}` }, loadPost)
      .subscribe()

    return () => { supabase.removeChannel(sub) }
  }, [id, profile?.id, profile?.role])

  const loadPost = async () => {
    if (!id) return
    const { data: postData } = await supabase
      .from('posts')
      .select('*, author:profiles(full_name, role, rank_title, avatar_url)')
      .eq('id', id)
      .single()
    setPost(postData)

    const { data: repliesData } = await supabase
      .from('replies')
      .select('*, author:profiles(full_name, role, rank_title)')
      .eq('post_id', id)
      .order('created_at', { ascending: true })
    setReplies(repliesData || [])

    if (profile?.role === 'student') {
      const { data: sub } = await supabase
        .from('submissions')
        .select('*')
        .eq('post_id', id)
        .eq('student_id', profile.id)
        .maybeSingle()
      setSubmission(sub)
    }

    if (profile?.role === 'instructor') {
      const { data: subs } = await supabase
        .from('submissions')
        .select('*, student:profiles(full_name, points, rank_title)')
        .eq('post_id', id)
        .order('created_at', { ascending: false })
      setAllSubmissions(subs || [])
    }

    setLoading(false)
  }

  // Atomically add points (uses RPC if available, else read-then-write fallback).
  const addPoints = async (userId: string, delta: number) => {
    const { error } = await supabase.rpc('increment_points', { user_id: userId, delta })
    if (!error) return
    const { data: cur } = await supabase.from('profiles').select('points').eq('id', userId).single()
    if (cur) {
      await supabase.from('profiles').update({ points: (cur.points || 0) + delta }).eq('id', userId)
    }
  }

  const postReply = async () => {
    if (!replyText.trim() || !profile || !post) return
    setSubmittingReply(true)
    try {
      const { error } = await supabase.from('replies').insert({
        post_id: id,
        author_id: profile.id,
        content: replyText,
      })
      if (error) { toast.error('Failed to post reply'); return }

      // Build the list of side-effects: points for students, notify post author (if not self),
      // and notify hub-post author when the reply is on a hub post.
      const sideEffects: Promise<any>[] = []
      if (profile.role === 'student') {
        sideEffects.push(addPoints(profile.id, 5))
      }
      if (post.author_id !== profile.id) {
        sideEffects.push(
          supabase.from('notifications').insert({
            user_id: post.author_id,
            message: `${profile.full_name} replied to "${post.title}"`,
            link: `/posts/${id}`,
          })
        )
      }
      // If this is a hub post, also notify other instructors who have subscribed to the hub.
      if (post.is_hub_post) {
        sideEffects.push(
          supabase
            .from('profiles')
            .select('id')
            .eq('role', 'instructor')
            .neq('id', post.author_id)
            .then(({ data }) => {
              if (!data || data.length === 0) return null
              return supabase.from('notifications').insert(
                data.map(i => ({
                  user_id: i.id,
                  message: `New reply on hub post "${post.title}"`,
                  link: `/posts/${id}`,
                }))
              )
            })
        )
      }
      await Promise.all(sideEffects)

      setReplyText('')
      toast.success('Reply posted')
      // Refresh profile so the student sees the +5 in their header.
      if (profile.role === 'student') refreshProfile()
    } catch (e: any) {
      toast.error('Failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setSubmittingReply(false)
    }
  }

  const submitAssignment = async () => {
    if (!submissionText.trim() || !profile || !post) return
    setSubmittingAssignment(true)
    try {
      const { error } = await supabase.from('submissions').insert({
        post_id: id,
        student_id: profile.id,
        content: submissionText,
      })
      if (error) {
        if (error.code === '23505') toast.error('You already submitted this assignment')
        else toast.error('Submit failed: ' + error.message)
        return
      }

      // Notify the post's class instructor (not any random instructor).
      let instructorId: string | null = null
      if (post.class_id) {
        const { data: cls } = await supabase
          .from('classes')
          .select('instructor_id')
          .eq('id', post.class_id)
          .maybeSingle()
        instructorId = cls?.instructor_id ?? null
      }
      if (!instructorId) {
        // Fallback: any instructor (shouldn't happen for class posts).
        const { data: inst } = await supabase
          .from('profiles')
          .select('id')
          .eq('role', 'instructor')
          .limit(1)
          .maybeSingle()
        instructorId = inst?.id ?? null
      }
      if (instructorId) {
        await supabase.from('notifications').insert({
          user_id: instructorId,
          message: `${profile.full_name} submitted "${post.title}"`,
          link: `/posts/${id}`,
        })
      }
      toast.success('Submitted!')
      setSubmissionText('')
    } catch (e: any) {
      toast.error('Submit failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setSubmittingAssignment(false)
    }
  }

  const gradeSubmission = async () => {
    if (!gradeModal) return
    const score = parseInt(gradeForm.score)
    if (isNaN(score) || score < 0 || score > 100) { toast.error('Score must be 0-100'); return }
    if (!post) return

    try {
      const { error } = await supabase.from('submissions').update({
        score,
        feedback: gradeForm.feedback,
        graded: true,
      }).eq('id', gradeModal.id)
      if (error) throw error

      // Award points: score% * post points_value (default 50)
      const pointsValue = post.points_value || 50
      const pointsToAdd = Math.floor((score / 100) * pointsValue)
      const [, , notifRes] = await Promise.all([
        pointsToAdd > 0 ? addPoints(gradeModal.student_id, pointsToAdd) : Promise.resolve(null),
        supabase.from('notifications').insert({
          user_id: gradeModal.student_id,
          message: `Your submission for "${post.title}" was graded: ${score}/100${pointsToAdd > 0 ? ` (+${pointsToAdd} pts)` : ''}`,
          link: `/posts/${id}`,
        }),
        Promise.resolve(null),
      ])

      toast.success('Graded and points awarded!')
      setGradeModal(null)
      setGradeForm({ score: '', feedback: '' })
    } catch (e: any) {
      toast.error('Failed to grade: ' + (e?.message ?? 'unknown error'))
    }
  }

  const deleteReply = async (replyId: string) => {
    if (confirmDelete !== replyId) {
      setConfirmDelete(replyId)
      // Auto-clear after 3s
      setTimeout(() => setConfirmDelete(prev => prev === replyId ? null : prev), 3000)
      return
    }
    const { error } = await supabase.from('replies').delete().eq('id', replyId)
    if (error) { toast.error('Delete failed'); return }
    setConfirmDelete(null)
    toast.success('Reply deleted')
  }

  if (loading) {
    return (
      <Layout title="Post">
        <div className="flex items-center justify-center py-16" role="status" aria-label="Loading post">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      </Layout>
    )
  }

  if (!post) return <Layout title="Post"><div className="text-center py-16 text-slate-500">Post not found</div></Layout>

  return (
    <Layout title="Post">
      <Link href="/posts" className="flex items-center gap-1 text-slate-500 hover:text-white text-sm mb-6 transition-colors">
        <ArrowLeft size={14} aria-hidden="true" /> Back to posts
      </Link>

      {/* Post */}
      <div className="card p-6 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${POST_TYPE_STYLES[post.type] || ''}`}>
            {post.type}
          </span>
          {post.points_value ? <span className="text-xs text-accent">+{post.points_value} pts</span> : null}
          {post.due_date && (
            <span className="text-xs text-slate-500">Due: {new Date(post.due_date).toLocaleString()}</span>
          )}
        </div>
        <h1 className="text-2xl font-display font-bold text-white mb-3">{post.title}</h1>
        <p className="text-slate-300 leading-relaxed whitespace-pre-wrap">{post.content}</p>
        {post.resource_url && (
          <a href={post.resource_url} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 mt-4 text-primary-400 hover:text-primary-300 text-sm border border-primary-500/30 rounded-lg px-3 py-1.5">
            🔗 Open Resource
          </a>
        )}
        <div className="flex items-center gap-3 mt-4 pt-4 border-t border-border">
          <div className="w-8 h-8 rounded-full bg-primary-700 flex items-center justify-center text-sm text-white">
            {post.author?.full_name?.charAt(0).toUpperCase() ?? '?'}
          </div>
          <div>
            <div className="text-sm text-white font-medium">{post.author?.full_name ?? 'Unknown'}</div>
            <div className="text-xs text-slate-500">{formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}</div>
          </div>
        </div>
      </div>

      {/* Assignment submission (students) */}
      {post.type === 'assignment' && profile?.role === 'student' && (
        <div className="card p-5 mb-6">
          <h2 className="font-display font-semibold text-white mb-3 flex items-center gap-2">
            <CheckCircle size={16} className="text-green-400" aria-hidden="true" />
            Your Submission
          </h2>
          {submission ? (
            <div>
              <div className="bg-surface rounded-lg p-4 mb-3 text-sm text-slate-300 whitespace-pre-wrap">
                {submission.content}
              </div>
              {submission.graded ? (
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <Star size={16} className="text-accent" aria-hidden="true" />
                    <span className="text-white font-bold">{submission.score}/100</span>
                  </div>
                  {submission.feedback && (
                    <div className="text-sm text-slate-400 italic">"{submission.feedback}"</div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-500 flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse motion-reduce:animate-none" />
                  Awaiting grade from instructor
                </div>
              )}
            </div>
          ) : (
            <div>
              <label htmlFor="submission-text" className="sr-only">Your answer</label>
              <textarea
                id="submission-text"
                value={submissionText}
                onChange={e => setSubmissionText(e.target.value)}
                placeholder="Write your answer here..."
                rows={5}
                className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none mb-3"
              />
              <button
                onClick={submitAssignment}
                disabled={submittingAssignment}
                className="flex items-center gap-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
              >
                <Send size={14} aria-hidden="true" /> {submittingAssignment ? 'Submitting...' : 'Submit Answer'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* All Submissions (instructor) */}
      {post.type === 'assignment' && profile?.role === 'instructor' && allSubmissions.length > 0 && (
        <div className="card p-5 mb-6">
          <h2 className="font-display font-semibold text-white mb-4 flex items-center gap-2">
            <Award size={16} className="text-accent" aria-hidden="true" />
            Submissions ({allSubmissions.length})
          </h2>
          <div className="space-y-3">
            {allSubmissions.map(sub => (
              <div key={sub.id} className="bg-surface rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-primary-700 flex items-center justify-center text-xs text-white">
                      {sub.student?.full_name?.charAt(0).toUpperCase() ?? '?'}
                    </div>
                    <span className="text-sm font-medium text-white">{sub.student?.full_name ?? 'Unknown student'}</span>
                    {sub.graded && (
                      <span className="text-xs text-accent font-mono">{sub.score}/100</span>
                    )}
                  </div>
                  {!sub.graded ? (
                    <button
                      onClick={() => { setGradeModal(sub); setGradeForm({ score: '', feedback: '' }) }}
                      className="text-xs bg-primary-600 hover:bg-primary-700 text-white px-3 py-1 rounded-md transition-colors"
                    >
                      Grade
                    </button>
                  ) : (
                    <span className="text-xs text-green-400 flex items-center gap-1">
                      <CheckCircle size={12} aria-hidden="true" /> Graded
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-400 line-clamp-2">{sub.content}</p>
                {sub.feedback && <p className="text-xs text-slate-500 italic mt-1">"{sub.feedback}"</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Replies */}
      <div className="card p-5">
        <h2 className="font-display font-semibold text-white mb-4">
          Discussion ({replies.length})
        </h2>
        <div className="space-y-4 mb-5">
          {replies.length === 0 && (
            <p className="text-slate-500 text-sm text-center py-4">No replies yet. Start the discussion!</p>
          )}
          {replies.map(reply => (
            <div key={reply.id} className={`flex gap-3 ${reply.is_answer ? 'bg-green-500/5 border border-green-500/20 rounded-lg p-3' : ''}`}>
              <div className="w-8 h-8 rounded-full bg-primary-800 flex items-center justify-center text-sm text-white flex-shrink-0">
                {reply.author?.full_name?.charAt(0).toUpperCase() ?? '?'}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-medium text-white">{reply.author?.full_name ?? 'Unknown'}</span>
                  {reply.author?.role === 'instructor' && (
                    <span className="text-xs bg-primary-600/20 text-primary-400 px-1.5 py-0.5 rounded">Instructor</span>
                  )}
                  {reply.is_answer && (
                    <span className="text-xs bg-green-500/20 text-green-400 px-1.5 py-0.5 rounded flex items-center gap-1">
                      <CheckCircle size={10} aria-hidden="true" /> Answer
                    </span>
                  )}
                  <span className="text-xs text-slate-600">{formatDistanceToNow(new Date(reply.created_at), { addSuffix: true })}</span>
                </div>
                <p className="text-sm text-slate-300 whitespace-pre-wrap">{reply.content}</p>
              </div>
              {(profile?.id === reply.author_id || profile?.role === 'instructor') && (
                <button
                  onClick={() => deleteReply(reply.id)}
                  className={`text-slate-700 hover:text-red-400 transition-colors mt-1 ${confirmDelete === reply.id ? 'text-red-400' : ''}`}
                  aria-label={confirmDelete === reply.id ? 'Confirm delete reply' : 'Delete reply'}
                  title={confirmDelete === reply.id ? 'Click again to confirm' : 'Delete reply'}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Reply input */}
        <div className="flex gap-3">
          <div className="w-8 h-8 rounded-full bg-primary-700 flex items-center justify-center text-sm text-white flex-shrink-0">
            {profile?.full_name?.charAt(0).toUpperCase() ?? '?'}
          </div>
          <div className="flex-1 flex gap-2">
            <input
              value={replyText}
              onChange={e => setReplyText(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  postReply()
                }
              }}
              placeholder={profile?.role === 'instructor' ? 'Reply to this post...' : 'Ask a question or reply...'}
              aria-label="Reply text"
              className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
            />
            <button
              onClick={postReply}
              disabled={submittingReply || !replyText.trim()}
              className="bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white p-2 rounded-lg transition-colors"
              aria-label="Send reply"
            >
              <Send size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Grade Modal */}
      {gradeModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-label="Grade submission">
          <div className="card w-full max-w-md">
            <div className="p-5 border-b border-border">
              <h2 className="font-display font-bold text-white">Grade Submission</h2>
              <p className="text-sm text-slate-400 mt-1">{gradeModal.student?.full_name ?? 'Student'}</p>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-surface rounded-lg p-3 text-sm text-slate-300 max-h-32 overflow-y-auto">
                {gradeModal.content}
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block" htmlFor="grade-score">Score (0–100)</label>
                <input
                  id="grade-score"
                  type="number"
                  min="0" max="100"
                  value={gradeForm.score}
                  onChange={e => setGradeForm({ ...gradeForm, score: e.target.value })}
                  className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block" htmlFor="grade-feedback">Feedback (optional)</label>
                <textarea
                  id="grade-feedback"
                  value={gradeForm.feedback}
                  onChange={e => setGradeForm({ ...gradeForm, feedback: e.target.value })}
                  placeholder="Leave feedback for the student..."
                  rows={3}
                  className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none"
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setGradeModal(null)}
                  className="flex-1 border border-border text-slate-400 hover:text-white py-2 rounded-lg text-sm transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={gradeSubmission}
                  className="flex-1 bg-primary-600 hover:bg-primary-700 text-white py-2 rounded-lg text-sm font-medium transition-colors"
                >
                  Submit Grade
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
