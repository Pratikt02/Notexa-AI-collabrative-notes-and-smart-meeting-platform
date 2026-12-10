import { useEffect, useState } from 'react'
import { Search, Bell, Plus, FileText, CheckCircle2, Circle, Sparkles, Users, ArrowRight, Mic, MicOff, Video, BriefcaseBusiness, Copy, Check } from 'lucide-react'
import { api } from '../lib/api'

const notes = [
  { title: 'Sprint planning — Q3 wk4', snippet: 'Ship notes sync fix before Friday. Priya owns the WebSocket reconnect logic...', time: '2m ago', color: 'var(--color-amber)' },
  { title: 'Design crit: onboarding flow', snippet: 'Cut the third step entirely — merge workspace creation into signup...', time: '38m ago', color: 'var(--color-teal)' },
  { title: 'Investor update — August', snippet: 'MRR up 14% MoM. Voice channel usage now the top engagement driver...', time: '3h ago', color: 'var(--color-lavender)' },
]

export default function Dashboard({ user, socket, onOpenVoice, onOpenTasks, voiceCall, onToggleVoiceMic }) {
  const now = new Date()
  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const today = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(now)
  const [workspaces, setWorkspaces] = useState([])
  const [workspaceId, setWorkspaceId] = useState('')
  const [channels, setChannels] = useState([])
  const [channelId, setChannelId] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const [workspaceName, setWorkspaceName] = useState('')
  const [workspaceError, setWorkspaceError] = useState('')
  const [creatingWorkspace, setCreatingWorkspace] = useState(false)
  const [joinCode, setJoinCode] = useState('')
  const [joinError, setJoinError] = useState('')
  const [joinNotice, setJoinNotice] = useState('')
  const [copiedInvite, setCopiedInvite] = useState(false)
  const [onlineMembers, setOnlineMembers] = useState([])
  const [presenceLoading, setPresenceLoading] = useState(false)
  const [workspaceTasks, setWorkspaceTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(false)
  const [taskError, setTaskError] = useState('')

  useEffect(() => {
    api.get('/workspaces').then(({ workspaces: list }) => {
      setWorkspaces(list)
      setWorkspaceId(list[0]?._id || '')
    }).catch(error => setVoiceError(error.message))
  }, [])

  useEffect(() => {
    if (!workspaceId) { setChannels([]); setChannelId(''); return }
    let active = true
    const refresh = async () => {
      try {
        const { channels: list } = await api.get(`/voice/workspaces/${workspaceId}/channels`)
        if (active) {
          setChannels(list)
          setChannelId(current => list.some(channel => channel._id === current) ? current : list[0]?._id || '')
        }
      } catch (error) { if (active) setVoiceError(error.message) }
    }
    refresh()
    const timer = window.setInterval(refresh, 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [workspaceId])

  useEffect(() => {
    if (!workspaceId) { setWorkspaceTasks([]); setTasksLoading(false); return undefined }
    let active = true
    setTasksLoading(true); setTaskError('')
    api.get(`/workspaces/${workspaceId}/tasks`).then(({ tasks: list }) => {
      if (active) setWorkspaceTasks(list)
    }).catch(error => { if (active) setTaskError(error.message) }).finally(() => { if (active) setTasksLoading(false) })
    return () => { active = false }
  }, [workspaceId])

  useEffect(() => {
    if (!socket || !workspaceId) { setOnlineMembers([]); setPresenceLoading(false); return undefined }
    let active = true
    setPresenceLoading(true)
    const onPresence = members => { if (active) { setOnlineMembers(members); setPresenceLoading(false) } }
    const joinPresence = () => socket.emit('presence:join', { workspaceId, activity: 'Dashboard' }, result => {
      if (!active) return
      if (result?.ok) onPresence(result.members || [])
      else { setOnlineMembers([]); setPresenceLoading(false) }
    })
    socket.on('presence:list', onPresence)
    socket.on('presence:update', onPresence)
    socket.on('connect', joinPresence)
    if (socket.connected) joinPresence()
    return () => { active = false; socket.off('presence:list', onPresence); socket.off('presence:update', onPresence); socket.off('connect', joinPresence) }
  }, [socket, workspaceId])

  const selectedWorkspace = workspaces.find(workspace => workspace._id === workspaceId)
  const selectedChannel = channels.find(channel => channel._id === channelId)
  const cardChannel = voiceCall?.channel || selectedChannel
  const cardWorkspace = workspaces.find(workspace => workspace._id === cardChannel?.workspaceId) || selectedWorkspace
  async function createWorkspace(event) {
    event.preventDefault()
    setCreatingWorkspace(true); setWorkspaceError('')
    try {
      const { workspace } = await api.post('/workspaces', { name: workspaceName.trim() })
      setWorkspaces(list => [workspace, ...list])
      setWorkspaceId(workspace._id)
      setWorkspaceName('')
    } catch (error) { setWorkspaceError(error.message) }
    finally { setCreatingWorkspace(false) }
  }
  async function joinWorkspace(event) {
    event.preventDefault(); setJoinError(''); setJoinNotice('')
    try {
      const { workspace } = await api.post('/workspaces/join', { inviteCode: joinCode.trim() })
      setWorkspaces(list => [workspace, ...list.filter(item => item._id !== workspace._id)])
      setWorkspaceId(workspace._id); setJoinCode('')
      setJoinNotice(`You joined “${workspace.name}”. It’s now your active workspace.`)
    } catch (error) { setJoinError(error.message) }
  }
  async function copyInviteCode() {
    if (!selectedWorkspace?.inviteCode) return
    try { await navigator.clipboard.writeText(selectedWorkspace.inviteCode); setCopiedInvite(true); window.setTimeout(() => setCopiedInvite(false), 1800) }
    catch { setWorkspaceError('Could not copy the invite code. Select and copy it manually.') }
  }
  async function toggleTask(task) {
    setTaskError('')
    try {
      const { task: updated } = await api.patch(`/workspaces/tasks/${task._id}`, { status: task.status === 'done' ? 'todo' : 'done' })
      setWorkspaceTasks(list => list.map(item => item._id === updated._id ? updated : item))
    } catch (error) { setTaskError(error.message) }
  }
  const completedTaskCount = workspaceTasks.filter(task => task.status === 'done').length
  return (
    <div className="flex-1 min-w-0">
      {/* Topbar */}
      <header className="sticky top-0 z-10 flex items-center gap-4 px-8 py-4 border-b backdrop-blur"
              style={{ background: 'rgba(248,245,236,0.9)', borderColor: 'var(--color-paper-line)' }}>
        <div>
          <h1 className="font-display text-xl">{greeting}, {user?.name?.trim().split(/\s+/)[0] || 'there'}.</h1>
          <p className="text-xs font-mono" style={{ color: '#8a8672' }}>{today} &middot; Product Weekly</p>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <div className="relative hidden md:block">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: '#8a8672' }} />
            <input
              placeholder="Search notes, tasks, people…"
              className="pl-9 pr-4 py-2 rounded-full text-sm w-64 outline-none border focus:border-[var(--color-amber-deep)]"
              style={{ background: 'var(--color-paper-dim)', borderColor: 'var(--color-paper-line)' }}
            />
          </div>
          <button className="w-9 h-9 rounded-full flex items-center justify-center border" style={{ borderColor: 'var(--color-paper-line)' }}>
            <Bell size={16} />
          </button>
          <button className="rounded-full px-4 py-2 text-sm font-semibold flex items-center gap-1.5" style={{ background: 'var(--color-ink)', color: 'var(--color-paper)' }}>
            <Plus size={15} /> New note
          </button>
        </div>
      </header>

      <div className="p-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-3 rounded-2xl border bg-white p-5" style={{ borderColor: 'var(--color-paper-line)' }}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: 'var(--color-paper-dim)' }}><BriefcaseBusiness size={19} /></span><div><h2 className="font-display text-lg">Your workspaces</h2><p className="text-xs" style={{ color: '#8a8672' }}>One shared home for your notes and voice channels.</p></div></div>
            {workspaces.length > 0 && <label className="flex items-center gap-2 text-sm" style={{ color: '#75725f' }}>Current workspace<select aria-label="Select dashboard workspace" value={workspaceId} onChange={event => setWorkspaceId(event.target.value)} className="max-w-56 rounded-lg border bg-white px-3 py-2 text-sm" style={{ borderColor: 'var(--color-paper-line)', color: 'var(--color-ink)' }}>{workspaces.map(workspace => <option key={workspace._id} value={workspace._id}>{workspace.name}</option>)}</select></label>}
          </div>
          <form onSubmit={createWorkspace} className="mt-4 flex max-w-xl gap-2"><input aria-label="New workspace name" value={workspaceName} onChange={event => setWorkspaceName(event.target.value)} placeholder="Name your new workspace" maxLength={80} required className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-paper-line)' }} /><button disabled={creatingWorkspace} className="flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50" style={{ background: 'var(--color-amber)' }}><Plus size={16} />{creatingWorkspace ? 'Creating…' : 'Create workspace'}</button></form>
          {workspaceError && <p role="alert" className="mt-2 text-sm" style={{ color: '#a43b32' }}>{workspaceError}</p>}
          {joinNotice && <p role="status" className="mt-3 rounded-lg px-3 py-2 text-sm" style={{ color: '#167b74', background: 'rgba(47,194,184,0.12)' }}>{joinNotice}</p>}
          <div className="mt-4 grid gap-4 border-t pt-4 md:grid-cols-2" style={{ borderColor: 'var(--color-paper-line)' }}>
            <div><h3 className="text-sm font-semibold">Invite teammates</h3><p className="mt-1 text-xs" style={{ color: '#8a8672' }}>Share this code so teammates can join {selectedWorkspace?.name || 'your workspace'}.</p><div className="mt-2 flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--color-paper-dim)' }}>{selectedWorkspace?.inviteCode || 'Create or select a workspace to see its invite code.'}</code><button type="button" onClick={copyInviteCode} disabled={!selectedWorkspace?.inviteCode} className="flex items-center gap-1 rounded-lg border px-3 py-2 text-xs disabled:opacity-40" style={{ borderColor: 'var(--color-paper-line)' }}>{copiedInvite ? <Check size={14} /> : <Copy size={14} />}{copiedInvite ? 'Copied' : 'Copy'}</button></div></div>
            <div><h3 className="text-sm font-semibold">Join your team</h3><p className="mt-1 text-xs" style={{ color: '#8a8672' }}>Enter an invite code shared by a teammate.</p><form onSubmit={joinWorkspace} className="mt-2 flex gap-2"><input aria-label="Workspace invite code" value={joinCode} onChange={event => setJoinCode(event.target.value)} placeholder="Paste invite code" required className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-paper-line)' }} /><button className="rounded-lg px-4 py-2 text-sm font-semibold" style={{ background: 'var(--color-ink)', color: 'white' }}>Join</button></form>{joinError && <p role="alert" className="mt-2 text-xs" style={{ color: '#a43b32' }}>{joinError}</p>}</div>
          </div>
          {workspaces.length === 0 && <p className="mt-2 text-xs" style={{ color: '#8a8672' }}>Create a workspace to get started with shared notes and voice channels.</p>}
        </section>
        {/* Live voice channel card */}
        <div className="lg:col-span-2 rounded-2xl p-6 text-paper relative overflow-hidden" style={{ background: 'var(--color-ink)' }}>
          <div className="absolute -right-10 -top-16 w-64 h-64 rounded-full opacity-20 blur-3xl" style={{ background: 'var(--color-teal)' }} />
          <div className="relative flex items-start justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest mb-2" style={{ color: 'var(--color-teal)' }}>Live voice channel</p>
              <h3 className="font-display text-2xl mb-1" style={{ color: '#f8f5ec' }}>{cardChannel ? `#${cardChannel.name}` : 'No voice room yet'}</h3>
              <p className="text-sm" style={{ color: '#a5a49a' }}>{cardChannel ? `${voiceCall?.participantCount ?? cardChannel.participantCount ?? 0} ${(voiceCall?.participantCount ?? cardChannel.participantCount ?? 0) === 1 ? 'person' : 'people'} in room · ${cardWorkspace?.name || 'Workspace'}` : voiceError || 'Create a room in Voice channels to get started.'}</p>
            </div>
            <div className="flex -space-x-2">
              {(cardChannel?.participants || []).slice(0, 5).map((person, i) => (
                <div key={person.userId} title={person.name} className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold border-2" style={{ background: ['var(--color-amber)','var(--color-teal)','var(--color-lavender)','var(--color-coral)'][i % 4], color: 'var(--color-ink)', borderColor: 'var(--color-ink)' }}>
                  {person.name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()}
                </div>
              ))}
            </div>
          </div>
          <div className="relative flex items-end gap-1 h-10 mt-6">
            {Array.from({ length: 28 }).map((_, i) => (
              <span key={i} className="wave-bar w-1.5 rounded-full" style={{ height: '100%', background: i % 3 === 0 ? 'var(--color-amber)' : 'var(--color-teal)', animationDelay: `${(i % 6) * 0.1}s`, opacity: 0.85 }} />
            ))}
          </div>
          <div className="relative flex items-center gap-3 mt-6">
            <button onClick={() => voiceCall && onToggleVoiceMic?.()} disabled={!voiceCall} aria-label={voiceCall ? (voiceCall.muted ? 'Unmute microphone' : 'Mute microphone') : 'Join a voice channel to use the microphone'} title={voiceCall ? (voiceCall.muted ? 'Unmute microphone' : 'Mute microphone') : 'Join a voice channel first'} className="w-11 h-11 rounded-full flex items-center justify-center disabled:cursor-not-allowed disabled:opacity-60" style={{ background: voiceCall?.muted === false ? 'var(--color-teal)' : 'var(--color-coral)' }}>
              {voiceCall?.muted === false ? <Mic size={18} color="#12131a" /> : <MicOff size={18} color="#12131a" />}
            </button>
            <button onClick={() => workspaceId && onOpenVoice?.(workspaceId, selectedChannel?._id || '')} disabled={!workspaceId} className="rounded-full px-5 py-2.5 text-sm font-semibold flex items-center gap-2 disabled:opacity-40" style={{ background: 'var(--color-amber)', color: 'var(--color-ink)' }}>
              <Mic size={16} /> {selectedChannel ? 'Join channel' : 'Open voice channels'}
            </button>
            <button disabled title="Video calling is not available yet" className="rounded-full px-5 py-2.5 text-sm font-semibold border flex items-center gap-2 opacity-60" style={{ borderColor: '#3a3c48', color: '#f8f5ec' }}>
              <Video size={16} /> Start video
            </button>
          </div>
        </div>

        {/* AI summary card */}
        <div className="rounded-2xl p-6 border" style={{ background: 'rgba(143,126,242,0.08)', borderColor: 'rgba(143,126,242,0.3)' }}>
          <div className="flex items-center gap-2 mb-4">
            <Sparkles size={17} style={{ color: 'var(--color-lavender)' }} />
            <p className="font-mono text-xs uppercase tracking-widest" style={{ color: 'var(--color-lavender)' }}>AI Assistant</p>
          </div>
          <p className="text-sm leading-relaxed mb-4">
            Your team created <strong>3 action items</strong> in the last hour and closed
            <strong> 2 open threads</strong> from yesterday's meeting.
          </p>
          <button className="text-sm font-semibold flex items-center gap-1" style={{ color: 'var(--color-lavender)' }}>
            View full summary <ArrowRight size={14} />
          </button>
        </div>

        {/* Notes list */}
        <div className="lg:col-span-2 rounded-2xl border p-6" style={{ borderColor: 'var(--color-paper-line)', background: 'white' }}>
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-display text-lg">Recent notes</h3>
            <button className="text-sm font-medium flex items-center gap-1" style={{ color: 'var(--color-amber-deep)' }}>
              View all <ArrowRight size={14} />
            </button>
          </div>
          <div className="space-y-1">
            {notes.map((n) => (
              <div key={n.title} className="flex items-start gap-3 p-3 rounded-xl transition hover:bg-[var(--color-paper-dim)] cursor-pointer">
                <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: `${n.color}22` }}>
                  <FileText size={16} style={{ color: n.color }} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-sm">{n.title}</p>
                    <span className="text-xs font-mono shrink-0" style={{ color: '#8a8672' }}>{n.time}</span>
                  </div>
                  <p className="text-sm truncate" style={{ color: '#75725f' }}>{n.snippet}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tasks */}
        <div className="rounded-2xl border p-6" style={{ borderColor: 'var(--color-paper-line)', background: 'white' }}>
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-display text-lg">Tasks</h3>
            <div className="flex items-center gap-2"><span className="text-xs font-mono px-2 py-0.5 rounded-full" style={{ background: 'var(--color-paper-dim)', color: '#8a8672' }}>{completedTaskCount}/{workspaceTasks.length} done</span><button onClick={onOpenTasks} className="text-xs font-semibold" style={{ color: 'var(--color-amber-deep)' }}>View all <ArrowRight size={13} className="ml-1 inline" /></button></div>
          </div>
          {taskError && <p role="alert" className="mb-3 text-xs" style={{ color: '#a43b32' }}>{taskError}</p>}
          {tasksLoading ? <p className="text-sm" style={{ color: '#8a8672' }}>Loading workspace tasks…</p> : workspaceTasks.length ? <div className="space-y-3">{workspaceTasks.slice(0, 5).map(task => {
            const done = task.status === 'done'
            const ownerName = task.assigneeId?.name || 'Unassigned'
            const dueDate = task.dueDate ? new Date(task.dueDate) : null
            const overdue = dueDate && dueDate < new Date(new Date().setHours(0, 0, 0, 0)) && !done
            return <div key={task._id} className="flex items-center gap-3"><button onClick={() => toggleTask(task)} aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`} title={done ? 'Reopen task' : 'Mark complete'} className="shrink-0" style={{ color: done ? 'var(--color-teal)' : '#c9c2a8' }}>{done ? <CheckCircle2 size={18} /> : <Circle size={18} />}</button><button onClick={onOpenTasks} className="min-w-0 flex-1 text-left"><p className={`truncate text-sm font-medium ${done ? 'line-through' : ''}`} style={{ color: done ? '#a19d86' : 'var(--color-ink)' }}>{task.title}</p><p className="truncate text-xs font-mono" style={{ color: '#8a8672' }}>{ownerName}{dueDate && <> · <span style={{ color: overdue ? '#c34b42' : '#8a8672', fontWeight: overdue ? 700 : 400 }}>{overdue ? 'Overdue · ' : 'Due '}{dueDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></>}</p></button></div>
          })}</div> : <div className="rounded-xl border border-dashed p-4 text-center" style={{ borderColor: 'var(--color-paper-line)' }}><p className="text-sm" style={{ color: '#75725f' }}>{workspaceId ? 'No tasks yet in this workspace.' : 'Select a workspace to see its tasks.'}</p>{workspaceId && <button onClick={onOpenTasks} className="mt-2 text-xs font-semibold" style={{ color: 'var(--color-amber-deep)' }}>Create the first task <ArrowRight size={12} className="ml-1 inline" /></button>}</div>}
        </div>

        {/* Live workspace presence */}
        <section className="lg:col-span-3 rounded-2xl border p-6" style={{ borderColor: 'var(--color-paper-line)', background: 'white' }}>
          <header className="mb-5 flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Users size={17} style={{ color: 'var(--color-ink)' }} /><h3 className="font-display text-lg">Who’s around</h3></div><span className="rounded-full px-2.5 py-1 text-xs font-medium" style={{ color: '#167b74', background: 'rgba(47,194,184,.12)' }}>{onlineMembers.length} online</span></header>
          {presenceLoading ? <p className="text-sm" style={{ color: '#8a8672' }}>Checking who’s online…</p> : onlineMembers.length ? <div className="flex flex-wrap gap-3">{onlineMembers.map((member, index) => {
            const colors = ['var(--color-amber)', 'var(--color-teal)', 'var(--color-lavender)', 'var(--color-coral)']
            const isYou = member.userId === user?._id
            return <article key={member.userId} className="flex min-w-52 flex-1 items-center gap-3 rounded-xl px-3 py-3" style={{ background: 'var(--color-paper)' }}><span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full text-xs font-bold" style={{ background: colors[index % colors.length], color: 'var(--color-ink)' }}>{(member.name || 'Teammate').split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()}<span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" /></span><div className="min-w-0"><p className="truncate text-sm font-semibold">{member.name}{isYou ? ' (you)' : ''}</p><p className="truncate text-xs" style={{ color: '#8a8672' }}>Viewing {member.activity || 'Dashboard'}</p></div></article>
          })}</div> : <div className="rounded-xl border border-dashed p-4 text-sm" style={{ borderColor: 'var(--color-paper-line)', color: '#8a8672' }}>{workspaceId ? 'No teammates are online in this workspace right now.' : 'Select a workspace to see who’s online.'}</div>}
        </section>
      </div>
    </div>
  )
}
