import { useState } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'
import Mark from './Mark'
import { useAuth } from '../context/useAuth'

export default function Auth({ initialMode = 'login', onBack }) {
  const auth = useAuth()
  const [mode, setMode] = useState(initialMode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      if (mode === 'signup') await auth.register({ name: name.trim(), email: email.trim(), password })
      else await auth.login({ email: email.trim(), password })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  const isSignup = mode === 'signup'
  const inputClass = 'w-full rounded-xl border py-3 pl-11 pr-4 text-sm outline-none transition focus:ring-2 focus:ring-[var(--color-amber)]/40'
  const inputStyle = { background: 'var(--color-paper)', borderColor: 'var(--color-paper-line)', color: 'var(--color-ink)' }

  return (
    <main className="min-h-screen grid lg:grid-cols-2" style={{ background: 'var(--color-paper)' }}>
      <section className="hidden lg:flex flex-col justify-between p-12 xl:p-16 text-paper" style={{ background: 'var(--color-ink)' }}>
        <Mark size={38} />
        <div className="max-w-lg">
          <p className="font-mono text-xs uppercase tracking-[0.2em] mb-5" style={{ color: 'var(--color-teal)' }}>A calmer way to collaborate</p>
          <h1 className="font-display text-5xl xl:text-6xl leading-tight mb-5">Good ideas deserve a place to land.</h1>
          <p className="text-lg leading-relaxed" style={{ color: '#a5a49a' }}>Bring your notes, meetings, and team into one shared workspace.</p>
        </div>
        <p className="text-xs font-mono" style={{ color: '#6f6e64' }}>© {new Date().getFullYear()} Notexa</p>
      </section>

      <section className="flex items-center justify-center px-6 py-12 sm:px-10">
        <div className="w-full max-w-md">
          <button onClick={onBack} className="inline-flex items-center gap-2 text-sm mb-12 transition hover:opacity-70" style={{ color: '#75725f' }}>
            <ArrowLeft size={16} /> Back to home
          </button>
          <div className="mb-8">
            <p className="font-mono text-xs uppercase tracking-[0.18em] mb-3" style={{ color: 'var(--color-amber-deep)' }}>{isSignup ? 'Get started' : 'Welcome back'}</p>
            <h2 className="font-display text-4xl mb-2" style={{ color: 'var(--color-ink)' }}>{isSignup ? 'Create your account' : 'Sign in to Notexa'}</h2>
            <p className="text-sm" style={{ color: '#75725f' }}>{isSignup ? 'Start with your own collaborative workspace.' : 'Pick up right where your team left off.'}</p>
          </div>

          <form onSubmit={submit} className="space-y-5">
            {isSignup && <label className="block"><span className="block text-sm font-medium mb-2">Your name</span><span className="relative block"><UserRound size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: '#8a8672' }} /><input autoComplete="name" value={name} onChange={e => setName(e.target.value)} placeholder="Alex Morgan" className={inputClass} style={inputStyle} maxLength={80} required /></span></label>}
            <label className="block"><span className="block text-sm font-medium mb-2">Email address</span><span className="relative block"><Mail size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: '#8a8672' }} /><input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" className={inputClass} style={inputStyle} required /></span></label>
            <label className="block"><span className="block text-sm font-medium mb-2">Password</span><span className="relative block"><LockKeyhole size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: '#8a8672' }} /><input type={showPassword ? 'text' : 'password'} autoComplete={isSignup ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} placeholder={isSignup ? 'At least 8 characters; uppercase, lowercase, number' : 'Enter your password'} className={`${inputClass} pr-12`} style={inputStyle} minLength={isSignup ? 8 : undefined} maxLength={128} required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(value => !value)} className="absolute right-3.5 top-1/2 -translate-y-1/2" style={{ color: '#8a8672' }}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
            {error && <p role="alert" className="text-sm rounded-lg px-3 py-2" style={{ color: '#a43b32', background: 'rgba(220,90,74,0.1)' }}>{error}</p>}
            <button type="submit" disabled={submitting} className="w-full rounded-xl py-3.5 font-semibold flex items-center justify-center gap-2 transition hover:-translate-y-0.5 disabled:opacity-60 disabled:cursor-not-allowed" style={{ background: 'var(--color-ink)', color: 'var(--color-paper)' }}>{submitting ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'} {!submitting && <ArrowRight size={17} />}</button>
          </form>

          <p className="text-center text-sm mt-7" style={{ color: '#75725f' }}>{isSignup ? 'Already have an account?' : 'New to Notexa?'}{' '}<button onClick={() => { setError(''); setMode(isSignup ? 'login' : 'signup') }} className="font-semibold underline underline-offset-4" style={{ color: 'var(--color-ink)' }}>{isSignup ? 'Sign in' : 'Create an account'}</button></p>
          {isSignup && <p className="text-xs leading-relaxed text-center mt-8" style={{ color: '#8a8672' }}>Use at least 8 characters, including uppercase and lowercase letters and a number.</p>}
        </div>
      </section>
    </main>
  )
}
