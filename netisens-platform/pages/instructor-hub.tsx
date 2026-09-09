import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Post, type HubResource, type Reply } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { formatDistanceToNow } from 'date-fns'
import { Shield, Plus, X, Send, BookMarked, MessageSquare, Trash2, ExternalLink } from 'lucide-react'

export default function InstructorHub() {
  const { profile } = useAuth()
  const router = useRouter()
  const [tab, setTab] = useState<'discussion' | 'resources'>('discussion')
  const [posts, setPosts] = useState<Post[]>([])
  const [resources, setResources] = useState<HubResource[]>([])
  const [loading, setLoading] = useState(true)
  const [showCompose, setShowCompose] = useState(false)
  const [showResourceForm, setShowResourceForm] = useState(false)
  const [postForm, setPostForm] = useState({ title: '', content: '' })
  const [resourceForm, setResourceForm] = useState({ title: '', description: '', resource_url: '' })
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({})
  const [repliesMap, setRepliesMap] = useState<Record<string, Reply[]>>({})
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  useEffect(() => {
    if (!profile) return
    if (profile.role !== 'instructor') { router.push('/dashboard'); return }
    loadAll()

    // Restrict realtime to hub posts only — class posts have their own page.
    const sub = supabase
      .channel('instructor-hub')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts', filter: 'is_hub_post=eq.true' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'replies' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_resources' }, loadAll)
      .subscribe()
    return () => { supabase.removeChannel(sub) }
  }, [profile])

  const loadAll = async () => {
    try {
      const { data: postsData, error: postsErr } = await supabase
        .from('posts')
        .select('*, author:profiles(full_name)')
        .eq('is_hub_post', true)
        .order('created_at', { ascending: false })
        .limit(100)
      if (postsErr) throw postsErr
      setPosts(postsData || [])

      // Batch fetch all replies for these posts in one query.
      if (postsData && postsData.length > 0) {
        const postIds = postsData.map(p => p.id)
        const { data: reps, error: repsErr } = await supabase
          .from('replies')
          .select('*, author:profiles(full_name)')
          .in('post_id', postIds)
          .order('created_at', { ascending: true })
        if (repsErr) throw repsErr
        const map: Record<string, Reply[]> = {}
        ;(reps || []).forEach(r => { (map[r.post_id] ||= []).push(r) })
        setRepliesMap(map)
      } else {
        setRepliesMap({})
      }

      const { data: resourcesData, error: resErr } = await supabase
        .from('hub_resources')
        .select('*, uploader:profiles(full_name)')
        .order('created_at', { ascending: false })
        .limit(100)
      if (resErr) throw resErr
      setResources(resourcesData || [])
    } catch (e: any) {
      toast.error('Load failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setLoading(false)
    }
  }

  const createPost = async () => {
    if (!postForm.title.trim() || !postForm.content.trim() || !profile) { toast.error('Title and content required'); return }
    const { error } = await supabase.from('posts').insert({
      author_id: profile.id,
      type: 'announcement',
      title: postForm.title,
      content: postForm.content,
      is_hub_post: true,
      class_id: null,
    })
    if (error) { toast.error('Failed to post'); return }
    toast.success('Posted to Instructor Hub')
    setShowCompose(false)
    setPostForm({ title: '', content: '' })
  }

  const addResource = async () => {
    if (!resourceForm.title.trim() || !resourceForm.resource_url.trim() || !profile) { toast.error('Title and URL required'); return }
    const { error } = await supabase.from('hub_resources').insert({
      uploader_id: profile.id,
      title: resourceForm.title,
      description: resourceForm.description || null,
      resource_url: resourceForm.resource_url,
    })
    if (error) { toast.error('Failed to add resource'); return }
    toast.success('Resource added')
    setShowResourceForm(false)
    setResourceForm({ title: '', description: '', resource_url: '' })
  }

  const postReply = async (postId: string) => {
    const text = replyTexts[postId]
    if (!text?.trim() || !profile) return
    const { data: parent, error: parentErr } = await supabase
      .from('posts').select('author_id, title, is_hub_post').eq('id', postId).single()
    if (parentErr) { toast.error('Failed to load post'); return }

    const { error } = await supabase.from('replies').insert({ post_id: postId, author_id: profile.id, content: text })
    if (error) { toast.error('Failed to reply'); return }
    setReplyTexts(prev => ({ ...prev, [postId]: '' }))

    // Notify the post author (if not self) AND, for hub posts, other instructors.
    const notifyTargets: string[] = []
    if (parent?.author_id && parent.author_id !== profile.id) notifyTargets.push(parent.author_id)
    if (parent?.is_hub_post) {
      const { data: others } = await supabase
        .from('profiles').select('id').eq('role', 'instructor').neq('id', profile.id)
      others?.forEach(o => { if (!notifyTargets.includes(o.id)) notifyTargets.push(o.id) })
    }
    if (notifyTargets.length > 0) {
      await supabase.from('notifications').insert(notifyTargets.map(uid => ({
        user_id: uid,
        message: `${profile.full_name} replied to "${parent?.title ?? 'a hub post'}"`,
        link: `/posts/${postId}`,
      })))
    }
  }

  const requestDelete = (id: string) => {
    if (confirmDelete === id) {
      // Confirmed — actually delete.
      supabase.from('posts').delete().eq('id', id).then(({ error }) => {
        if (error) toast.error('Delete failed')
        else toast.success('Deleted')
      })
      setConfirmDelete(null)
    } else {
      setConfirmDelete(id)
      setTimeout(() => setConfirmDelete(prev => prev === id ? null : prev), 3000)
    }
  }

  const requestResourceDelete = (id: string) => {
    if (confirmDelete === id) {
      supabase.from('hub_resources').delete().eq('id', id).then(({ error }) => {
        if (error) toast.error('Delete failed')
        else toast.success('Deleted')
      })
      setConfirmDelete(null)
    } else {
      setConfirmDelete(id)
      setTimeout(() => setConfirmDelete(prev => prev === id ? null : prev), 3000)
    }
  }

  return (
    <Layout title="Instructor Hub">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <Shield size={22} className="text-primary-400" aria-hidden="true" />
            Instructor Hub
          </h1>
          <p className="text-slate-400 text-sm mt-1">Private space for instructors only</p>
        </div>
      </div>

      <div className="flex gap-2 mb-6" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'discussion'}
          onClick={() => setTab('discussion')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            tab === 'discussion' ? 'bg-primary-600 text-white' : 'bg-card border border-border text-slate-400 hover:text-white'
          }`}
        >
          <MessageSquare size={14} aria-hidden="true" /> Discussion
        </button>
        <button
          role="tab"
          aria-selected={tab === 'resources'}
          onClick={() => setTab('resources')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
            tab === 'resources' ? 'bg-primary-600 text-white' : 'bg-card border border-border text-slate-400 hover:text-white'
          }`}
        >
          <BookMarked size={14} aria-hidden="true" /> Resource Library
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      ) : tab === 'discussion' ? (
        <>
          <button
            onClick={() => setShowCompose(true)}
            className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors mb-6"
          >
            <Plus size={14} aria-hidden="true" /> New Announcement
          </button>

          <div className="space-y-4">
            {posts.length === 0 && (
              <div className="card p-12 text-center">
                <Shield size={32} className="text-slate-600 mx-auto mb-2" aria-hidden="true" />
                <p className="text-slate-500">No posts yet. Start the conversation with other instructors.</p>
              </div>
            )}
            {posts.map(post => (
              <div key={post.id} className="card p-5">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="font-display font-semibold text-white">{post.title}</h3>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
                      <span>{post.author?.full_name ?? 'Unknown'}</span>
                      <span>·</span>
                      <span>{formatDistanceToNow(new Date(post.created_at), { addSuffix: true })}</span>
                    </div>
                  </div>
                  {post.author_id === profile?.id && (
                    <button
                      onClick={() => requestDelete(post.id)}
                      className={`text-slate-600 hover:text-red-400 transition-colors ${confirmDelete === post.id ? 'text-red-400' : ''}`}
                      aria-label={confirmDelete === post.id ? 'Confirm delete post' : 'Delete post'}
                      title={confirmDelete === post.id ? 'Click again to confirm' : 'Delete post'}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p className="text-sm text-slate-300 whitespace-pre-wrap mb-4">{post.content}</p>

                <div className="border-t border-border pt-3 space-y-3">
                  {(repliesMap[post.id] || []).map(reply => (
                    <div key={reply.id} className="flex gap-2">
                      <div className="w-7 h-7 rounded-full bg-primary-800 flex items-center justify-center text-xs text-white flex-shrink-0">
                        {reply.author?.full_name?.charAt(0).toUpperCase() ?? '?'}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-white">{reply.author?.full_name ?? 'Unknown'}</span>
                          <span className="text-xs text-slate-600">{formatDistanceToNow(new Date(reply.created_at), { addSuffix: true })}</span>
                        </div>
                        <p className="text-sm text-slate-400 whitespace-pre-wrap">{reply.content}</p>
                      </div>
                    </div>
                  ))}
                  <div className="flex gap-2 mt-2">
                    <input
                      value={replyTexts[post.id] || ''}
                      onChange={e => setReplyTexts(prev => ({ ...prev, [post.id]: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); postReply(post.id) } }}
                      placeholder="Reply..."
                      aria-label={`Reply to ${post.title}`}
                      className="flex-1 bg-surface border border-border rounded-lg px-3 py-1.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
                    />
                    <button
                      onClick={() => postReply(post.id)}
                      disabled={!replyTexts[post.id]?.trim()}
                      className="bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white p-1.5 rounded-lg transition-colors"
                      aria-label="Send reply"
                    >
                      <Send size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <button
            onClick={() => setShowResourceForm(true)}
            className="flex items-center gap-2 bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors mb-6"
          >
            <Plus size={14} aria-hidden="true" /> Add Resource
          </button>

          <div className="grid sm:grid-cols-2 gap-4">
            {resources.length === 0 && (
              <div className="col-span-full card p-12 text-center">
                <BookMarked size={32} className="text-slate-600 mx-auto mb-2" aria-hidden="true" />
                <p className="text-slate-500">No shared resources yet.</p>
              </div>
            )}
            {resources.map(res => (
              <div key={res.id} className="card p-5 glow-hover">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h3 className="font-display font-semibold text-white">{res.title}</h3>
                  {res.uploader_id === profile?.id && (
                    <button
                      onClick={() => requestResourceDelete(res.id)}
                      className={`text-slate-600 hover:text-red-400 transition-colors flex-shrink-0 ${confirmDelete === res.id ? 'text-red-400' : ''}`}
                      aria-label={confirmDelete === res.id ? 'Confirm delete resource' : 'Delete resource'}
                      title={confirmDelete === res.id ? 'Click again to confirm' : 'Delete resource'}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>
                {res.description && <p className="text-sm text-slate-400 mb-3">{res.description}</p>}
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-600">by {res.uploader?.full_name ?? 'Unknown'}</span>
                  <a href={res.resource_url} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs bg-primary-600/20 hover:bg-primary-600/40 text-primary-400 px-3 py-1.5 rounded-lg transition-colors">
                    <ExternalLink size={11} aria-hidden="true" /> Open
                  </a>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {showCompose && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-label="New announcement">
          <div className="card w-full max-w-lg">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 className="font-display font-bold text-white">New Announcement</h2>
              <button onClick={() => setShowCompose(false)} className="text-slate-500 hover:text-white" aria-label="Close">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <label htmlFor="hub-title" className="sr-only">Title</label>
              <input
                id="hub-title"
                value={postForm.title}
                onChange={e => setPostForm({ ...postForm, title: e.target.value })}
                placeholder="Title..."
                className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
              />
              <label htmlFor="hub-content" className="sr-only">Content</label>
              <textarea
                id="hub-content"
                value={postForm.content}
                onChange={e => setPostForm({ ...postForm, content: e.target.value })}
                placeholder="Write your announcement..."
                rows={5}
                className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none"
              />
              <button onClick={createPost} className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-2.5 rounded-lg transition-colors text-sm">
                Post
              </button>
            </div>
          </div>
        </div>
      )}

      {showResourceForm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-label="Add resource">
          <div className="card w-full max-w-lg">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h2 className="font-display font-bold text-white">Add Resource</h2>
              <button onClick={() => setShowResourceForm(false)} className="text-slate-500 hover:text-white" aria-label="Close">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <label htmlFor="res-title" className="sr-only">Resource title</label>
              <input
                id="res-title"
                value={resourceForm.title}
                onChange={e => setResourceForm({ ...resourceForm, title: e.target.value })}
                placeholder="Resource title..."
                className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
              />
              <label htmlFor="res-desc" className="sr-only">Description</label>
              <textarea
                id="res-desc"
                value={resourceForm.description}
                onChange={e => setResourceForm({ ...resourceForm, description: e.target.value })}
                placeholder="Description (optional)..."
                rows={3}
                className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none"
              />
              <label htmlFor="res-url" className="sr-only">Resource URL</label>
              <input
                id="res-url"
                type="url"
                value={resourceForm.resource_url}
                onChange={e => setResourceForm({ ...resourceForm, resource_url: e.target.value })}
                placeholder="https://..."
                className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
              />
              <button onClick={addResource} className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-2.5 rounded-lg transition-colors text-sm">
                Add Resource
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
