import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Profile, type ClassRoom } from '@/lib/supabase'
import { Users, BookOpen, ArrowLeft, MessageSquare } from 'lucide-react'
import Link from 'next/link'

export default function InstructorProfile() {
  const router = useRouter()
  const { id } = router.query
  const { profile: me } = useAuth()
  const [instructor, setInstructor] = useState<Profile | null>(null)
  const [classInfo, setClassInfo] = useState<ClassRoom | null>(null)
  const [studentCount, setStudentCount] = useState(0)
  const [postCount, setPostCount] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!id) return
    load()
  }, [id])

  const load = async () => {
    try {
      const { data: inst, error: instErr } = await supabase.from('profiles').select('*').eq('id', id).single()
      if (instErr) throw instErr
      setInstructor(inst)

      const { data: cls, error: clsErr } = await supabase.from('classes').select('*').eq('instructor_id', id).maybeSingle()
      if (clsErr) throw clsErr
      setClassInfo(cls)

      if (cls) {
        const [{ count: students, error: sErr }, { count: posts, error: pErr }] = await Promise.all([
          supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('class_id', cls.id),
          supabase.from('posts').select('*', { count: 'exact', head: true }).eq('class_id', cls.id),
        ])
        if (sErr) throw sErr
        if (pErr) throw pErr
        setStudentCount(students || 0)
        setPostCount(posts || 0)
      }
    } catch (e: any) {
      console.warn('instructor load failed:', e?.message)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <Layout title="Instructor">
        <div className="flex justify-center py-16" role="status" aria-label="Loading">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      </Layout>
    )
  }

  if (!instructor) {
    return <Layout title="Instructor"><div className="text-center py-16 text-slate-500">Instructor not found</div></Layout>
  }

  return (
    <Layout title="Instructor">
      <Link href="/students" className="flex items-center gap-1 text-slate-500 hover:text-white text-sm mb-6 transition-colors">
        <ArrowLeft size={14} aria-hidden="true" /> Back
      </Link>

      <div className="card p-6 mb-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-primary-600 flex items-center justify-center text-2xl font-display font-bold text-white">
            {instructor.full_name?.charAt(0).toUpperCase() ?? '?'}
          </div>
          <div>
            <h1 className="text-xl font-display font-bold text-white">{instructor.full_name}</h1>
            <span className="text-xs bg-primary-600/20 text-primary-400 px-2 py-0.5 rounded-full">Instructor</span>
          </div>
        </div>
        {instructor.bio && <p className="text-sm text-slate-400 italic mt-4">"{instructor.bio}"</p>}

        {me && me.id !== instructor.id && (
          <Link href="/messages"
            className="inline-flex items-center gap-2 mt-4 text-sm bg-primary-600/20 hover:bg-primary-600/40 text-primary-400 px-4 py-2 rounded-lg transition-colors">
            <MessageSquare size={14} aria-hidden="true" /> Message
          </Link>
        )}
      </div>

      {classInfo ? (
        <div className="card p-6">
          <h2 className="font-display font-semibold text-white mb-1">{classInfo.name}</h2>
          {classInfo.description && <p className="text-sm text-slate-400 mb-4">{classInfo.description}</p>}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-surface rounded-lg p-4 text-center">
              <Users size={18} className="text-primary-400 mx-auto mb-1" aria-hidden="true" />
              <div className="text-xl font-bold text-white">{studentCount}</div>
              <div className="text-xs text-slate-500">Students</div>
            </div>
            <div className="bg-surface rounded-lg p-4 text-center">
              <BookOpen size={18} className="text-primary-400 mx-auto mb-1" aria-hidden="true" />
              <div className="text-xl font-bold text-white">{postCount}</div>
              <div className="text-xs text-slate-500">Posts</div>
            </div>
          </div>
        </div>
      ) : (
        <div className="card p-6 text-center text-slate-500 text-sm">
          This instructor hasn't set up a class yet.
        </div>
      )}
    </Layout>
  )
}