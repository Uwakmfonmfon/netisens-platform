import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import {
  supabase, type Post, POST_TYPES, POST_TYPE_ICONS, POST_TYPE_STYLES, type PostType,
} from '@/lib/supabase'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { formatDistanceToNow } from 'date-fns'
import { Plus, X, MessageSquare, Search } from 'lucide-react'

const FILTER_OPTIONS = ['all', ...POST_TYPES] as const
type FilterType = typeof FILTER_OPTIONS[number]

const EMPTY_FORM = { type: 'announcement' as PostType, title: '', content: '', due_date: '', points_value: '', resource_url: '' }

export default function Posts() {
  const { profile } = useAuth()
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [filter, setFilter] = useState<FilterType>('all')
  const [search, setSearch] = useState('')
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [submitting, setSubmitting] = useState(false)
  const [replyCounts, setReplyCounts] = useState<Record<string, number>>({})
  const [myClassId, setMyClassId] = useState<string | null>(null)

  useEffect(() => {
    if (!profile) return
    loadPosts()
    const sub = supabase
      .channel('posts-feed')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, loadPosts)
      .subscribe()
    return () => { supabase.removeChannel(sub) }
  }, [profile])

  const resolveClassId = async (): Promise<string | null> => {
    if (profile?.role === 'instructor') {
      const { data } = await supabase.from('classes').select('id').eq('instructor_id', profile.id).maybeSingle()
      setMyClassId(data?.id ?? null)
      return data?.id ?? null
    }
    setMyClassId(profile?.class_id ?? null)
    return profile?.class_id ?? null
  }

  const loadPosts = async () => {
    if (!profile) return
    setLoading(true)
    try {
      const classId = await resolveClassId()
      if (!classId) { setPosts([]); setReplyCounts({}); setLoading(false); return }

      const { data, error } = await supabase
        .from('posts')
        .select('*, author:profiles(full_name, role, rank_title)')
        .eq('class_id', classId)
        .eq('is_hub_post', false)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw error
      setPosts(data || [])

      // Batch fetch reply counts in one query.
      if (data && data.length > 0) {
        const postIds = data.map(p => p.id)
        const { data: reps, error: repsErr } = await supabase
          .from('replies')
          .select('post_id')
          .in('post_id', postIds)
        if (repsErr) throw repsErr
        const counts: Record<string, number> = {}
        ;(reps || []).forEach(r => { counts[r.post_id] = (counts[r.post_id] || 0) + 1 })
        setReplyCounts(counts)
      } else {
        setReplyCounts({})
      }
    } catch (e: any) {
      toast.error('Failed to load posts: ' + (e?.message ?? 'unknown error'))
    } finally {
      setLoading(false)
    }
  }

  const createPost = async () => {
    if (!form.title.trim() || !form.content.trim() || !profile) {
      toast.error('Title and content are required')
      return
    }
    setSubmitting(true)
    try {
      const { data: cls } = await supabase.from('classes').select('id').eq('instructor_id', profile.id).maybeSingle()
      if (!cls) {
        toast.error('No class found. Set up your class first.')
        return
      }

      const { error } = await supabase.from('posts').insert({
        author_id: profile.id,
        type: form.type,
        title: form.title,
        content: form.content,
        due_date: form.due_date || null,
        points_value: form.points_value ? parseInt(form.points_value) : 0,
        resource_url: form.resource_url || null,
        class_id: cls.id,
        is_hub_post: false,
      })
      if (error) { toast.error('Failed to create post'); return }
      toast.success('Post created!')
      setShowCreate(false)
      setForm({ ...EMPTY_FORM })

      // Batch notify all class students in one insert.
      const { data: students } = await supabase
        .from('profiles')
        .select('id')
        .eq('role', 'student')
        .eq('class_id', cls.id)
        .limit(500)
      if (students && students.length > 0) {
        await supabase.from('notifications').insert(
          students.map(s => ({
            user_id: s.id,
            message: `New ${form.type}: "${form.title}"`,
            link: '/posts',
          }))
        )
      }
    } catch (e: any) {
      toast.error('Create failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setSubmitting(false)
    }
  }

  const filtered = posts.filter(p => {
    const matchFilter = filter === 'all' || p.type === filter
    const matchSearch = !search || p.title.toLowerCase().includes(search.toLowerCase()) || p.content.toLowerCase().includes(search.toLowerCase())
    return matchFilter && matchSearch
  })

  return (
    <Layout title="Posts">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">
            {profile?.role === 'instructor' ? 'Class Posts' : 'Class Feed'}
          </h1>
          <p className="text-slate-400 text-sm mt-0.5">{posts.length} posts total</p>
        </div>
        {profile?.role === 'instructor' && (
          myClassId ? (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              <Plus size={16} aria-hidden="true" />
              New Post
            </button>
          ) : (
            <Link
              href="/setup-class"
              className="flex items-center gap-2 bg-accent hover:bg-accent/90 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              <Plus size={16} aria-hidden="true" />
              Set Up Class
            </Link>
          )
        )}
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-6 flex-wrap">
        <div className="flex-1 min-w-0 relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search posts..."
            aria-label="Search posts"
            className="w-full bg-card border border-border rounded-lg pl-9 pr-4 py-2 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-primary-500"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {FILTER_OPTIONS.map(type => (
            <button
              key={type}
              onClick={() => setFilter(type)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all capitalize ${
                filter === type ? 'bg-primary-600 text-white' : 'bg-card border border-border text-slate-400 hover:text-white'
              }`}
            >
              {type === 'all' ? 'All' : `${POST_TYPE_ICONS[type as PostType]} ${type}`}
            </button>
          ))}
        </div>
      </div>

      {/* Posts List */}
      {loading ? (
        <div className="flex items-center justify-center py-16" role="status" aria-label="Loading posts">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      ) : !myClassId && profile?.role === 'instructor' ? (
        <div className="card p-12 text-center">
          <p className="text-slate-500">Set up your class to start posting.</p>
          <Link href="/setup-class" className="text-primary-400 text-sm hover:underline mt-2 inline-block">
            Go to setup →
          </Link>
        </div>
      ) : !profile?.class_id && profile?.role === 'student' ? (
        <div className="card p-12 text-center">
          <p className="text-slate-500">You're not assigned to a class yet. Contact your instructor.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <p className="text-slate-500">No posts found.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map(post => (
            <Link key={post.id} href={`/posts/${post.id}`}
              className="card p-5 block glow-hover transition-all">
              <div className="flex items-start gap-4">
                <div className="text-2xl flex-shrink-0 mt-0.5" aria-hidden="true">{POST_TYPE_ICONS[post.type as PostType]}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${POST_TYPE_STYLES[post.type] || ''}`}>
                      {post.type}
                    </span>
                    {post.points_value ? (
                      <span className="text-xs text-accent font-medium">+{post.points_value} pts</span>
                    ) : null}
                    {post.due_date && (
                      <span className="text-xs text-slate-500">
                        Due {new Date(post.due_date).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display font-semibold text-white mb-1">{post.title}</h3>
                  <p className="text-sm text-slate-400 line-clamp-2">{post.content}</p>
                  {post.resource_url && (
                    <a href={post.resource_url} target="_blank" rel="noopener noreferrer"
                      onClick={e => e.stopPropagation()}
                      className="text-xs text-primary-400 hover:underline mt-1 inline-block">
                      🔗 Open resource
                    </a>
                  )}
                  <div className="flex items-center gap-4 mt-3">
                    <span className="text-xs text-slate-600">
                      {post.author?.full_name ?? 'Unknown'}
                    </span>
                    <span className="text-xs text-slate-600">
                      {formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}
                    </span>
                    <div className="flex items-center gap-1 text-slate-600">
                      <MessageSquare size={12} aria-hidden="true" />
                      <span className="text-xs">{replyCounts[post.id] || 0}</span>
                    </div>
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Create Post Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-label="Create post">
          <div className="card w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 className="font-display font-bold text-white">Create Post</h2>
              <button onClick={() => setShowCreate(false)} className="text-slate-500 hover:text-white" aria-label="Close">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {/* Type selector */}
              <div>
                <span className="text-xs text-slate-400 mb-2 block">Post Type</span>
                <div className="grid grid-cols-3 gap-2">
                  {POST_TYPES.map(type => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setForm({ ...form, type })}
                      aria-pressed={form.type === type}
                      className={`py-2 px-3 rounded-lg text-xs font-medium capitalize transition-all ${
                        form.type === type
                          ? `${POST_TYPE_STYLES[type]} ring-1 ring-current`
                          : 'bg-surface border border-border text-slate-400 hover:text-white'
                      }`}
                    >
                      {POST_TYPE_ICONS[type]} {type}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-400 mb-1 block" htmlFor="post-title">Title</label>
                <input
                  id="post-title"
                  value={form.title}
                  onChange={e => setForm({ ...form, title: e.target.value })}
                  placeholder="Post title..."
                  className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
                />
              </div>

              <div>
                <label className="text-xs text-slate-400 mb-1 block" htmlFor="post-content">Content</label>
                <textarea
                  id="post-content"
                  value={form.content}
                  onChange={e => setForm({ ...form, content: e.target.value })}
                  placeholder="Write your post content..."
                  rows={4}
                  className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none"
                />
              </div>

              {(form.type === 'assignment' || form.type === 'task') && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-400 mb-1 block" htmlFor="post-due">Due Date</label>
                    <input
                      id="post-due"
                      type="datetime-local"
                      value={form.due_date}
                      onChange={e => setForm({ ...form, due_date: e.target.value })}
                      className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-primary-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 mb-1 block" htmlFor="post-points">Points Value</label>
                    <input
                      id="post-points"
                      type="number"
                      min="0"
                      value={form.points_value}
                      onChange={e => setForm({ ...form, points_value: e.target.value })}
                      placeholder="e.g. 50"
                      className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
                    />
                  </div>
                </div>
              )}

              {form.type === 'resource' && (
                <div>
                  <label className="text-xs text-slate-400 mb-1 block" htmlFor="post-url">Resource URL</label>
                  <input
                    id="post-url"
                    type="url"
                    value={form.resource_url}
                    onChange={e => setForm({ ...form, resource_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
                  />
                </div>
              )}

              <button
                onClick={createPost}
                disabled={submitting}
                className="w-full bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-medium py-2.5 rounded-lg transition-colors text-sm"
              >
                {submitting ? 'Publishing...' : 'Publish Post'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
