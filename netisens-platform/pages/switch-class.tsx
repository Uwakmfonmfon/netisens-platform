import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type ClassRoom, type ClassSwitchRequest } from '@/lib/supabase'
import toast from 'react-hot-toast'
import { Search, ArrowRightLeft, Clock, CheckCircle, XCircle } from 'lucide-react'

export default function SwitchClass() {
  const { profile } = useAuth()
  const router = useRouter()
  const [classes, setClasses] = useState<ClassRoom[]>([])
  const [search, setSearch] = useState('')
  const [myRequests, setMyRequests] = useState<ClassSwitchRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [reason, setReason] = useState('')
  const [selectedClass, setSelectedClass] = useState<ClassRoom | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!profile) return
    if (profile.role !== 'student') { router.push('/dashboard'); return }
    loadData()
  }, [profile])

  const loadData = async () => {
    if (!profile) return
    try {
      const [{ data: cls, error: clsErr }, { data: reqs, error: reqsErr }] = await Promise.all([
        supabase.from('classes').select('*, instructor:profiles(full_name)')
          .neq('id', profile.class_id || '')
          .order('name')
          .limit(100),
        supabase.from('class_switch_requests').select('*, requested_class:classes(name)')
          .eq('student_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(50),
      ])
      if (clsErr) throw clsErr
      if (reqsErr) throw reqsErr
      setClasses(cls || [])
      setMyRequests(reqs || [])
    } catch (e: any) {
      toast.error('Failed to load: ' + (e?.message ?? 'unknown error'))
    } finally {
      setLoading(false)
    }
  }

  const submitRequest = async () => {
    if (!selectedClass || !profile) return
    const pending = myRequests.find(r => r.status === 'pending')
    if (pending) { toast.error('You already have a pending request'); return }

    setSubmitting(true)
    try {
      const { error } = await supabase.from('class_switch_requests').insert({
        student_id: profile.id,
        current_class_id: profile.class_id || null,
        requested_class_id: selectedClass.id,
        reason: reason || null,
      })
      if (error) { toast.error('Failed to submit request'); return }

      await supabase.from('notifications').insert({
        user_id: selectedClass.instructor_id,
        message: `${profile.full_name} requested to join your class`,
        link: '/students',
      })

      toast.success('Request sent! Waiting for instructor approval.')
      setSelectedClass(null)
      setReason('')
      await loadData()
    } catch (e: any) {
      toast.error('Failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setSubmitting(false)
    }
  }

  const filtered = classes.filter(c =>
    !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.instructor?.full_name?.toLowerCase().includes(search.toLowerCase())
  )

  const statusIcon = {
    pending: <Clock size={12} className="text-yellow-400" aria-hidden="true" />,
    approved: <CheckCircle size={12} className="text-green-400" aria-hidden="true" />,
    denied: <XCircle size={12} className="text-red-400" aria-hidden="true" />,
  }

  return (
    <Layout title="Switch Class">
      <div className="mb-6">
        <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
          <ArrowRightLeft size={22} aria-hidden="true" />
          Switch Class
        </h1>
        <p className="text-slate-400 text-sm mt-1">Request to join a different instructor's class</p>
      </div>

      {myRequests.length > 0 && (
        <div className="card p-4 mb-6">
          <h2 className="text-xs text-slate-500 uppercase tracking-wide font-medium mb-3">My Requests</h2>
          <div className="space-y-2">
            {myRequests.map(req => (
              <div key={req.id} className="flex items-center justify-between text-sm">
                <span className="text-white">{req.requested_class?.name ?? 'Unknown class'}</span>
                <span className="flex items-center gap-1 text-xs capitalize">
                  {statusIcon[req.status]} {req.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      ) : (
        <>
          <div className="relative mb-4">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search classes..."
              aria-label="Search classes"
              className="w-full bg-card border border-border rounded-lg pl-9 pr-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-primary-500"
            />
          </div>

          <div className="space-y-2">
            {filtered.map(c => (
              <button
                key={c.id}
                onClick={() => setSelectedClass(c)}
                aria-pressed={selectedClass?.id === c.id}
                className={`w-full flex items-center gap-3 card p-4 text-left transition-all ${
                  selectedClass?.id === c.id ? 'border-primary-500' : 'glow-hover'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-primary-700 flex items-center justify-center text-white font-medium flex-shrink-0">
                  {c.name?.charAt(0).toUpperCase() ?? '?'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-white truncate">{c.name}</div>
                  <div className="text-xs text-slate-500">by {c.instructor?.full_name ?? 'Unknown'}</div>
                </div>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="text-sm text-slate-500 text-center py-8">No other classes available</p>
            )}
          </div>

          {selectedClass && (
            <div className="card p-5 mt-6">
              <h3 className="font-display font-semibold text-white mb-3">
                Request to join "{selectedClass.name}"
              </h3>
              <label htmlFor="switch-reason" className="sr-only">Reason</label>
              <textarea
                id="switch-reason"
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="Reason (optional)..."
                rows={3}
                className="w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none mb-3"
              />
              <button
                onClick={submitRequest}
                disabled={submitting}
                className="w-full bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-medium py-2.5 rounded-lg transition-colors text-sm"
              >
                {submitting ? 'Sending...' : 'Send Request'}
              </button>
            </div>
          )}
        </>
      )}
    </Layout>
  )
}