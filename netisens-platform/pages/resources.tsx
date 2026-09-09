import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Post } from '@/lib/supabase'
import { BookMarked, ExternalLink, Search } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'

export default function Resources() {
  const { profile } = useAuth()
  const [resources, setResources] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!profile) return
    loadResources()
  }, [profile])

  const loadResources = async () => {
    if (!profile?.class_id) { setLoading(false); return }
    try {
      const { data, error } = await supabase
        .from('posts')
        .select('*, author:profiles(full_name)')
        .eq('type', 'resource')
        .eq('class_id', profile.class_id)
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw error
      setResources(data || [])
    } catch (e: any) {
      console.warn('resources load failed:', e?.message)
    } finally {
      setLoading(false)
    }
  }

  const filtered = resources.filter(r =>
    !search || r.title.toLowerCase().includes(search.toLowerCase()) || r.content.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <Layout title="Resources">
      <div className="mb-6">
        <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
          <BookMarked size={22} aria-hidden="true" />
          Resources
        </h1>
        <p className="text-slate-400 text-sm mt-1">Books, links, and materials from your instructor</p>
      </div>

      <div className="relative mb-6">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search resources..."
          aria-label="Search resources"
          className="w-full bg-card border border-border rounded-lg pl-9 pr-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-primary-500"
        />
      </div>

      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading resources">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-12 text-center">
          <BookMarked size={32} className="text-slate-600 mx-auto mb-2" aria-hidden="true" />
          <p className="text-slate-500">No resources yet</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {filtered.map(res => (
            <div key={res.id} className="card p-5 glow-hover flex flex-col">
              <div className="flex items-start gap-3 mb-3">
                <div className="text-2xl flex-shrink-0" aria-hidden="true">📚</div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-display font-semibold text-white mb-1">{res.title}</h3>
                  <p className="text-sm text-slate-400 line-clamp-3">{res.content}</p>
                </div>
              </div>
              <div className="flex items-center justify-between mt-auto pt-3 border-t border-border">
                <span className="text-xs text-slate-600">
                  {formatDistanceToNow(new Date(res.created_at), { addSuffix: true })}
                </span>
                {res.resource_url && (
                  <a
                    href={res.resource_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs bg-primary-600/20 hover:bg-primary-600/40 text-primary-400 px-3 py-1.5 rounded-lg transition-colors"
                  >
                    <ExternalLink size={11} aria-hidden="true" /> Open
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Layout>
  )
}