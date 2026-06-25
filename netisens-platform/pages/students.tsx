import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Profile, type ClassSwitchRequest } from '@/lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'
import { Users, Search, Clock, Zap, ShieldCheck, ShieldOff, ArrowRightLeft, Check, X } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import toast from 'react-hot-toast'

const RANK_COLORS: Record<string, string> = {
  'Novice': '#9ca3af', 'Apprentice': '#60a5fa', 'Scholar': '#34d399',
  'Expert': '#a78bfa', 'Master': '#f59e0b', 'Elite': '#f43f5e',
}

export default function StudentsPage() {
  const { profile } = useAuth()
  const router = useRouter()
  const [students, setStudents] = useState<Profile[]>([])
  const [otherInstructors, setOtherInstructors] = useState<Profile[]>([])
  const [myClassName, setMyClassName] = useState('')
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Profile | null>(null)
  const [studentStats, setStudentStats] = useState<Record<string, { submissions: number; replies: number }>>({})
  const [pointsForm, setPointsForm] = useState({ amount: '', reason: '' })
  const [switchRequests, setSwitchRequests] = useState<ClassSwitchRequest[]>([])
  const [myClassId, setMyClassId] = useState<string | null>(null)

  useEffect(() => {
    if (!profile) return
    if (profile.role !== 'instructor') { router.push('/dashboard'); return }
    loadStudents()
  }, [profile])

  const loadStudents = async () => {
    const { data: myClass } = await supabase.from('classes').select('id, name').eq('instructor_id', profile!.id).maybeSingle()
    if (!myClass) { setLoading(false); return }
    setMyClassName(myClass.name)
    setMyClassId(myClass.id)

    const { data } = await supabase.from('profiles').select('*').eq('role', 'student').eq('class_id', myClass.id).order('points', { ascending: false })
    if (data) {
      setStudents(data)
      const stats: Record<string, { submissions: number; replies: number }> = {}
      await Promise.all(data.map(async s => {
        const [{ count: subs }, { count: reps }] = await Promise.all([
          supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('student_id', s.id),
          supabase.from('replies').select('*', { count: 'exact', head: true }).eq('author_id', s.id),
        ])
        stats[s.id] = { submissions: subs || 0, replies: reps || 0 }
      }))
      setStudentStats(stats)
    }

    const { data: instructors } = await supabase.from('profiles').select('*').eq('role', 'instructor').neq('id', profile!.id)
    setOtherInstructors(instructors || [])

    const { data: requests } = await supabase
      .from('class_switch_requests')
      .select('*, student:profiles(full_name, email)')
      .eq('requested_class_id', myClass.id)
      .eq('status', 'pending')
    setSwitchRequests(requests || [])

    setLoading(false)
  }

  const resolveSwitchRequest = async (req: ClassSwitchRequest, approve: boolean) => {
    await supabase.from('class_switch_requests').update({
      status: approve ? 'approved' : 'denied',
      resolved_at: new Date().toISOString(),
    }).eq('id', req.id)

    if (approve) {
      await supabase.from('profiles').update({ class_id: myClassId }).eq('id', req.student_id)
    }

    await supabase.from('notifications').insert({
      user_id: req.student_id,
      message: approve
        ? `Your request to join ${myClassName} was approved!`
        : `Your request to join ${myClassName} was denied.`,
    })

    toast.success(approve ? 'Student added to your class' : 'Request denied')
    loadStudents()
  }

  const awardPoints = async () => {
    if (!selected) return
    const amount = parseInt(pointsForm.amount)
    if (isNaN(amount) || amount === 0) { toast.error('Enter a valid points amount'); return }
    
    const { data: current } = await supabase.from('profiles').select('points').eq('id', selected.id).single()
    if (!current) return
    
    const newPoints = Math.max(0, current.points + amount)
    await supabase.from('profiles').update({ points: newPoints }).eq('id', selected.id)
    
    await supabase.from('notifications').insert({
      user_id: selected.id,
      message: `Instructor ${amount > 0 ? 'awarded' : 'deducted'} ${Math.abs(amount)} points${pointsForm.reason ? ': ' + pointsForm.reason : ''}`,
    })
    
    toast.success(`${amount > 0 ? '+' : ''}${amount} points applied`)
    setPointsForm({ amount: '', reason: '' })
    setSelected(null)
    loadStudents()
  }

  const filtered = students.filter(s =>
    !search || s.full_name.toLowerCase().includes(search.toLowerCase()) || s.email.toLowerCase().includes(search.toLowerCase())
  )

  const filteredInstructors = otherInstructors.filter(s =>
    !search || s.full_name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <Layout title="Students">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <Users size={22} />
            {myClassName || 'My Class'}
          </h1>
          <p className="text-slate-400 text-sm mt-1">{filtered.length} student{filtered.length !== 1 ? 's' : ''} enrolled</p>
        </div>
      </div>

      {/* Search */}
      <div className="relative mb-6">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search your students..."
          className="w-full bg-card border border-border rounded-lg pl-9 pr-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-primary-500"
        />
      </div>

      {/* Pending switch requests */}
      {switchRequests.length > 0 && (
        <div className="card p-4 mb-6 border-primary-500/30">
          <h2 className="text-sm font-medium text-white mb-3 flex items-center gap-2">
            <ArrowRightLeft size={14} className="text-primary-400" />
            Class Switch Requests ({switchRequests.length})
          </h2>
          <div className="space-y-2">
            {switchRequests.map(req => (
              <div key={req.id} className="flex items-center gap-3 bg-surface rounded-lg p-3">
                <div className="w-8 h-8 rounded-full bg-primary-700 flex items-center justify-center text-xs text-white flex-shrink-0">
                  {(req as any).student?.full_name?.charAt(0)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-white truncate">{(req as any).student?.full_name}</div>
                  {req.reason && <div className="text-xs text-slate-500 truncate">"{req.reason}"</div>}
                </div>
                <button onClick={() => resolveSwitchRequest(req, true)}
                  className="flex items-center gap-1 text-xs bg-green-600 hover:bg-green-700 text-white px-2.5 py-1.5 rounded-lg transition-colors">
                  <Check size={12} /> Approve
                </button>
                <button onClick={() => resolveSwitchRequest(req, false)}
                  className="flex items-center gap-1 text-xs bg-red-500/10 hover:bg-red-500/20 text-red-400 px-2.5 py-1.5 rounded-lg transition-colors">
                  <X size={12} /> Deny
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin" />
        </div>
      ) : !myClassName ? (
        <div className="card p-12 text-center">
          <p className="text-slate-500">Set up your class first to see your students.</p>
        </div>
      ) : (
        <>
          {/* Students Section */}
          <div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map(student => (
                <button
                  key={student.id}
                  onClick={() => setSelected(student)}
                  className="card p-5 text-left glow-hover transition-all"
                >
                  <div className="flex items-start gap-3 mb-4">
                    <div className="w-11 h-11 rounded-full bg-primary-700 flex items-center justify-center text-lg font-display font-bold text-white flex-shrink-0">
                      {student.full_name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-white truncate">{student.full_name}</div>
                      <div className="text-xs text-slate-500 truncate">{student.email}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mb-3">
                    <Zap size={12} style={{ color: RANK_COLORS[student.rank_title] }} />
                    <span className="text-sm font-medium" style={{ color: RANK_COLORS[student.rank_title] }}>
                      {student.rank_title}
                    </span>
                    <span className="text-xs text-slate-600 ml-auto font-mono">{student.points} pts</span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-surface rounded-lg p-2">
                      <div className="text-sm font-bold text-white">{studentStats[student.id]?.submissions || 0}</div>
                      <div className="text-xs text-slate-600">submitted</div>
                    </div>
                    <div className="bg-surface rounded-lg p-2">
                      <div className="text-sm font-bold text-white">{studentStats[student.id]?.replies || 0}</div>
                      <div className="text-xs text-slate-600">replies</div>
                    </div>
                    <div className="bg-surface rounded-lg p-2">
                      <div className="text-sm font-bold text-white">{student.streak_days}</div>
                      <div className="text-xs text-slate-600">streak</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 mt-3">
                    <Clock size={10} className="text-slate-600" />
                    <span className="text-xs text-slate-600">
                      Active {formatDistanceToNow(new Date(student.last_active || student.created_at), { addSuffix: true })}
                    </span>
                  </div>
                </button>
              ))}
              {filtered.length === 0 && (
                <div className="col-span-full text-center py-12 text-slate-500">
                  No students found
                </div>
              )}
            </div>
          </div>

          {/* Fellow Instructors (read-only directory) */}
          {filteredInstructors.length > 0 && (
            <div className="mt-10">
              <h2 className="text-xs text-slate-500 uppercase tracking-wide font-medium mb-3">
                Other Instructors
              </h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredInstructors.map(inst => (
                  <Link
                    key={inst.id}
                    href={`/instructor/${inst.id}`}
                    className="card p-4 flex items-center gap-3 glow-hover transition-all"
                  >
                    <div className="w-10 h-10 rounded-full bg-primary-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                      {inst.full_name.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">{inst.full_name}</div>
                      <div className="text-xs text-slate-500">Instructor</div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Student Detail Modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="card w-full max-w-md">
            <div className="p-5 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-primary-700 flex items-center justify-center text-xl font-display font-bold text-white">
                  {selected.full_name.charAt(0)}
                </div>
                <div>
                  <div className="font-display font-bold text-white">{selected.full_name}</div>
                  <div className="text-xs text-slate-400">{selected.email}</div>
                </div>
              </div>
              <button onClick={() => setSelected(null)} className="text-slate-500 hover:text-white text-xl">&times;</button>
            </div>
            <div className="p-5 space-y-4">
              {/* Rank & Points */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-surface rounded-lg p-3 text-center">
                  <div className="text-2xl font-bold font-mono text-accent">{selected.points}</div>
                  <div className="text-xs text-slate-500 mt-0.5">Total Points</div>
                </div>
                <div className="bg-surface rounded-lg p-3 text-center">
                  <div className="text-lg font-display font-bold" style={{ color: RANK_COLORS[selected.rank_title] }}>
                    {selected.rank_title}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Current Rank</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { label: 'Submissions', value: studentStats[selected.id]?.submissions || 0 },
                  { label: 'Replies', value: studentStats[selected.id]?.replies || 0 },
                  { label: 'Streak', value: `${selected.streak_days}d` },
                ].map(({ label, value }) => (
                  <div key={label} className="bg-surface rounded-lg p-2">
                    <div className="text-sm font-bold text-white">{value}</div>
                    <div className="text-xs text-slate-600">{label}</div>
                  </div>
                ))}
              </div>

              {selected.bio && (
                <div className="bg-surface rounded-lg p-3">
                  <p className="text-sm text-slate-400 italic">"{selected.bio}"</p>
                </div>
              )}

              {/* Award/Deduct Points */}
              <div className="border-t border-border pt-4">
                <div className="text-xs text-slate-400 mb-2 font-medium uppercase tracking-wide">Adjust Points</div>
                <div className="flex gap-2 mb-2">
                  <input
                    type="number"
                    value={pointsForm.amount}
                    onChange={e => setPointsForm({ ...pointsForm, amount: e.target.value })}
                    placeholder="e.g. 50 or -10"
                    className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
                  />
                  <button
                    onClick={awardPoints}
                    className="bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 rounded-lg text-sm transition-colors"
                  >
                    Apply
                  </button>
                </div>
                <input
                  value={pointsForm.reason}
                  onChange={e => setPointsForm({ ...pointsForm, reason: e.target.value })}
                  placeholder="Reason (optional)"
                  className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
