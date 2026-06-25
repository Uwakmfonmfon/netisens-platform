import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Post, type Reply, type Submission } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { formatDistanceToNow } from 'date-fns'
import { ArrowLeft, Send, CheckCircle, Star, Trash2, Award } from 'lucide-react'
import Link from 'next/link'

export default function PostDetail() {
  const router = useRouter()
  const { id } = router.query
  const { profile } = useAuth()
  const [post, setPost] = useState<Post | null>(null)
  const [replies, setReplies] = useState<Reply[]>([])
  const [submission, setSubmission] = useState<Submission | null>(null)
  const [allSubmissions, setAllSubmissions] = useState<Submission[]>([])
  const [replyText, setReplyText] = useState('')
  const [submissionText, setSubmissionText] = useState('')
  const [gradeModal, setGradeModal] = useState<Submission | null>(null)
  const [gradeForm, setGradeForm] = useState({ score: '', feedback: '' })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!id) return
    loadPost()
    const sub = supabase
      .channel(`post-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'replies', filter: `post_id=eq.${id}` }, loadPost)
      .subscribe()
    return () => { supabase.removeChannel(sub) }
  }, [id, profile])

  const loadPost = async () => {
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
        .single()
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

  const postReply = async () => {
    if (!replyText.trim()) return
    const { error } = await supabase.from('replies').insert({
      post_id: id,
      author_id: profile!.id,
      content: replyText,
    })
    if (error) { toast.error('Failed to post reply'); return }

    // Award points for student participation
    if (profile?.role === 'student') {
      await supabase.from('profiles').update({ points: (profile.points || 0) + 5 }).eq('id', profile.id)
    }

    // Notify post author if replier is different
    if (post?.author_id !== profile?.id) {
      await supabase.from('notifications').insert({
        user_id: post?.author_id,
        message: `${profile?.full_name} replied to "${post?.title}"`,
        link: `/posts/${id}`,
      })
    }

    setReplyText('')
    toast.success('Reply posted')
    loadPost()
  }

  const submitAssignment = async () => {
    if (!submissionText.trim()) { toast.error('Write your answer first'); return }
    const { error } = await supabase.from('submissions').insert({
      post_id: id,
      student_id: profile!.id,
      content: submissionText,
    })
    if (error) {
      toast.error('Already submitted or error occurred')
    } else {
      // Notify instructor
      const { data: instructor } = await supabase.from('profiles').select('id').eq('role', 'instructor').single()
      if (instructor) {
        await supabase.from('notifications').insert({
          user_id: instructor.id,
          message: `${profile?.full_name} submitted "${post?.title}"`,
          link: `/posts/${id}`,
        })
      }
      toast.success('Submitted!')
      setSubmissionText('')
      loadPost()
    }
  }

  const gradeSubmission = async () => {
    if (!gradeModal) return
    const score = parseInt(gradeForm.score)
    if (isNaN(score) || score < 0 || score > 100) { toast.error('Score must be 0-100'); return }

    const { error } = await supabase.from('submissions').update({
      score,
      feedback: gradeForm.feedback,
      graded: true,
    }).eq('id', gradeModal.id)

    if (error) { toast.error('Failed to grade'); return }

    // Award points to student
    const pointsToAdd = Math.floor((score / 100) * (post?.points_value || 50))
    const { data: student } = await supabase.from('profiles').select('points').eq('id', gradeModal.student_id).single()
    if (student) {
      await supabase.from('profiles').update({ points: student.points + pointsToAdd }).eq('id', gradeModal.student_id)
    }

    // Notify student
    await supabase.from('notifications').insert({
      user_id: gradeModal.student_id,
      message: `Your submission for "${post?.title}" was graded: ${score}/100`,
      link: `/posts/${id}`,
    })

    toast.success('Graded and points awarded!')
    setGradeModal(null)
    setGradeForm({ score: '', feedback: '' })
    loadPost()
  }

  const deleteReply = async (replyId: string) => {
    await supabase.from('replies').delete().eq('id', replyId)
    loadPost()
  }

  const postTypeColors: Record<string, string> = {
    announcement: 'badge-announcement',
    assignment: 'badge-assignment',
    question: 'badge-question',
    resource: 'badge-resource',
    task: 'badge-task',
  }

  if (loading) {
    return (
      <Layout title="Post">
        <div className="flex items-center justify-center py-16">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
        </div>
      </Layout>
    )
  }

  if (!post) return <Layout title="Post"><div className="text-center py-16 text-slate-500">Post not found</div></Layout>

  return (
    <Layout title="Post">
      <Link href="/posts" className="flex items-center gap-1 text-slate-500 hover:text-white text-sm mb-6 transition-colors">
        <ArrowLeft size={14} /> Back to posts
      </Link>

      {/* Post */}
      <div className="card p-6 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${postTypeColors[post.type]}`}>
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
            {(post as any).author?.full_name?.charAt(0)}
          </div>
          <div>
            <div className="text-sm text-white font-medium">{(post as any).author?.full_name}</div>
            <div className="text-xs text-slate-500">{formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}</div>
          </div>
        </div>
      </div>

      {/* Assignment submission (students) */}
      {post.type === 'assignment' && profile?.role === 'student' && (
        <div className="card p-5 mb-6">
          <h2 className="font-display font-semibold text-white mb-3 flex items-center gap-2">
            <CheckCircle size={16} className="text-green-400" />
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
                    <Star size={16} className="text-accent" />
                    <span className="text-white font-bold">{submission.score}/100</span>
                  </div>
                  {submission.feedback && (
                    <div className="text-sm text-slate-400 italic">"{submission.feedback}"</div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-500 flex items-center gap-1">
                  <div className="w-2 h-2 rounded-full bg-yellow-500 animate-pulse" />
                  Awaiting grade from instructor
                </div>
              )}
            </div>
          ) : (
            <div>
              <textarea
                value={submissionText}
                onChange={e => setSubmissionText(e.target.value)}
                placeholder="Write your answer here..."
                rows={5}
                className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none mb-3"
              />
              <button
                onClick={submitAssignment}
                className="flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
              >
                <Send size={14} /> Submit Answer
              </button>
            </div>
          )}
        </div>
      )}

      {/* All Submissions (instructor) */}
      {post.type === 'assignment' && profile?.role === 'instructor' && allSubmissions.length > 0 && (
        <div className="card p-5 mb-6">
          <h2 className="font-display font-semibold text-white mb-4 flex items-center gap-2">
            <Award size={16} className="text-accent" />
            Submissions ({allSubmissions.length})
          </h2>
          <div className="space-y-3">
            {allSubmissions.map(sub => (
              <div key={sub.id} className="bg-surface rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-full bg-primary-700 flex items-center justify-center text-xs text-white">
                      {(sub as any).student?.full_name?.charAt(0)}
                    </div>
                    <span className="text-sm font-medium text-white">{(sub as any).student?.full_name}</span>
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
                      <CheckCircle size={12} /> Graded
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
                {(reply as any).author?.full_name?.charAt(0)}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-medium text-white">{(reply as any).author?.full_name}</span>
                  {(reply as any).author?.role === 'instructor' && (
                    <span className="text-xs bg-primary-600/20 text-primary-400 px-1.5 py-0.5 rounded">Instructor</span>
                  )}
                  {reply.is_answer && (
                    <span className="text-xs bg-green-500/20 text-green-400 px-1.5 py-0.5 rounded flex items-center gap-1">
                      <CheckCircle size={10} /> Answer
                    </span>
                  )}
                  <span className="text-xs text-slate-600">{formatDistanceToNow(new Date(reply.created_at), { addSuffix: true })}</span>
                </div>
                <p className="text-sm text-slate-300 whitespace-pre-wrap">{reply.content}</p>
              </div>
              {(profile?.id === reply.author_id || profile?.role === 'instructor') && (
                <button onClick={() => deleteReply(reply.id)} className="text-slate-700 hover:text-red-400 transition-colors mt-1">
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Reply input */}
        <div className="flex gap-3">
          <div className="w-8 h-8 rounded-full bg-primary-700 flex items-center justify-center text-sm text-white flex-shrink-0">
            {profile?.full_name?.charAt(0)}
          </div>
          <div className="flex-1 flex gap-2">
            <input
              value={replyText}
              onChange={e => setReplyText(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), postReply())}
              placeholder={profile?.role === 'instructor' ? 'Reply to this post...' : 'Ask a question or reply...'}
              className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
            />
            <button
              onClick={postReply}
              className="bg-primary-600 hover:bg-primary-700 text-white p-2 rounded-lg transition-colors"
            >
              <Send size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Grade Modal */}
      {gradeModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="card w-full max-w-md">
            <div className="p-5 border-b border-border">
              <h2 className="font-display font-bold text-white">Grade Submission</h2>
              <p className="text-sm text-slate-400 mt-1">{(gradeModal as any).student?.full_name}</p>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-surface rounded-lg p-3 text-sm text-slate-300 max-h-32 overflow-y-auto">
                {gradeModal.content}
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Score (0–100)</label>
                <input
                  type="number"
                  min="0" max="100"
                  value={gradeForm.score}
                  onChange={e => setGradeForm({ ...gradeForm, score: e.target.value })}
                  className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-primary-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Feedback (optional)</label>
                <textarea
                  value={gradeForm.feedback}
                  onChange={e => setGradeForm({ ...gradeForm, feedback: e.target.value })}
                  placeholder="Leave feedback for the student..."
                  rows={3}
                  className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none"
                />
              </div>
              <div className="flex gap-3">
                <button onClick={() => setGradeModal(null)}
                  className="flex-1 border border-border text-slate-400 hover:text-white py-2 rounded-lg text-sm transition-colors">
                  Cancel
                </button>
                <button onClick={gradeSubmission}
                  className="flex-1 bg-primary-600 hover:bg-primary-700 text-white py-2 rounded-lg text-sm font-medium transition-colors">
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
