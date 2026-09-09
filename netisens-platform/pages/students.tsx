import { useEffect, useState } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Profile, type ClassSwitchRequest, RANK_COLORS } from '@/lib/supabase'
import { useRouter } from 'next/router'
import Link from 'next/link'
import { Users, Search, Clock, Zap, ArrowRightLeft, Check, X } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import toast from 'react-hot-toast'

type StudentStats = { submissions: number; replies: number }

export default function StudentsPage() {
  const { profile } = useAuth()
  const router = useRouter()
  const [students, setStudents] = useState<Profile[]>([])
  const [otherInstructors, setOtherInstructors] = useState<Profile[]>([])
  const [myClassName, setMyClassName] = useState('')
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Profile | null>(null)
  const [studentStats, setStudentStats] = useState<Record<string, StudentStats>>({})
  const [pointsForm, setPointsForm] = useState({ amount: '', reason: '' })
  const [switchRequests, setSwitchRequests] = useState<ClassSwitchRequest[]>([])
  const [myClassId, setMyClassId] = useState<string | null>(null)
  const [resolvingId, setResolvingId] = useState<string | null>(null)
  const [awarding, setAwarding] = useState(false)
  const [confirmAction, setConfirmAction] = useState<{ id: string; type: 'award' } | null>(null)

  useEffect(() => {
    if (!profile) return
    if (profile.role !== 'instructor') { router.push('/dashboard'); return }
    loadStudents()
  }, [profile])

  const loadStudents = async () => {
    if (!profile) return
    try {
      const { data: myClass, error: clsErr } = await supabase
        .from('classes').select('id, name').eq('instructor_id', profile.id).maybeSingle()
      if (clsErr) throw clsErr
      if (!myClass) { setLoading(false); return }
      setMyClassName(myClass.name)
      setMyClassId(myClass.id)

      const { data, error } = await supabase.from('profiles').select('*')
        .eq('role', 'student').eq('class_id', myClass.id)
        .order('points', { ascending: false })
        .limit(500)
      if (error) throw error
      setStudents(data || [])

      // Batch fetch stats: get all submissions and replies for this class in two queries.
      if (data && data.length > 0) {
        const studentIds = data.map(s => s.id)
        const [{ data: subs, error: subsErr }, { data: reps, error: repsErr }] = await Promise.all([
          supabase.from('submissions').select('student_id').in('student_id', studentIds),
          supabase.from('replies').select('author_id').in('author_id', studentIds),
        ])
        if (subsErr) throw subsErr
        if (repsErr) throw repsErr
        const stats: Record<string, StudentStats> = {}
        data.forEach(s => { stats[s.id] = { submissions: 0, replies: 0 } })
        ;(subs || []).forEach(row => {
          if (stats[row.student_id]) stats[row.student_id].submissions++
        })
        ;(reps || []).forEach(row => {
          if (stats[row.author_id]) stats[row.author_id].replies++
        })
        setStudentStats(stats)
      } else {
        setStudentStats({})
      }

      const { data: instructors, error: instErr } = await supabase
        .from('profiles').select('*').eq('role', 'instructor').neq('id', profile.id).limit(200)
      if (instErr) throw instErr
      setOtherInstructors(instructors || [])

      const { data: requests, error: reqErr } = await supabase
        .from('class_switch_requests')
        .select('*, student:profiles(full_name, email)')
        .eq('requested_class_id', myClass.id)
        .eq('status', 'pending')
        .limit(100)
      if (reqErr) throw reqErr
      setSwitchRequests(requests || [])
    } catch (e: any) {
      toast.error('Failed to load: ' + (e?.message ?? 'unknown error'))
    } finally {
      setLoading(false)
    }
  }

  const resolveSwitchRequest = async (req: ClassSwitchRequest, approve: boolean) => {
    setResolvingId(req.id)
    try {
      const { error: upErr } = await supabase.from('class_switch_requests').update({
        status: approve ? 'approved' : 'denied',
        resolved_at: new Date().toISOString(),
      }).eq('id', req.id)
      if (upErr) throw upErr

      if (approve) {
        const { error: profErr } = await supabase.from('profiles').update({ class_id: myClassId }).eq('id', req.student_id)
        if (profErr) throw profErr
      }

      await supabase.from('notifications').insert({
        user_id: req.student_id,
        message: approve
          ? `Your request to join ${myClassName} was approved!`
          : `Your request to join ${myClassName} was denied.`,
        link: '/switch-class',
      })

      toast.success(approve ? 'Student added to your class' : 'Request denied')
      await loadStudents()
    } catch (e: any) {
      toast.error('Failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setResolvingId(null)
    }
  }

  const awardPoints = async () => {
    if (!selected) return
    const amount = parseInt(pointsForm.amount)
    if (isNaN(amount) || amount === 0) { toast.error('Enter a valid points amount'); return }
    if (amount < 0 && !pointsForm.reason.trim()) {
      toast.error('Reason required for deductions')
      return
    }
    setAwarding(true)
    try {
      // Use atomic RPC; fall back to read-then-write if it doesn't exist.
      const { error: rpcErr } = await supabase.rpc('increment_points', { user_id: selected.id, delta: amount })
      if (rpcErr) {
        const { data: cur, error: readErr } = await supabase.from('profiles').select('points').eq('id', selected.id).maybeSingle()
        if (readErr) throw readErr
        if (!cur) { toast.error('Student not found'); return }
        await supabase.from('profiles').update({ points: Math.max(0, cur.points + amount) }).eq('id', selected.id)
      }

      await supabase.from('notifications').insert({
        user_id: selected.id,
        message: `Instructor ${amount > 0 ? 'awarded' : 'deducted'} ${Math.abs(amount)} points${pointsForm.reason ? ': ' + pointsForm.reason : ''}`,
        link: '/profile',
      })

      toast.success(`${amount > 0 ? '+' : ''}${amount} points applied`)
      setPointsForm({ amount: '', reason: '' })
      setSelected(null)
      setConfirmAction(null)
      await loadStudents()
    } catch (e: any) {
      toast.error('Failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setAwarding(false)
    }
  }

  const handleAwardClick = () => {
    const amount = parseInt(pointsForm.amount)
    if (isNaN(amount) || amount === 0) { toast.error('Enter a valid points amount'); return }
    if (amount < 0 && !confirmAction) {
      // Require explicit confirmation for deductions
      setConfirmAction({ id: selected?.id ?? '', type: 'award' })
      return
    }
    awardPoints()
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
            <Users size={22} aria-hidden="true" />
            {myClassName || 'My Class'}
          </h1>
          <p className="text-slate-400 text-sm mt-1">{filtered.length} student{filtered.length !== 1 ? 's' : ''} enrolled</p>
        </div>
      </div>

      {/* Search */}
      <div className="relative mb-6">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search your students..."
          aria-label="Search students"
          className="w-full bg-card border border-border rounded-lg pl-9 pr-4 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-primary-500"
        />
      </div>

      {/* Pending switch requests */}
      {switchRequests.length > 0 && (
        <div className="card p-4 mb-6 border-primary-500/30">
          <h2 className="text-sm font-medium text-white mb-3 flex items-center gap-2">
            <ArrowRightLeft size={14} className="text-primary-400" aria-hidden="true" />
            Class Switch Requests ({switchRequests.length})
          </h2>
          <div className="space-y-2">
            {switchRequests.map(req => (
              <div key={req.id} className="flex items-center gap-3 bg-surface rounded-lg p-3">
                <div className="w-8 h-8 rounded-full bg-primary-700 flex items-center justify-center text-xs text-white flex-shrink-0">
                  {req.student?.full_name?.charAt(0).toUpperCase() ?? '?'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-white truncate">{req.student?.full_name ?? 'Student'}</div>
                  {req.reason && <div className="text-xs text-slate-500 truncate">"{req.reason}"</div>}
                </div>
                <button
                  onClick={() => resolveSwitchRequest(req, true)}
                  disabled={resolvingId === req.id}
                  className="flex items-center gap-1 text-xs bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white px-2.5 py-1.5 rounded-lg transition-colors"
                  aria-label="Approve request"
                >
                  <Check size={12} aria-hidden="true" /> Approve
                </button>
                <button
                  onClick={() => resolveSwitchRequest(req, false)}
                  disabled={resolvingId === req.id}
                  className="flex items-center gap-1 text-xs bg-red-500/10 hover:bg-red-500/20 text-red-400 px-2.5 py-1.5 rounded-lg transition-colors"
                  aria-label="Deny request"
                >
                  <X size={12} aria-hidden="true" /> Deny
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Loading">
          <div className="w-8 h-8 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none" />
        </div>
      ) : !myClassName ? (
        <div className="card p-12 text-center">
          <p className="text-slate-500">Set up your class first to see your students.</p>
          <Link href="/setup-class" className="text-primary-400 text-sm hover:underline mt-2 inline-block">
            Go to setup →
          </Link>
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
                  aria-label={`View ${student.full_name}`}
                >
                  <div className="flex items-start gap-3 mb-4">
                    <div className="w-11 h-11 rounded-full bg-primary-700 flex items-center justify-center text-lg font-display font-bold text-white flex-shrink-0">
                      {student.full_name?.charAt(0).toUpperCase() ?? '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-white truncate">{student.full_name}</div>
                      <div className="text-xs text-slate-500 truncate">{student.email}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mb-3">
                    <Zap size={12} style={{ color: RANK_COLORS[student.rank_title] || RANK_COLORS.Novice }} aria-hidden="true" />
                    <span className="text-sm font-medium" style={{ color: RANK_COLORS[student.rank_title] || RANK_COLORS.Novice }}>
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
                      <div className="text-sm font-bold text-white">{student.streak_days ?? 0}</div>
                      <div className="text-xs text-slate-600">streak</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 mt-3">
                    <Clock size={10} className="text-slate-600" aria-hidden="true" />
                    <span className="text-xs text-slate-600">
                      {student.last_active
                        ? `Active ${formatDistanceToNow(new Date(student.last_active), { addSuffix: true })}`
                        : 'Never active'}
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
                      {inst.full_name?.charAt(0).toUpperCase() ?? '?'}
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
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-label={`Manage ${selected.full_name}`}>
          <div className="card w-full max-w-md">
            <div className="p-5 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-primary-700 flex items-center justify-center text-xl font-display font-bold text-white">
                  {selected.full_name?.charAt(0).toUpperCase() ?? '?'}
                </div>
                <div>
                  <div className="font-display font-bold text-white">{selected.full_name}</div>
                  <div className="text-xs text-slate-400">{selected.email}</div>
                </div>
              </div>
              <button
                onClick={() => { setSelected(null); setConfirmAction(null); setPointsForm({ amount: '', reason: '' }) }}
                className="text-slate-500 hover:text-white text-xl"
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="p-5 space-y-4">
              {/* Rank & Points */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-surface rounded-lg p-3 text-center">
                  <div className="text-2xl font-bold font-mono text-accent">{selected.points}</div>
                  <div className="text-xs text-slate-500 mt-0.5">Total Points</div>
                </div>
                <div className="bg-surface rounded-lg p-3 text-center">
                  <div className="text-lg font-display font-bold" style={{ color: RANK_COLORS[selected.rank_title] || RANK_COLORS.Novice }}>
                    {selected.rank_title}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Current Rank</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { label: 'Submissions', value: studentStats[selected.id]?.submissions || 0 },
                  { label: 'Replies', value: studentStats[selected.id]?.replies || 0 },
                  { label: 'Streak', value: `${selected.streak_days ?? 0}d` },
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
                  <label htmlFor="points-amount" className="sr-only">Points amount</label>
                  <input
                    id="points-amount"
                    type="number"
                    value={pointsForm.amount}
                    onChange={e => setPointsForm({ ...pointsForm, amount: e.target.value })}
                    placeholder="e.g. 50 or -10"
                    className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
                  />
                  <button
                    onClick={handleAwardClick}
                    disabled={awarding || !pointsForm.amount}
                    className="bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm transition-colors"
                  >
                    {awarding ? '...' : confirmAction && parseInt(pointsForm.amount) < 0 ? 'Confirm -' : 'Apply'}
                  </button>
                </div>
                <label htmlFor="points-reason" className="sr-only">Reason</label>
                <input
                  id="points-reason"
                  value={pointsForm.reason}
                  onChange={e => setPointsForm({ ...pointsForm, reason: e.target.value })}
                  placeholder="Reason (required for deductions)"
                  className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
                />
                {confirmAction && parseInt(pointsForm.amount) < 0 && (
                  <p className="text-xs text-yellow-400 mt-2">Click Apply again to confirm the deduction.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  )
}
