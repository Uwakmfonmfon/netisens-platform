import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import { useAuth } from '@/pages/_app'
import { supabase } from '@/lib/supabase'
import toast from 'react-hot-toast'
import Head from 'next/head'
import { GraduationCap } from 'lucide-react'

export default function SetupClass() {
  const { profile, loading: authLoading } = useAuth()
  const router = useRouter()
  const [form, setForm] = useState({ name: '', class_code: '', description: '' })
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (authLoading) return
    if (!profile) { router.push('/'); return }
    if (profile.role !== 'instructor') { router.push('/dashboard'); return }
    checkExisting()
  }, [profile, authLoading])

  const checkExisting = async () => {
    if (!profile) return
    const { data } = await supabase.from('classes').select('id').eq('instructor_id', profile.id).maybeSingle()
    if (data) router.push('/dashboard')
  }

  const createClass = async () => {
    if (!profile) return
    if (!form.name.trim()) { toast.error('Class name is required'); return }
    if (!form.class_code.trim()) { toast.error('Class code is required'); return }

    setSubmitting(true)
    try {
      const { data: existing } = await supabase.from('classes').select('id').eq('class_code', form.class_code.toUpperCase()).maybeSingle()
      if (existing) {
        toast.error('That class code is already taken. Pick another.')
        return
      }

      const { error } = await supabase.from('classes').insert({
        instructor_id: profile.id,
        name: form.name,
        class_code: form.class_code.toUpperCase(),
        description: form.description || null,
      })

      if (error) {
        // Unique constraint violation (race condition)
        if (error.code === '23505') toast.error('That class code is already taken.')
        else toast.error('Failed to create class: ' + error.message)
        return
      }

      toast.success('Class created!')
      router.push('/dashboard')
    } catch (e: any) {
      toast.error('Failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Head><title>Set Up Your Class - Netisens</title></Head>
      <div className="min-h-screen grid-bg flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary-600 mb-4">
              <GraduationCap size={28} className="text-white" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-display font-bold text-white">Set Up Your Class</h1>
            <p className="text-slate-400 mt-1 text-sm">One last step before you start teaching</p>
          </div>

          <div className="card p-8 space-y-4">
            <div>
              <label className="block text-sm text-slate-400 mb-1" htmlFor="class-name">Class Name</label>
              <input
                id="class-name"
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Frontend Web Dev — Cohort 1"
                className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-primary-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm text-slate-400 mb-1" htmlFor="class-code">Class Join Code</label>
              <input
                id="class-code"
                value={form.class_code}
                onChange={e => setForm({ ...form, class_code: e.target.value.toUpperCase() })}
                placeholder="e.g. WAKKY-A1"
                className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-primary-500 text-sm font-mono"
              />
              <p className="text-xs text-slate-600 mt-1">Students will use this code to join your class directly.</p>
            </div>

            <div>
              <label className="block text-sm text-slate-400 mb-1" htmlFor="class-desc">Description (optional)</label>
              <textarea
                id="class-desc"
                value={form.description}
                onChange={e => setForm({ ...form, description: e.target.value })}
                placeholder="A short description of your class..."
                rows={3}
                className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-primary-500 text-sm resize-none"
              />
            </div>

            <button
              onClick={createClass}
              disabled={submitting}
              className="w-full bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-medium py-3 rounded-lg transition-colors mt-2"
            >
              {submitting ? 'Creating...' : 'Create My Class'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}