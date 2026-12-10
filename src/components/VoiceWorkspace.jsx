import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Headphones, Mic, MicOff, Plus, Radio, RefreshCw, Users, Volume2, VolumeX, Wifi, X, AudioLines, CircleHelp } from 'lucide-react'
import { api } from '../lib/api'

export default function VoiceWorkspace({ user, socket: sharedSocket, initialWorkspaceId = '', focusChannelId = '', onWorkspaceChange, onCallState, onRegisterLeave, onRegisterToggleMic, pageActive = true, className = '' }) {
  const [workspaces, setWorkspaces] = useState([])
  const [workspaceId, setWorkspaceId] = useState(initialWorkspaceId)
  const [channels, setChannels] = useState([])
  const [channelName, setChannelName] = useState('')
  const [participants, setParticipants] = useState([])
  const participantsRef = useRef([])
  const [joinedChannel, setJoinedChannel] = useState(null)
  const [muted, setMuted] = useState(true)
  const [deafened, setDeafened] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [audioDevices, setAudioDevices] = useState([])
  const [audioDeviceId, setAudioDeviceId] = useState('')
  const socketRef = useRef(null)
  const socketListenersRef = useRef([])
  const streamRef = useRef(null)
  const peersRef = useRef(new Map())
  const pendingIceRef = useRef(new Map())
  const audioRef = useRef(new Map())
  const audioContextRef = useRef(null)
  const speakingTimerRef = useRef(null)
  const toggleMicRef = useRef(null)

  function updateParticipants(next) {
    const list = typeof next === 'function' ? next(participantsRef.current) : next
    participantsRef.current = list
    setParticipants(list)
  }

  const micConstraints = useMemo(() => ({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(audioDeviceId ? { deviceId: { exact: audioDeviceId } } : {}) }, video: false }), [audioDeviceId])

  const loadWorkspaces = useCallback(async () => {
    try {
      const { workspaces: list } = await api.get('/workspaces')
      setWorkspaces(list)
      setWorkspaceId(current => current || initialWorkspaceId || list[0]?._id || '')
    } catch (e) { setError(e.message === 'Authentication required' ? 'Your session expired. Sign in again to use workspaces and voice rooms.' : 'Unable to load workspaces. Try reloading.') }
  }, [initialWorkspaceId])

  useEffect(() => { loadWorkspaces() }, [loadWorkspaces])
  useEffect(() => { if (initialWorkspaceId) setWorkspaceId(initialWorkspaceId) }, [initialWorkspaceId])
  useEffect(() => { if (workspaceId) onWorkspaceChange?.(workspaceId) }, [workspaceId, onWorkspaceChange])
  useEffect(() => {
    if (!pageActive || !sharedSocket || !workspaceId) return undefined
    const joinPresence = () => sharedSocket.emit('presence:join', { workspaceId, activity: 'Voice channels' })
    sharedSocket.on('connect', joinPresence)
    if (sharedSocket.connected) joinPresence()
    return () => sharedSocket.off('connect', joinPresence)
  }, [pageActive, sharedSocket, workspaceId])
  useEffect(() => {
    onCallState?.(joinedChannel ? { channel: joinedChannel, participantCount: participants.length, muted } : null)
  }, [joinedChannel, participants.length, muted, onCallState])
  useEffect(() => {
    if (!workspaceId) { setChannels([]); return }
    let active = true
    api.get(`/voice/workspaces/${workspaceId}/channels`).then(({ channels: c }) => {
      if (!active) return
      setChannels(c)
    }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [workspaceId])

  // Keep the room list current for teammates who already have this workspace
  // open when someone else creates a room.
  useEffect(() => {
    if (!workspaceId || !pageActive) return
    let active = true
    const refreshChannels = async () => {
      try {
        const { channels: latest } = await api.get(`/voice/workspaces/${workspaceId}/channels`)
        if (active) setChannels(latest)
      } catch { /* the main workspace load shows actionable errors */ }
    }
    const timer = window.setInterval(refreshChannels, 4000)
    return () => { active = false; window.clearInterval(timer) }
  }, [workspaceId, pageActive])

  useEffect(() => () => { void leaveVoice() }, [])
  useEffect(() => {
    onRegisterLeave?.(leaveVoice)
    return () => onRegisterLeave?.(null)
  }, [onRegisterLeave, joinedChannel])
  useEffect(() => {
    onRegisterToggleMic?.(joinedChannel ? () => toggleMicRef.current?.() : null)
    return () => onRegisterToggleMic?.(null)
  }, [onRegisterToggleMic, joinedChannel])

  async function createChannel(event) {
    event.preventDefault(); setError(''); setNotice('')
    try { const { channel } = await api.post('/voice/channels', { workspaceId, name: channelName }); setChannels(list => list.some(item => item._id === channel._id) ? list : [...list, channel]); setChannelName(''); setNotice(`“${channel.name}” is ready. Teammates in this workspace can join it now.`) } catch (e) { setError(e.message) }
  }
  async function loadIceServers() {
    const result = await api.get('/voice/ice-servers')
    return result.iceServers
  }
  async function createPeer(peerId, iceServers) {
    if (peersRef.current.has(peerId)) return peersRef.current.get(peerId)
    const pc = new RTCPeerConnection({ iceServers })
    pc.__peerId = peerId
    peersRef.current.set(peerId, pc)
    for (const track of streamRef.current.getTracks()) pc.addTrack(track, streamRef.current)
    pc.onicecandidate = event => { if (event.candidate) socketRef.current?.emit('voice:ice', { to: peerId, candidate: event.candidate.toJSON() }) }
    pc.ontrack = event => {
      let audio = audioRef.current.get(peerId)
      if (!audio) { audio = new Audio(); audio.autoplay = true; audioRef.current.set(peerId, audio) }
      audio.srcObject = event.streams[0]
      audio.muted = deafened || participantsRef.current.find(person => person.userId === pc.__userId)?.microphoneStatus === 'muted'
      if (audioDeviceId && audio.setSinkId) audio.setSinkId(audioDeviceId).catch(() => {})
      audio.play().catch(() => setError('Your browser blocked incoming audio. Click the page, then rejoin the voice room.'))
    }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') { pc.restartIce(); setNotice('Reconnecting audio…') }
    }
    return pc
  }
  async function setPeerRemoteDescription(pc, description) {
    await pc.setRemoteDescription(description)
    const pending = pendingIceRef.current.get(pc.__peerId) || []
    pendingIceRef.current.delete(pc.__peerId)
    for (const candidate of pending) await pc.addIceCandidate(candidate).catch(() => {})
  }
  async function addPeerIceCandidate(peerId, candidate) {
    const pc = peersRef.current.get(peerId)
    if (!pc || !pc.remoteDescription) {
      const pending = pendingIceRef.current.get(peerId) || []
      pending.push(candidate)
      pendingIceRef.current.set(peerId, pending)
      return
    }
    await pc.addIceCandidate(candidate).catch(() => {})
  }
  async function handleOffer({ from, description }) {
    const iceServers = await loadIceServers()
    const pc = await createPeer(from, iceServers)
    pc.__peerId = from
    pc.__userId = participantsRef.current.find(person => person.socketId === from)?.userId
    await setPeerRemoteDescription(pc, description)
    const answer = await pc.createAnswer(); await pc.setLocalDescription(answer)
    socketRef.current.emit('voice:answer', { to: from, description: pc.localDescription.toJSON() })
  }
  async function joinVoice(channel) {
    setBusy(true); setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access requires localhost or a secure HTTPS connection.')
      const stream = await navigator.mediaDevices.getUserMedia(micConstraints)
      stream.getAudioTracks().forEach(track => { track.enabled = false })
      streamRef.current = stream
      const devices = await navigator.mediaDevices.enumerateDevices()
      setAudioDevices(devices.filter(device => device.kind === 'audioinput'))
      const socket = sharedSocket
      if (!socket) throw new Error('Realtime connection is not ready. Reload and try again.')
      if (!socket.connected) await new Promise((resolve, reject) => {
        socket.once('connect', resolve)
        socket.once('connect_error', reject)
        socket.connect()
      })
      socketRef.current = socket
      const listen = (event, handler) => { socket.on(event, handler); socketListenersRef.current.push([event, handler]) }
      listen('connect_error', e => setError(`Voice connection failed: ${e.message}`))
      listen('voice:participants', updateParticipants)
      listen('voice:peer-list', async peerList => {
        const iceServers = await loadIceServers()
        for (const peer of peerList) {
          if (String(user._id) < String(peer.userId) && peer.socketId) {
            const pc = await createPeer(peer.socketId, iceServers); pc.__userId = peer.userId
            const offer = await pc.createOffer(); await pc.setLocalDescription(offer)
            socket.emit('voice:offer', { to: peer.socketId, description: pc.localDescription.toJSON() })
          }
        }
      })
      listen('voice:participant-joined', person => { updateParticipants(list => list.some(p => p.userId === person.userId) ? list : [...list, person]); setNotice(`${person.name} joined`); socket.emit('voice:request-peers') })
      listen('voice:participant-left', person => { updateParticipants(list => list.filter(p => p.userId !== person.userId)); for (const [peerId, pc] of peersRef.current) { if (pc.__userId === person.userId || peerId === person.socketId) { pc.close(); peersRef.current.delete(peerId); audioRef.current.get(peerId)?.pause(); audioRef.current.delete(peerId) } } setNotice('A participant left') })
      listen('voice:mic', ({ userId, muted: remoteMuted, serverMuted = false }) => {
        updateParticipants(list => list.map(p => p.userId === userId ? { ...p, microphoneStatus: remoteMuted ? 'muted' : 'unmuted', serverMuted } : p))
        for (const [peerId, pc] of peersRef.current) if (pc.__userId === userId) {
          const audio = audioRef.current.get(peerId)
          if (audio) audio.muted = deafened || remoteMuted
        }
      })
      listen('voice:speaking', ({ userId, speaking: active }) => updateParticipants(list => list.map(p => p.userId === userId ? { ...p, speaking: active } : p)))
      listen('voice:offer', async payload => { try { await handleOffer(payload) } catch (e) { setError(`Could not connect audio: ${e.message}`) } })
      listen('voice:answer', async ({ from, description }) => { const pc = peersRef.current.get(from); if (pc) await setPeerRemoteDescription(pc, description) })
      listen('voice:ice', async ({ from, candidate }) => { if (candidate) await addPeerIceCandidate(from, candidate) })
      setError('')
      socket.emit('voice:join', { channelId: channel._id }, async result => {
        if (!result?.ok) { setError(result?.error || 'Could not join voice channel'); stream.getTracks().forEach(track => track.stop()); return }
        setJoinedChannel(channel)
        updateParticipants(result.participants)
      })
    } catch (e) {
      streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null
      setError(e.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow microphone access and try again.' : e.name === 'NotFoundError' ? 'No microphone was found. Connect a microphone and try again.' : e.message)
    } finally { setBusy(false) }
  }

  async function leaveVoice() {
    socketRef.current?.emit('voice:leave')
    for (const [event, handler] of socketListenersRef.current) socketRef.current?.off(event, handler)
    socketListenersRef.current = []
    socketRef.current = null
    peersRef.current.forEach(pc => pc.close()); peersRef.current.clear()
    pendingIceRef.current.clear()
    audioRef.current.forEach(audio => { audio.pause(); audio.srcObject = null }); audioRef.current.clear()
    streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null
    audioContextRef.current?.close().catch(() => {}); audioContextRef.current = null
    clearInterval(speakingTimerRef.current)
    setSpeaking(false); setJoinedChannel(null); updateParticipants([]); setMuted(true); setDeafened(false)
  }
  function toggleMic() {
    const nextMuted = !muted
    const selfParticipant = participants.find(person => person.userId === user._id)
    if (!nextMuted && selfParticipant?.serverMuted) { setNotice('The workspace owner has muted your microphone.'); return }
    streamRef.current?.getAudioTracks().forEach(track => { track.enabled = !nextMuted })
    setMuted(nextMuted)
    socketRef.current?.emit('voice:mic', { muted: nextMuted }, result => {
      if (!result?.ok) {
        streamRef.current?.getAudioTracks().forEach(track => { track.enabled = false })
        setMuted(true); setError(result?.error || 'Could not update microphone state')
      }
    })
    if (!nextMuted) startSpeakingDetection()
    else { clearInterval(speakingTimerRef.current); socketRef.current?.emit('voice:speaking', { speaking: false }); setSpeaking(false) }
  }
  function moderateParticipantMic(person) {
    const nextMuted = !person.serverMuted
    socketRef.current?.emit('voice:moderate-mic', { userId: person.userId, muted: nextMuted }, result => {
      if (!result?.ok) setError(result?.error || 'Could not moderate this microphone')
    })
  }
  function startSpeakingDetection() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass || !streamRef.current) return
    audioContextRef.current?.close().catch(() => {})
    const context = new AudioContextClass(); audioContextRef.current = context
    const analyser = context.createAnalyser(); analyser.fftSize = 512
    context.createMediaStreamSource(streamRef.current).connect(analyser)
    const values = new Uint8Array(analyser.frequencyBinCount)
    speakingTimerRef.current = setInterval(() => {
      analyser.getByteFrequencyData(values)
      const active = values.reduce((sum, value) => sum + value, 0) / values.length > 16
      setSpeaking(previous => { if (previous !== active) socketRef.current?.emit('voice:speaking', { speaking: active }); return active })
    }, 180)
  }
  function toggleDeafen() {
    const next = !deafened; setDeafened(next)
    audioRef.current.forEach(audio => { audio.muted = next })
    if (next && !muted) toggleMic()
  }

  toggleMicRef.current = toggleMic
  const voiceActive = Boolean(joinedChannel && (speaking || participants.some(person => person.speaking)))
  const currentUserIsOwner = participants.some(person => person.userId === user._id && person.isOwner)
  const selfServerMuted = participants.some(person => person.userId === user._id && person.serverMuted)

  return (
    <main className={`${className} voice-page-enter flex-1 min-w-0 p-5 md:p-8 overflow-y-auto`}>
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="font-mono text-xs uppercase tracking-[0.18em] mb-2" style={{ color: 'var(--color-teal)' }}>Live collaboration</p><h1 className="font-display text-3xl">Voice channels</h1><p className="text-sm mt-1" style={{ color: '#75725f' }}>Choose a workspace, then create or join a voice room.</p></div>
          {workspaces.length > 0 && <label className="flex flex-col gap-1 text-xs" style={{ color: '#75725f' }}>Your workspace<select aria-label="Select workspace" value={workspaceId} onChange={e => { setWorkspaceId(e.target.value); onWorkspaceChange?.(e.target.value) }} className="rounded-xl border px-3 py-2 text-sm" style={{ borderColor: 'var(--color-paper-line)', background: 'white' }}>{workspaces.map(ws => <option key={ws._id} value={ws._id}>{ws.name}</option>)}</select></label>}
        </header>
        {error && <div role="alert" className="rounded-xl px-4 py-3 text-sm" style={{ color: '#a43b32', background: 'rgba(220,90,74,0.1)' }}>{error}</div>}
        {notice && <div role="status" className="rounded-xl px-4 py-2 text-sm" style={{ color: '#24756e', background: 'rgba(47,194,184,0.12)' }} onClick={() => setNotice('')}>{notice}</div>}
        {workspaces.length === 0 && <section className="rounded-2xl border bg-white p-5" style={{ borderColor: 'var(--color-paper-line)' }}><h2 className="font-display text-xl">No workspace yet</h2><p className="mt-1 text-sm" style={{ color: '#75725f' }}>Create a workspace or join a team from the Dashboard. Then return here to set up voice channels.</p></section>}
        <div className="mx-auto w-full space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <article className="voice-stat-card rounded-2xl border bg-white p-4" style={{ borderColor: 'var(--color-paper-line)', '--card-index': 0 }}><div className="flex items-center gap-2 text-xs" style={{ color: '#8a8672' }}><Users size={15} /> ACTIVE WORKSPACE</div><p className="mt-2 truncate font-semibold">{workspaces.find(ws => ws._id === workspaceId)?.name || 'No workspace selected'}</p></article>
            <article className="voice-stat-card rounded-2xl border bg-white p-4" style={{ borderColor: 'var(--color-paper-line)', '--card-index': 1 }}><div className="flex items-center gap-2 text-xs" style={{ color: '#8a8672' }}><Radio size={15} /> VOICE ROOMS</div><p className="mt-2 font-semibold">{channels.length} {channels.length === 1 ? 'room' : 'rooms'} available</p></article>
            <article className="voice-stat-card rounded-2xl border bg-white p-4" style={{ borderColor: 'var(--color-paper-line)', '--card-index': 2 }}><div className="flex items-center gap-2 text-xs" style={{ color: '#8a8672' }}><AudioLines size={15} /> YOUR STATUS</div><p className="mt-2 font-semibold" style={{ color: joinedChannel ? '#168875' : 'var(--color-ink)' }}>{joinedChannel ? `In ${joinedChannel.name}` : 'Ready to join'}</p></article>
          </div>
          <section className="voice-main-card rounded-2xl overflow-hidden text-paper shadow-xl" style={{ background: 'var(--color-ink)' }}>
            <header className="voice-hero relative overflow-hidden p-6 border-b flex items-center justify-between" style={{ borderColor: '#2b2d3a', background: 'radial-gradient(ellipse at 85% 10%, rgba(47,194,184,.18), transparent 45%)' }}><div className="relative z-10"><div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${joinedChannel ? 'bg-emerald-400 animate-pulse' : 'bg-gray-500'}`} /><p className="font-mono text-xs uppercase tracking-widest" style={{ color: 'var(--color-teal)' }}>{joinedChannel ? (voiceActive ? 'Speaking live' : 'Connected') : 'Voice room'}</p></div><h2 className="font-display text-2xl mt-1">{joinedChannel?.name || 'Find your room'}</h2><p className="mt-1 text-xs" style={{ color: '#a5a49a' }}>{joinedChannel ? `${participants.length} ${participants.length === 1 ? 'person' : 'people'} connected` : 'Pick a room and join the conversation'}</p></div><div className="flex items-center gap-3"><div className={`voice-equalizer ${voiceActive ? 'is-live' : ''}`} aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6].map(bar => <span key={bar} style={{ '--bar-index': bar }} />)}</div><span className="text-xs">{participants.length} <Users size={14} className="inline" /></span><button onClick={() => joinedChannel ? leaveVoice() : setMinimized(value => !value)} aria-label={joinedChannel ? 'Leave voice room' : minimized ? 'Expand panel' : 'Minimize panel'} className="p-2 rounded-lg hover:bg-white/10">{minimized ? <RefreshCw size={16} /> : <X size={16} />}</button></div></header>
            {!minimized && <div className="p-5 space-y-5">
              {!joinedChannel && <><p className="text-xs" style={{ color: '#c1beb1' }}>{workspaceId ? `Rooms in ${workspaces.find(ws => ws._id === workspaceId)?.name}. Everyone must choose the same workspace and room.` : 'Create or join a workspace first to see its rooms.'}</p><form onSubmit={createChannel} className="flex gap-2"><input value={channelName} onChange={e => setChannelName(e.target.value)} placeholder="New room name (for example, General)" className="min-w-0 flex-1 rounded-lg px-3 py-2 text-sm text-white" style={{ background: '#242632', border: '1px solid #3a3c48' }} required disabled={!workspaceId} /><button aria-label="Create voice room" className="rounded-lg px-3" style={{ background: 'var(--color-teal)', color: 'var(--color-ink)' }} disabled={!workspaceId}><Plus size={16} /></button></form></>}
              <div className="space-y-2">{channels.map((channel, index) => <div key={channel._id} className={`voice-room-row flex items-center gap-3 rounded-xl px-4 py-3.5 ${focusChannelId === channel._id ? 'is-focused' : ''} ${joinedChannel?._id === channel._id ? 'is-connected' : ''}`} style={{ background: joinedChannel?._id === channel._id ? 'rgba(47,194,184,.12)' : '#1c1e29', '--room-index': index }}><span className="voice-room-icon"><Radio size={17} /></span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{channel.name}</span><span className="mt-0.5 block text-[10px]" style={{ color: '#8b8a80' }}>{joinedChannel?._id === channel._id ? 'You are connected' : `${channel.participantCount || 0} ${channel.participantCount === 1 ? 'person' : 'people'} here`}</span></span>{joinedChannel?._id === channel._id ? <button onClick={leaveVoice} className="rounded-lg px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-400/10">Leave room</button> : <button onClick={() => joinVoice(channel)} disabled={busy || !!joinedChannel} className="rounded-lg px-4 py-2 text-xs font-bold disabled:opacity-40" style={{ background: 'var(--color-amber)', color: 'var(--color-ink)' }}>{busy ? 'Joining…' : focusChannelId === channel._id ? 'Join selected' : 'Join room'}</button>}</div>)}{channels.length === 0 && <div className="rounded-xl border border-dashed p-5 text-center" style={{ borderColor: '#3a3c48' }}><CircleHelp size={20} className="mx-auto" style={{ color: 'var(--color-teal)' }} /><p className="mt-2 text-sm">No rooms in this workspace yet</p><p className="mt-1 text-xs" style={{ color: '#8b8a80' }}>Create your first room above, then invite your teammates to join the conversation.</p></div>}</div>
              {joinedChannel && <>
                <div className="space-y-2"><p className="font-mono text-[10px] uppercase tracking-widest" style={{ color: '#8b8a80' }}>People in this room · {participants.length}</p>{participants.map(person => <div key={person.userId} className={`flex items-center gap-3 p-3 rounded-xl ${person.speaking || person.userId === user._id && speaking ? 'voice-speaking' : ''}`} style={{ background: '#242632' }}><div className="w-9 h-9 rounded-full flex items-center justify-center font-semibold text-sm" style={{ background: person.isOwner ? 'var(--color-amber)' : 'var(--color-teal)', color: 'var(--color-ink)' }}>{person.name.split(/\s+/).map(part => part[0]).join('').slice(0,2).toUpperCase()}</div><div className="min-w-0 flex-1"><p className="text-sm truncate">{person.name}{person.isOwner ? ` (${person.userId === user._id ? 'you · ' : ''}Owner)` : person.userId === user._id ? ' (you)' : ''}</p><p className="text-[10px]" style={{ color: person.serverMuted ? '#f4b74b' : '#8b8a80' }}>{person.serverMuted ? 'Muted by workspace owner' : person.userId === user._id && speaking ? 'Speaking' : 'In voice'}</p></div>{person.microphoneStatus === 'muted' ? <MicOff size={15} color={person.serverMuted ? '#f4b74b' : '#f2665e'} /> : <Mic size={15} color="#2fc2b8" />}{currentUserIsOwner && person.userId !== user._id && <button onClick={() => moderateParticipantMic(person)} aria-label={`${person.serverMuted ? 'Allow' : 'Mute'} ${person.name}`} title={person.serverMuted ? 'Allow microphone audio' : 'Mute microphone'} className="rounded-lg px-2.5 py-2 text-[11px] font-semibold" style={{ color: person.serverMuted ? '#12131a' : '#f8f5ec', background: person.serverMuted ? 'var(--color-amber)' : '#353744' }}>{person.serverMuted ? 'Allow audio' : 'Mute'}</button>}</div>)}</div>
                {selfServerMuted && <p role="status" className="rounded-lg px-3 py-2 text-xs" style={{ background: 'rgba(242,183,5,.12)', color: '#f4b74b' }}>The workspace owner muted your microphone. Only they can allow your audio again.</p>}
                <div className="grid grid-cols-2 gap-2"><button onClick={toggleMic} disabled={selfServerMuted && muted} className="rounded-xl py-3 flex items-center justify-center gap-2 text-sm disabled:cursor-not-allowed disabled:opacity-60" style={{ background: muted ? '#f2665e' : '#2fc2b8', color: 'var(--color-ink)' }}>{muted ? <MicOff size={17} /> : <Mic size={17} />}{muted ? 'Unmute' : 'Mute'}</button><button onClick={toggleDeafen} className="rounded-xl py-3 flex items-center justify-center gap-2 text-sm" style={{ background: deafened ? 'var(--color-amber)' : '#30323e' }}>{deafened ? <VolumeX size={17} /> : <Headphones size={17} />}{deafened ? 'Undeafen' : 'Deafen'}</button></div>
                <label className="flex items-center gap-2 text-xs" style={{ color: '#a5a49a' }}><Volume2 size={15} /> Microphone<select value={audioDeviceId} onChange={e => setAudioDeviceId(e.target.value)} className="min-w-0 flex-1 rounded-md p-2 text-xs text-white" style={{ background: '#242632' }}><option value="">Default device</option>{audioDevices.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label || 'Microphone'}</option>)}</select></label>
                <p className="flex items-center gap-2 text-[10px]" style={{ color: '#8b8a80' }}><Wifi size={13} /> Small peer room · up to 8 people · mic starts muted</p>
              </>}
            </div>}
          </section>
        </div>

      </div>
    </main>
  )
}
