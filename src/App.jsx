import { Component, useCallback, useRef, useState } from 'react'
import { useEffect } from 'react'
import { io } from 'socket.io-client'
import Landing from './components/Landing'
import Sidebar from './components/Sidebar'
import Dashboard from './components/Dashboard'
import VoiceWorkspace from './components/VoiceWorkspace'
import NotesWorkspace from './components/NotesWorkspace'
import TasksWorkspace from './components/TasksWorkspace'
import FileManager from './components/FileManager'
import ComingNext from './components/ComingNext'
import Auth from './components/Auth'
import { AuthProvider } from './context/AuthProvider'
import { useAuth } from './context/useAuth'
import { FileText, Video, MessageSquare, CheckSquare, FolderOpen, Sparkles } from 'lucide-react'

const placeholders = {
  notes: { icon: FileText, title: 'Notes editor', body: 'The real-time collaborative editor — live cursors, typing indicators, and version history — plugs in here next.' },
  meetings: { icon: Video, title: 'Meetings', body: 'Scheduled video meetings with AI-generated summaries and action items will live here.' },
  chat: { icon: MessageSquare, title: 'Chat', body: 'Threaded team chat, synced with Socket.IO for instant delivery, will live here.' },
  tasks: { icon: CheckSquare, title: 'Tasks', body: 'Kanban and list views for tasks pulled from notes and meetings will live here.' },
  files: { icon: FolderOpen, title: 'File manager', body: 'Uploads and shared files, backed by Cloudinary and Firebase Storage, will live here.' },
  ai: { icon: Sparkles, title: 'AI Assistant', body: 'Speech-to-text, meeting summaries, action item extraction, and smart search will live here.' },
}

const API_BASE = import.meta.env.VITE_API_URL || '/api/v1'
const SERVER_URL = API_BASE.startsWith('http') ? new URL(API_BASE).origin : window.location.origin

class NotesErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  render() {
    if (this.state.error) return <main className="flex-1 min-w-0 p-8" style={{ background: 'var(--color-paper)' }}><div className="mx-auto max-w-2xl rounded-xl border bg-white p-6" style={{ borderColor: 'var(--color-paper-line)' }}><h1 className="font-display text-2xl">Notes could not load</h1><p className="mt-2 text-sm" style={{ color: '#8a8672' }}>A Notes view error occurred. Return to Dashboard, then reopen Notes after refreshing.</p><pre className="mt-4 overflow-auto rounded-lg bg-red-50 p-3 text-xs text-red-800">{this.state.error.message}</pre></div></main>
    return this.props.children
  }
}

class AppErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('Notexa failed to render', error, info) }
  render() {
    if (!this.state.error) return this.props.children
    return <main className="flex min-h-screen items-center justify-center p-6" style={{ background: 'var(--color-paper)' }}><section className="w-full max-w-xl rounded-2xl border bg-white p-6 shadow-sm" style={{ borderColor: 'var(--color-paper-line)' }}><p className="font-mono text-xs uppercase tracking-widest" style={{ color: 'var(--color-teal)' }}>Notexa</p><h1 className="mt-2 font-display text-2xl">The page hit a problem</h1><p className="mt-2 text-sm" style={{ color: '#75725f' }}>Your workspace did not load correctly. Reload the page to try again.</p><pre className="mt-4 max-h-40 overflow-auto rounded-lg bg-red-50 p-3 text-xs text-red-800">{this.state.error.message}</pre><button onClick={() => window.location.reload()} className="mt-4 rounded-lg px-4 py-2 text-sm font-semibold" style={{ background: 'var(--color-ink)', color: 'white' }}>Reload page</button></section></main>
  }
}

function AppContent() {
  const { user, loading, logout } = useAuth()
  const [authMode, setAuthMode] = useState(null)
  const [active, setActive] = useState('dashboard')
  const [visitedPages, setVisitedPages] = useState(() => new Set(['dashboard']))
  const [openDocumentRequest, setOpenDocumentRequest] = useState(null)
  const [fileRefreshKey, setFileRefreshKey] = useState(0)
  const activeRef = useRef('dashboard')
  const [voiceWorkspaceId, setVoiceWorkspaceId] = useState('')
  const [voiceChannelId, setVoiceChannelId] = useState('')
  const [voiceCall, setVoiceCall] = useState(null)
  const [realtimeSocket, setRealtimeSocket] = useState(null)
  const leaveVoiceRef = useRef(null)
  const toggleVoiceMicRef = useRef(null)
  const registerVoiceLeave = useCallback(leave => { leaveVoiceRef.current = leave }, [])
  const registerVoiceMic = useCallback(toggle => { toggleVoiceMicRef.current = toggle }, [])

  const navigate = useCallback(next => {
    if (next === activeRef.current) return
    window.history.pushState({ notexaView: next }, '')
    activeRef.current = next
    setVisitedPages(current => current.has(next) ? current : new Set([...current, next]))
    setActive(next)
  }, [])

  const handleOpenDocument = useCallback((workspaceId, documentId) => {
    setOpenDocumentRequest({ workspaceId, documentId, nonce: Date.now() })
    navigate('notes')
  }, [navigate])

  useEffect(() => {
    const onPopState = () => {
      const next = window.history.state?.notexaView || 'dashboard'
      activeRef.current = next
      setVisitedPages(current => current.has(next) ? current : new Set([...current, next]))
      setActive(next)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (!user?._id) return undefined
    const socket = io(SERVER_URL, { path: '/api/v1/socket.io', withCredentials: true, transports: ['websocket', 'polling'], reconnection: true })
    setRealtimeSocket(socket)
    return () => { socket.disconnect(); setRealtimeSocket(current => current === socket ? null : current) }
  }, [user?._id])

  useEffect(() => {
    if (!realtimeSocket) return undefined
    const activities = { dashboard: 'Dashboard', notes: 'Notes', voice: 'Voice channels', meetings: 'Meetings', chat: 'Chat', tasks: 'Tasks', files: 'Files', ai: 'AI Assistant' }
    const updateActivity = () => realtimeSocket.emit('presence:activity', { activity: activities[active] || 'Dashboard' })
    realtimeSocket.on('connect', updateActivity)
    if (realtimeSocket.connected) updateActivity()
    return () => realtimeSocket.off('connect', updateActivity)
  }, [realtimeSocket, active])

  if (loading) return <div className="min-h-screen flex items-center justify-center text-sm" style={{ background: 'var(--color-paper)', color: '#75725f' }}>Loading your workspace…</div>
  if (!user) {
    if (authMode) return <Auth initialMode={authMode} onBack={() => setAuthMode(null)} />
    return <Landing onEnter={() => setAuthMode('signup')} onLogin={() => setAuthMode('login')} />
  }

  return (
    <div className="flex min-h-screen" style={{ background: 'var(--color-paper)' }}>
      <Sidebar active={active} setActive={navigate} user={user} voiceInUse={Boolean(voiceCall)} onExit={async () => { await logout(); setAuthMode('login') }} />
      {visitedPages.has('dashboard') && <div className={active === 'dashboard' ? 'flex min-w-0 flex-1' : 'hidden'}><Dashboard user={user} socket={realtimeSocket} voiceCall={voiceCall} onToggleVoiceMic={() => toggleVoiceMicRef.current?.()} onOpenTasks={() => navigate('tasks')} onOpenVoice={(workspaceId, channelId) => { setVoiceWorkspaceId(workspaceId); setVoiceChannelId(channelId); navigate('voice') }} /></div>}
      {visitedPages.has('notes') && <div className={active === 'notes' ? 'flex min-w-0 flex-1' : 'hidden'}><NotesErrorBoundary key="notes"><NotesWorkspace socket={realtimeSocket} user={user} openDocumentRequest={openDocumentRequest} onDocumentSaved={() => setFileRefreshKey(key => key + 1)} /></NotesErrorBoundary></div>}
      {visitedPages.has('tasks') && <div className={active === 'tasks' ? 'flex min-w-0 flex-1' : 'hidden'}><TasksWorkspace user={user} /></div>}
      {visitedPages.has('files') && <div className={active === 'files' ? 'flex min-w-0 flex-1' : 'hidden'}><FileManager refreshKey={fileRefreshKey} onOpenDocument={handleOpenDocument} /></div>}
      {active !== 'dashboard' && active !== 'notes' && active !== 'tasks' && active !== 'files' && active !== 'voice' && <ComingNext {...placeholders[active]} />}
      <VoiceWorkspace user={user} socket={realtimeSocket} initialWorkspaceId={voiceWorkspaceId} focusChannelId={voiceChannelId} onWorkspaceChange={setVoiceWorkspaceId} onCallState={setVoiceCall} onRegisterLeave={registerVoiceLeave} onRegisterToggleMic={registerVoiceMic} pageActive={active === 'voice'} className={active === 'voice' ? '' : 'hidden'} />
      {voiceCall && active !== 'voice' && <div className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-2xl px-4 py-3 shadow-2xl text-white" style={{ background: 'var(--color-ink)' }} role="status">
        <span className="w-2 h-2 rounded-full bg-emerald-400" />
        <span className="text-sm">In <strong>{voiceCall.channel.name}</strong> · {voiceCall.participantCount} {voiceCall.participantCount === 1 ? 'person' : 'people'}{voiceCall.muted ? ' · muted' : ''}</span>
        <button onClick={() => navigate('voice')} className="rounded-lg px-3 py-1.5 text-sm font-semibold" style={{ background: 'var(--color-amber)', color: 'var(--color-ink)' }}>Return to call</button>
        <button onClick={() => leaveVoiceRef.current?.()} className="rounded-lg px-3 py-1.5 text-sm" style={{ background: '#30323e' }}>End call</button>
      </div>}
    </div>
  )
}

function App() {
  return <AppErrorBoundary><AuthProvider><AppContent /></AuthProvider></AppErrorBoundary>
}

export default App
