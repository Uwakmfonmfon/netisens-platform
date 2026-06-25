import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import { supabase, type ClassRoom } from '@/lib/supabase'
import toast from 'react-hot-toast'
import Head from 'next/head'
import { ChevronRight, Search, Users } from 'lucide-react'

const INSTRUCTOR_CODE = 'NETISENS-TEACH'

export default function AuthPage() {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [registerStep, setRegisterStep] = useState<'role' | 'details' | 'pick-class'>('role')
  const [registerRole, setRegisterRole] = useState<'student' | 'instructor' | null>(null)
  const [loading, setLoading] = useState(false)
  const [classes, setClasses] = useState<ClassRoom[]>([])
  const [classSearch, setClassSearch] = useState('')
  const [selectedClass, setSelectedClass] = useState<ClassRoom | null>(null)
  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    instructor_code: '',
    class_join_code: '',
  })

  useEffect(() => {
    if (registerStep === 'pick-class') loadClasses()
  }, [registerStep])

  const loadClasses = async () => {
    const { data } = await supabase
      .from('classes')
      .select('*, instructor:profiles(full_name)')
      .order('name')
    setClasses(data || [])
  }

  const handleLogin = async () => {
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({
      email: form.email,
      password: form.password,
    })
    if (error) {
      toast.error(error.message)
    } else {
      toast.success('Welcome back!')
      router.push('/dashboard')
    }
    setLoading(false)
  }

  const handleRegister = async () => {
    if (!form.full_name.trim()) { toast.error('Enter your full name'); return }
    if (!form.email.trim() || !form.password) { toast.error('Email and password are required'); return }

    if (registerRole === 'instructor' && form.instructor_code !== INSTRUCTOR_CODE) {
      toast.error('Invalid instructor code')
      return
    }
    if (registerRole === 'student' && !selectedClass) {
      toast.error('Pick a class to join')
      return
    }

    setLoading(true)
    const { data, error } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        data: {
          full_name: form.full_name,
          role: registerRole,
        },
      },
    })

    if (error) {
      toast.error(error.message)
      setLoading(false)
      return
    }

    if (registerRole === 'student' && data.user && selectedClass) {
      await new Promise(r => setTimeout(r, 800))
      await supabase.from('profiles').update({ class_id: selectedClass.id }).eq('id', data.user.id)
    }

    toast.success(
      registerRole === 'instructor'
        ? 'Account created! Sign in, then set up your class.'
        : `Account created! You joined ${selectedClass?.name}.`
    )
    setMode('login')
    setRegisterStep('role')
    setRegisterRole(null)
    setSelectedClass(null)
    setLoading(false)
  }

  const filteredClasses = classes.filter(c =>
    !classSearch ||
    c.name.toLowerCase().includes(classSearch.toLowerCase()) ||
    (c as any).instructor?.full_name?.toLowerCase().includes(classSearch.toLowerCase())
  )

  const joinByCode = () => {
    const found = classes.find(c => c.class_code.toUpperCase() === form.class_join_code.toUpperCase())
    if (!found) { toast.error('No class found with that code'); return }
    setSelectedClass(found)
  }

  return (
    <>
      <Head>
        <title>Netisens Learning Platform</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="min-h-screen grid-bg flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary-600 mb-4">
              <span className="text-2xl font-display font-bold text-white">N</span>
            </div>
            <h1 className="text-3xl font-display font-bold text-white">Netisens</h1>
            <p className="text-slate-400 mt-1 text-sm">Learning Platform · Uyo</p>
          </div>

          <div className="card p-8">
            <div className="flex rounded-lg bg-surface p-1 mb-6">
              {(['login', 'register'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => { setMode(tab); setRegisterStep('role'); setRegisterRole(null); setSelectedClass(null) }}
                  className={`flex-1 py-2 rounded-md text-sm font-medium transition-all capitalize ${
                    mode === tab ? 'bg-primary-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab === 'login' ? 'Sign In' : 'Register'}
                </button>
              ))}
            </div>

            {mode === 'login' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm text-slate-400 mb-1">Email</label>
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })}
                    className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-primary-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm text-slate-400 mb-1">Password</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={form.password}
                    onChange={e => setForm({ ...form, password: e.target.value })}
                    onKeyDown={e => e.key === 'Enter' && handleLogin()}
                    className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-primary-500 text-sm"
                  />
                </div>
                <button
                  onClick={handleLogin}
                  disabled={loading}
                  className="w-full bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-medium py-3 rounded-lg transition-colors mt-2"
                >
                  {loading ? 'Please wait...' : 'Sign In'}
                </button>
              </div>
            )}

            {mode === 'register' && registerStep === 'role' && (
              <div className="space-y-3">
                <p className="text-sm text-slate-400 mb-2">I am a...</p>
                <button
                  onClick={() => { setRegisterRole('student'); setRegisterStep('pick-class') }}
                  className="w-full flex items-center justify-between bg-surface border border-border hover:border-primary-500 rounded-lg px-4 py-4 transition-colors group"
                >
                  <div className="text-left">
                    <div className="font-medium text-white">Student</div>
                    <div className="text-xs text-slate-500">Join a class and start learning</div>
                  </div>
                  <ChevronRight size={16} className="text-slate-600 group-hover:text-primary-400" />
                </button>
                <button
                  onClick={() => { setRegisterRole('instructor'); setRegisterStep('details') }}
                  className="w-full flex items-center justify-between bg-surface border border-border hover:border-primary-500 rounded-lg px-4 py-4 transition-colors group"
                >
                  <div className="text-left">
                    <div className="font-medium text-white">Instructor</div>
                    <div className="text-xs text-slate-500">Teach and manage your own class</div>
                  </div>
                  <ChevronRight size={16} className="text-slate-600 group-hover:text-primary-400" />
                </button>
              </div>
            )}

            {mode === 'register' && registerStep === 'pick-class' && (
              <div className="space-y-4">
                <button onClick={() => setRegisterStep('role')} className="text-xs text-slate-500 hover:text-white">
                  ← Back
                </button>

                {!selectedClass ? (
                  <>
                    <div>
                      <label className="block text-sm text-slate-400 mb-1">Have a class code?</label>
                      <div className="flex gap-2">
                        <input
                          value={form.class_join_code}
                          onChange={e => setForm({ ...form, class_join_code: e.target.value.toUpperCase() })}
                          placeholder="e.g. WAKKY-A1"
                          className="flex-1 bg-surface border border-border rounded-lg px-3 py-2.5 text-white placeholder-slate-600 text-sm font-mono focus:outline-none focus:border-primary-500"
                        />
                        <button onClick={joinByCode}
                          className="bg-primary-600 hover:bg-primary-700 text-white px-4 rounded-lg text-sm transition-colors">
                          Join
                        </button>
                      </div>
                    </div>

                    <div className="relative">
                      <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border" /></div>
                      <div className="relative flex justify-center text-xs"><span className="bg-card px-2 text-slate-500">or browse classes</span></div>
                    </div>

                    <div className="relative">
                      <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input
                        value={classSearch}
                        onChange={e => setClassSearch(e.target.value)}
                        placeholder="Search by class or instructor name..."
                        className="w-full bg-surface border border-border rounded-lg pl-8 pr-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500"
                      />
                    </div>

                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {filteredClasses.length === 0 && (
                        <p className="text-xs text-slate-600 text-center py-4">No classes available yet.</p>
                      )}
                      {filteredClasses.map(c => (
                        <button
                          key={c.id}
                          onClick={() => setSelectedClass(c)}
                          className="w-full flex items-center gap-3 bg-surface border border-border hover:border-primary-500 rounded-lg p-3 text-left transition-colors"
                        >
                          <div className="w-9 h-9 rounded-full bg-primary-700 flex items-center justify-center text-sm text-white font-medium flex-shrink-0">
                            {c.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-white truncate">{c.name}</div>
                            <div className="text-xs text-slate-500 truncate">by {(c as any).instructor?.full_name}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <div>
                    <div className="bg-primary-600/10 border border-primary-500/30 rounded-lg p-4 mb-4 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-primary-600 flex items-center justify-center text-white font-medium flex-shrink-0">
                        {selectedClass.name.charAt(0)}
                      </div>
                      <div className="flex-1">
                        <div className="text-sm font-medium text-white">{selectedClass.name}</div>
                        <div className="text-xs text-slate-400">by {(selectedClass as any).instructor?.full_name}</div>
                      </div>
                      <button onClick={() => setSelectedClass(null)} className="text-xs text-slate-500 hover:text-white">
                        Change
                      </button>
                    </div>
                    <button
                      onClick={() => setRegisterStep('details')}
                      className="w-full bg-primary-600 hover:bg-primary-700 text-white font-medium py-3 rounded-lg transition-colors"
                    >
                      Continue
                    </button>
                  </div>
                )}
              </div>
            )}

            {mode === 'register' && registerStep === 'details' && (
              <div className="space-y-4">
                <button
                  onClick={() => setRegisterStep(registerRole === 'student' ? 'pick-class' : 'role')}
                  className="text-xs text-slate-500 hover:text-white"
                >
                  ← Back
                </button>

                {registerRole === 'student' && selectedClass && (
                  <div className="bg-surface rounded-lg p-3 flex items-center gap-2 text-xs text-slate-400">
                    <Users size={12} /> Joining <span className="text-white font-medium">{selectedClass.name}</span>
                  </div>
                )}

                <div>
                  <label className="block text-sm text-slate-400 mb-1">Full Name</label>
                  <input
                    type="text"
                    placeholder="Your full name"
                    value={form.full_name}
                    onChange={e => setForm({ ...form, full_name: e.target.value })}
                    className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-primary-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm text-slate-400 mb-1">Email</label>
                  <input
                    type="email"
                    placeholder="you@example.com"
                    value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })}
                    className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-primary-500 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm text-slate-400 mb-1">Password</label>
                  <input
                    type="password"
                    placeholder="••••••••"
                    value={form.password}
                    onChange={e => setForm({ ...form, password: e.target.value })}
                    className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-primary-500 text-sm"
                  />
                </div>

                {registerRole === 'instructor' && (
                  <div>
                    <label className="block text-sm text-slate-400 mb-1">Instructor Code</label>
                    <input
                      type="text"
                      placeholder="Provided by Netisens"
                      value={form.instructor_code}
                      onChange={e => setForm({ ...form, instructor_code: e.target.value.toUpperCase() })}
                      className="w-full bg-surface border border-border rounded-lg px-4 py-3 text-white placeholder-slate-600 focus:outline-none focus:border-primary-500 text-sm font-mono"
                    />
                  </div>
                )}

                <button
                  onClick={handleRegister}
                  disabled={loading}
                  className="w-full bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white font-medium py-3 rounded-lg transition-colors mt-2"
                >
                  {loading ? 'Creating account...' : 'Create Account'}
                </button>

                {registerRole === 'instructor' && (
                  <p className="text-xs text-slate-500 text-center">
                    After signing in, you'll set up your class name and join code.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
