import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import Underline from '@tiptap/extension-underline'
import { TableKit } from '@tiptap/extension-table'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import * as Y from 'yjs'
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness'
import { AlignCenter, AlignLeft, AlignRight, Archive, Bold, Check, ChevronRight, Clock3, Code2, FilePlus2, Folder, FolderPlus, Heading1, Heading2, Heading3, ImagePlus, Italic, List, MessageSquare, MoreHorizontal, PanelRightClose, PanelRightOpen, Plus, Redo2, RotateCcw, Search, Star, Strikethrough, Table2, Trash2, Underline as UnderlineIcon, Link as LinkIcon, ListChecks, Quote, Minus, Undo2, Highlighter } from 'lucide-react'
import { api } from '../lib/api'

const tabs = [
  { id: 'all', label: 'All notes' }, { id: 'recent', label: 'Recent notes' }, { id: 'favorites', label: 'Favorites' },
  { id: 'shared', label: 'Shared with me' }, { id: 'mine', label: 'My documents' }, { id: 'trash', label: 'Trash' },
]

export default function NotesWorkspace({ socket, user, openDocumentRequest, onDocumentSaved }) {
  const [workspaces, setWorkspaces] = useState([])
  const [workspaceId, setWorkspaceId] = useState('')
  const [newWorkspaceName, setNewWorkspaceName] = useState('')
  const [creatingWorkspace, setCreatingWorkspace] = useState(false)
  const [documents, setDocuments] = useState([])
  const [folders, setFolders] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [selected, setSelected] = useState(null)
  const [title, setTitle] = useState('')
  const [, setContent] = useState('')
  const [tab, setTab] = useState('all')
  const [folderId, setFolderId] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [connection, setConnection] = useState('Connecting…')
  const [collaborators, setCollaborators] = useState([])
  const [error, setError] = useState('')
  const [rightPanel, setRightPanel] = useState('outline')
  const [rightOpen, setRightOpen] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [comments, setComments] = useState([])
  const [commentText, setCommentText] = useState('')
  const [versions, setVersions] = useState([])
  const [folderName, setFolderName] = useState('')
  const [showFolderCreate, setShowFolderCreate] = useState(false)
  const [selection, setSelection] = useState({ from: 0, to: 0, text: '' })
  const editorRef = useRef(null)
  const sessionRef = useRef(null)
  const preferredDocumentIdRef = useRef('')
  const handledOpenRequestRef = useRef(null)
  const [session, setSession] = useState(null)

  const loadWorkspaces = useCallback(async () => {
    try {
      const { workspaces: list } = await api.get('/workspaces')
      setWorkspaces(list)
      setWorkspaceId(current => current || list[0]?._id || '')
    } catch (e) { setError(e.message) }
  }, [])

  async function createWorkspace(event) {
    event.preventDefault()
    if (!newWorkspaceName.trim()) return
    setCreatingWorkspace(true); setError('')
    try {
      const { workspace } = await api.post('/workspaces', { name: newWorkspaceName.trim() })
      setWorkspaces(list => [workspace, ...list]); setWorkspaceId(workspace._id); setNewWorkspaceName('')
    } catch (e) { setError(e.message) } finally { setCreatingWorkspace(false) }
  }

  const loadDocuments = useCallback(async () => {
    if (!workspaceId) { setDocuments([]); return }
    const params = new URLSearchParams()
    if (debouncedSearch) params.set('search', debouncedSearch)
    if (tab === 'favorites') params.set('favorite', 'true')
    if (tab === 'trash') params.set('trash', 'true')
    if (tab === 'mine') params.set('mine', 'true')
    if (tab === 'shared') params.set('shared', 'true')
    if (folderId) params.set('folderId', folderId)
    try {
      const { documents: list } = await api.get(`/workspaces/${workspaceId}/documents?${params}`)
      setDocuments(list)
      const preferred = list.find(doc => doc._id === preferredDocumentIdRef.current)
      if (preferred || !list.some(doc => doc._id === selectedId)) {
        const next = preferred || list[0] || null
        setSelectedId(next?._id || '')
        setSelected(next)
        setTitle(next?.title || '')
        setContent(next?.content || '')
        setDirty(false)
      }
    } catch (e) { setError(e.message) }
  }, [workspaceId, debouncedSearch, tab, folderId, selectedId])

  useEffect(() => { loadWorkspaces() }, [loadWorkspaces])
  useEffect(() => {
    if (!socket || !workspaceId) return undefined
    const joinPresence = () => socket.emit('presence:join', { workspaceId, activity: 'Notes' })
    socket.on('connect', joinPresence)
    if (socket.connected) joinPresence()
    return () => socket.off('connect', joinPresence)
  }, [socket, workspaceId])
  useEffect(() => { const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250); return () => window.clearTimeout(timer) }, [search])
  useEffect(() => {
    setSelectedId(''); setSelected(null); setTitle(''); setContent(''); setDirty(false); setFolderId('')
    if (!workspaceId) return
    let active = true
    Promise.all([api.get(`/workspaces/${workspaceId}/documents`), api.get(`/workspaces/${workspaceId}/folders`)]).then(([d, f]) => {
      if (!active) return
      setDocuments(d.documents); setFolders(f.folders)
      const preferred = d.documents.find(doc => doc._id === preferredDocumentIdRef.current)
      const next = preferred || d.documents[0]
      if (next) { setSelected(next); setSelectedId(next._id); setTitle(next.title); setContent(next.content || '') }
    }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [workspaceId])
  useEffect(() => {
    const request = openDocumentRequest
    if (!request?.documentId || handledOpenRequestRef.current === request.nonce) return
    if (dirty && !window.confirm('You have unsaved changes. Discard them and open another note?')) return
    handledOpenRequestRef.current = request.nonce
    preferredDocumentIdRef.current = request.documentId
    setTab('all'); setFolderId(''); setSearch('')
    if (workspaceId !== request.workspaceId) setWorkspaceId(request.workspaceId)
    else void openDocument(request.documentId)
  }, [openDocumentRequest, workspaceId, dirty])
  useEffect(() => { if (workspaceId) loadDocuments() }, [loadDocuments, workspaceId])
  useEffect(() => {
    if (!selectedId || tab === 'trash') { setComments([]); setVersions([]); return }
    api.get(`/workspaces/documents/${selectedId}/comments`).then(result => setComments(result.comments)).catch(() => setComments([]))
    api.get(`/workspaces/documents/${selectedId}/versions`).then(result => setVersions(result.versions)).catch(() => setVersions([]))
  }, [selectedId, tab])

  const editor = useEditor(session ? {
    extensions: [
      // Register these separately below so we can apply app-specific options.
      StarterKit.configure({ undoRedo: false, link: false, underline: false }),
      Underline,
      TableKit.configure({ table: { resizable: true } }),
      Image.configure({ allowBase64: false }),
      Link.configure({ openOnClick: false, autolink: true, defaultProtocol: 'https' }),
      Placeholder.configure({ placeholder: 'Start writing together… Type / for block ideas' }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Highlight.configure({ multicolor: true }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Collaboration.configure({ document: session.doc }),
      CollaborationCaret.configure({
        provider: session.provider,
        user: { id: user?._id, name: user?.name || 'Teammate', color: '#2fc2b8' },
        render: collaborator => {
          const caret = document.createElement('span')
          caret.classList.add('collaboration-caret')
          caret.style.borderColor = collaborator.color || '#2fc2b8'
          const label = document.createElement('span')
          label.classList.add('collaboration-caret-label')
          label.style.backgroundColor = collaborator.color || '#2fc2b8'
          label.textContent = collaborator.name || 'Teammate'
          caret.append(label)
          return caret
        },
        selectionRender: collaborator => ({ class: 'collaboration-selection', style: `background-color:${collaborator.color || '#2fc2b8'}33` }),
      }),
    ],
    content: '',
    editorProps: { attributes: { class: 'notexa-tiptap min-h-[72vh] outline-none text-[15px] leading-8' } },
    onUpdate: ({ editor: updatedEditor }) => { setContent(updatedEditor.getHTML()); setDirty(true) },
    onSelectionUpdate: ({ editor: updatedEditor }) => {
      const { from, to } = updatedEditor.state.selection
      setSelection({ from, to, text: updatedEditor.state.doc.textBetween(from, to, ' ') })
    },
  } : { extensions: [StarterKit.configure({ undoRedo: false })] }, [session, user?._id, user?.name])

  editorRef.current = editor

  useEffect(() => {
    if (!editor || !session) return undefined
    const refreshFromEditor = () => {
      const html = editor.getHTML()
      setContent(html)
      setDocuments(list => list.map(item => item._id === session.documentId ? { ...item, content: html } : item))
    }
    editor.on('update', refreshFromEditor)
    return () => editor.off('update', refreshFromEditor)
  }, [editor, session])

  useEffect(() => {
    if (!selectedId || !socket) { setSession(null); setConnection(socket ? 'Select a note' : 'Waiting for connection'); return }
    const documentId = selectedId
    const doc = new Y.Doc()
    const awareness = new Awareness(doc)
    const sessionState = { documentId, doc, awareness, provider: { awareness } }
    sessionRef.current = sessionState
    setSession(sessionState)
    setConnection(socket.connected ? 'Connecting…' : 'Connection lost')
    const updateRemote = ({ documentId: targetId, update }) => {
      if (targetId === documentId) Y.applyUpdate(doc, new Uint8Array(update), socket)
    }
    const updateAwareness = ({ documentId: targetId, update }) => {
      if (targetId === documentId) applyAwarenessUpdate(awareness, new Uint8Array(update), socket)
    }
    const updatePresence = () => {
      setCollaborators([...awareness.getStates().values()].filter(state => state.user).map(state => state.user))
    }
    const onState = ({ documentId: targetId, update, fresh, legacyContent }) => {
      if (targetId !== documentId) return
      Y.applyUpdate(doc, new Uint8Array(update), socket)
      setConnection('Connected')
      // Yjs merges the server snapshot with edits made locally while disconnected.
      // Send the merged state back so offline edits are durable and visible to peers.
      socket.emit('doc:update', { documentId, update: Y.encodeStateAsUpdate(doc) }, result => {
        if (!result?.ok) setConnection('Connection lost')
        else setConnection('Saved')
      })
      if (fresh && legacyContent) {
        const seed = () => {
          if (!editorRef.current || editorRef.current.isDestroyed || sessionRef.current?.documentId !== documentId) return window.setTimeout(seed, 40)
          if (doc.getXmlFragment('default').length === 0) editorRef.current.commands.setContent(legacyContent)
        }
        window.setTimeout(seed, 0)
      }
    }
    const onConnect = () => {
      setConnection('Connecting…')
      socket.emit('doc:join', { documentId }, result => {
        if (!result?.ok) { setConnection('Offline'); setError(result?.error || 'Could not open this document') }
      })
    }
    const onDisconnect = () => setConnection('Reconnecting…')
    const onPeerLeft = ({ documentId: targetId, clientIds }) => {
      if (targetId === documentId && clientIds?.length) removeAwarenessStates(awareness, clientIds, socket)
      updatePresence()
    }
    const onPeerJoined = ({ documentId: targetId }) => { if (targetId === documentId) socket.emit('doc:awareness', { documentId, update: encodeAwarenessUpdate(awareness, [awareness.clientID]) }) }
    const onDocError = ({ documentId: targetId, message }) => { if (targetId === documentId) { setConnection('Connection lost'); setError(message) } }
    const onLocalUpdate = (update, origin) => {
      if (origin === socket || !socket.connected) return
      setConnection('Saving…')
      socket.emit('doc:update', { documentId, update, content: editorRef.current?.getHTML() || '' }, result => setConnection(result?.ok ? 'Saved' : 'Connection lost'))
    }
    const onLocalAwareness = ({ added, updated, removed }, origin) => {
      updatePresence()
      if (origin === socket || !socket.connected) return
      const clients = [...added, ...updated, ...removed]
      if (clients.length) socket.emit('doc:awareness', { documentId, update: encodeAwarenessUpdate(awareness, clients) })
    }
    doc.on('update', onLocalUpdate)
    awareness.on('update', onLocalAwareness)
    socket.on('doc:state', onState)
    socket.on('doc:update', updateRemote)
    socket.on('doc:awareness', updateAwareness)
    socket.on('doc:peer-left', onPeerLeft)
    socket.on('doc:peer-joined', onPeerJoined)
    socket.on('doc:error', onDocError)
    socket.on('connect', onConnect)
    socket.on('disconnect', onDisconnect)
    if (socket.connected) onConnect()
    return () => {
      if (socket.connected) socket.emit('doc:leave', { documentId })
      awareness.setLocalState(null)
      socket.off('doc:state', onState)
      socket.off('doc:update', updateRemote)
      socket.off('doc:awareness', updateAwareness)
      socket.off('doc:peer-left', onPeerLeft)
      socket.off('doc:peer-joined', onPeerJoined)
      socket.off('doc:error', onDocError)
      socket.off('connect', onConnect)
      socket.off('disconnect', onDisconnect)
      awareness.destroy()
      doc.destroy()
      if (sessionRef.current === sessionState) sessionRef.current = null
    }
  }, [selectedId, socket, user?._id, user?.name])

  async function openDocument(id) {
    if (dirty && !window.confirm('You have unsaved changes. Discard them and open another note?')) return
    setError('')
    try {
      const { document } = await api.get(`/workspaces/documents/${id}`)
      setSelected(document); setSelectedId(document._id); setTitle(document.title); setContent(document.content || ''); setDirty(false)
    } catch (e) { setError(e.message) }
  }
  async function createDocument() {
    if (!workspaceId) return
    setError('')
    try {
      const { document } = await api.post(`/workspaces/${workspaceId}/documents`, { title: 'Untitled' })
      if (folderId) await api.patch(`/workspaces/documents/${document._id}/move`, { folderId })
      setTab('all'); setSelected(document); setSelectedId(document._id); setTitle(document.title); setContent(''); setDirty(false)
      await loadDocuments()
    } catch (e) { setError(e.message) }
  }
  async function saveDocument() {
    if (!selectedId || tab === 'trash') return
    setSaving(true); setError('')
    try {
      const { document } = await api.put(`/workspaces/documents/${selectedId}`, { title: title.trim() || 'Untitled', content: editor?.getHTML() || '' })
      setSelected(document); setTitle(document.title); setDirty(false); await loadDocuments(); onDocumentSaved?.()
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }
  async function updateDocumentAction(action, doc = selected) {
    if (!doc) return
    try {
      if (action === 'favorite') await api.patch(`/workspaces/documents/${doc._id}/favorite`)
      if (action === 'duplicate') await api.post(`/workspaces/documents/${doc._id}/duplicate`, {})
      if (action === 'trash') await api.delete(`/workspaces/documents/${doc._id}`)
      if (action === 'restore') await api.post(`/workspaces/documents/${doc._id}/restore`, {})
      if (action === 'permanent') await api.delete(`/workspaces/documents/${doc._id}/permanent`)
      await loadDocuments()
      if (['trash', 'permanent'].includes(action) && selectedId === doc._id) { setSelected(null); setSelectedId(''); setTitle(''); setContent('') }
    } catch (e) { setError(e.message) }
  }
  async function moveDocument(targetFolderId) {
    if (!selectedId) return
    try { const { document } = await api.patch(`/workspaces/documents/${selectedId}/move`, { folderId: targetFolderId || null }); setSelected(document); await loadDocuments() } catch (e) { setError(e.message) }
  }
  async function createFolder(event) {
    event.preventDefault()
    try {
      const { folder } = await api.post(`/workspaces/${workspaceId}/folders`, { name: folderName, parentFolderId: folderId || null })
      setFolders(list => [...list, folder]); setFolderName(''); setShowFolderCreate(false)
    } catch (e) { setError(e.message) }
  }
  async function createComment(event) {
    event.preventDefault()
    if (!commentText.trim() || !selectedId) return
    try { const { comment } = await api.post(`/workspaces/documents/${selectedId}/comments`, { content: commentText.trim(), anchor: selection.to > selection.from ? JSON.stringify({ from: selection.from, to: selection.to }) : '' }); setComments(list => [...list, comment]); setCommentText('') } catch (e) { setError(e.message) }
  }
  async function restoreVersion(versionId) {
    if (!window.confirm('Restore this version? The current text will be saved to history first.')) return
    try {
      const { document } = await api.post(`/workspaces/documents/${selectedId}/versions/${versionId}/restore`, {})
      setSelected(document); setTitle(document.title); setContent(document.content); editor?.commands.setContent(document.content || ''); setDirty(false)
      const result = await api.get(`/workspaces/documents/${selectedId}/versions`); setVersions(result.versions)
    } catch (e) { setError(e.message) }
  }
  function format(command) {
    if (!editor) return
    const chain = editor.chain().focus()
    const actions = {
      bold: () => chain.toggleBold().run(), italic: () => chain.toggleItalic().run(), underline: () => chain.toggleUnderline().run(), strike: () => chain.toggleStrike().run(), code: () => chain.toggleCode().run(),
      h1: () => chain.toggleHeading({ level: 1 }).run(), h2: () => chain.toggleHeading({ level: 2 }).run(), h3: () => chain.toggleHeading({ level: 3 }).run(),
      bullet: () => chain.toggleBulletList().run(), numbered: () => chain.toggleOrderedList().run(), task: () => chain.toggleTaskList().run(), quote: () => chain.toggleBlockquote().run(), divider: () => chain.setHorizontalRule().run(),
      left: () => chain.setTextAlign('left').run(), center: () => chain.setTextAlign('center').run(), right: () => chain.setTextAlign('right').run(), highlight: () => chain.toggleHighlight({ color: '#ffe17a' }).run(), undo: () => chain.undo().run(), redo: () => chain.redo().run(),
    }
    actions[command]?.()
  }
  function insertLink() {
    if (!editor) return
    const raw = window.prompt('Paste a web link')
    if (!raw) return
    try { const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`); if (!['http:', 'https:'].includes(url.protocol)) return; editor.chain().focus().extendMarkRange('link').setLink({ href: url.href }).run() } catch { setError('Enter a valid web link.') }
  }
  function insertImage() {
    if (!editor) return
    const raw = window.prompt('Paste an image URL (https://)')
    if (!raw) return
    try { const url = new URL(raw); if (url.protocol !== 'https:') throw new Error(); editor.chain().focus().setImage({ src: url.href, alt: 'Shared document image' }).run() } catch { setError('Use a valid HTTPS image URL.') }
  }
  function insertTable() { editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() }

  const headings = useMemo(() => {
    const items = []
    editor?.state.doc.descendants((node, position) => {
      if (node.type.name === 'heading') items.push({ text: node.textContent || 'Untitled heading', position, level: node.attrs.level })
    })
    return items
  }, [editor])
  const selectedWorkspace = workspaces.find(workspace => workspace._id === workspaceId)
  const isTrash = tab === 'trash'

  return <main className="flex-1 min-w-0 h-screen overflow-hidden flex flex-col" style={{ background: 'var(--color-paper)' }}>
    <header className="flex items-center gap-3 px-5 py-3 border-b" style={{ borderColor: 'var(--color-paper-line)' }}>
      <div className="min-w-0"><p className="font-mono text-[10px] uppercase tracking-[0.18em]" style={{ color: 'var(--color-teal)' }}>Notes workspace</p><h1 className="font-display text-xl">Your documents</h1></div>
      <select aria-label="Workspace" value={workspaceId} onChange={event => setWorkspaceId(event.target.value)} className="ml-auto max-w-52 rounded-lg border bg-white px-3 py-2 text-sm" style={{ borderColor: 'var(--color-paper-line)' }}><option value="">Select workspace</option>{workspaces.map(workspace => <option key={workspace._id} value={workspace._id}>{workspace.name}</option>)}</select>
      <form onSubmit={createWorkspace} className="flex items-center gap-1.5"><input aria-label="New workspace name" value={newWorkspaceName} onChange={event => setNewWorkspaceName(event.target.value)} placeholder="New workspace" maxLength={80} required className="w-28 rounded-lg border bg-white px-2 py-2 text-xs sm:w-36" style={{ borderColor: 'var(--color-paper-line)' }} /><button onClick={event => { if (!newWorkspaceName.trim()) { event.preventDefault(); event.currentTarget.form.querySelector('input')?.focus() } }} disabled={creatingWorkspace} className="rounded-lg border bg-white px-2.5 py-2 text-xs font-medium disabled:opacity-50" style={{ borderColor: 'var(--color-paper-line)' }}>{creatingWorkspace ? 'Creating…' : 'Create'}</button></form>
      <button onClick={createDocument} disabled={!workspaceId || isTrash} className="rounded-lg px-3 py-2 text-sm font-semibold flex items-center gap-2 disabled:opacity-40" style={{ background: 'var(--color-amber)' }}><FilePlus2 size={16} /> New note</button>
      <button onClick={() => setLibraryOpen(open => !open)} aria-label={libraryOpen ? 'Hide notes library' : 'Show notes library'} title={libraryOpen ? 'Hide notes library' : 'Show notes library'} className="rounded-lg border bg-white p-2" style={{ borderColor: 'var(--color-paper-line)' }}>{libraryOpen ? <PanelRightClose size={17} className="rotate-180" /> : <PanelRightOpen size={17} className="rotate-180" />}</button>
      {selected && !isTrash && <button onClick={() => setRightOpen(open => !open)} aria-label={rightOpen ? 'Hide details panel' : 'Show details panel'} title={rightOpen ? 'Hide details' : 'Show details'} className="rounded-lg border bg-white p-2" style={{ borderColor: 'var(--color-paper-line)' }}>{rightOpen ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}</button>}
    </header>
    {error && <div role="alert" className="mx-5 mt-3 rounded-lg px-3 py-2 text-sm" style={{ color: '#a43b32', background: 'rgba(220,90,74,0.1)' }}>{error}<button className="ml-3 underline" onClick={() => setError('')}>Dismiss</button></div>}
    <div className="flex flex-1 min-h-0">
      {libraryOpen && <aside className="w-56 shrink-0 border-r p-3 flex flex-col gap-3 overflow-y-auto" style={{ borderColor: 'var(--color-paper-line)' }}>
        <label className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: '#8a8672' }} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search notes" className="w-full rounded-lg border bg-white py-2 pl-9 pr-3 text-sm" style={{ borderColor: 'var(--color-paper-line)' }} /></label>
        <nav className="space-y-1">{tabs.map(item => <button key={item.id} onClick={() => { setTab(item.id); setFolderId('') }} className="w-full rounded-lg px-3 py-2 text-left text-sm" style={{ background: tab === item.id ? 'var(--color-paper-dim)' : 'transparent', fontWeight: tab === item.id ? 600 : 400 }}>{item.label}</button>)}</nav>
        <div className="flex items-center justify-between"><p className="font-mono text-[10px] uppercase tracking-widest" style={{ color: '#8a8672' }}>Folders</p><button onClick={() => setShowFolderCreate(value => !value)} aria-label="Create folder" title="Create folder" className="rounded p-1 hover:bg-white"><FolderPlus size={15} /></button></div>
        {showFolderCreate && <form onSubmit={createFolder} className="flex gap-1"><input autoFocus value={folderName} onChange={event => setFolderName(event.target.value)} placeholder="Folder name" className="min-w-0 flex-1 rounded border bg-white px-2 py-1 text-xs" required /><button aria-label="Save folder" className="rounded bg-amber-400 px-2"><Check size={13} /></button></form>}
        <div className="space-y-1"><button onClick={() => setFolderId('')} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm" style={{ background: folderId === '' ? 'rgba(255,255,255,.65)' : 'transparent' }}><Folder size={14} /> All folders</button>{folders.map(folder => <button key={folder._id} onClick={() => { setFolderId(folder._id); setTab('all') }} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm truncate" style={{ background: folderId === folder._id ? 'rgba(255,255,255,.65)' : 'transparent' }}><ChevronRight size={13} /><Folder size={14} />{folder.name}</button>)}</div>
        {workspaceId && <p className="mt-auto text-xs leading-5" style={{ color: '#8a8672' }}>Workspace: <strong>{selectedWorkspace?.name}</strong><br />Members with access can open these notes.</p>}
      </aside>}
      {libraryOpen && <section className="w-60 shrink-0 border-r p-3 overflow-y-auto" style={{ borderColor: 'var(--color-paper-line)' }}>
        <div className="flex items-center justify-between px-2 pb-2"><p className="font-semibold text-sm">{isTrash ? 'Trash' : tab === 'favorites' ? 'Favorites' : 'Notes'}</p><span className="text-xs" style={{ color: '#8a8672' }}>{documents.length}</span></div>
        <div className="space-y-1">{documents.map(doc => <article key={doc._id} className="group rounded-xl p-3" style={{ background: selectedId === doc._id ? 'white' : 'transparent', border: selectedId === doc._id ? '1px solid var(--color-paper-line)' : '1px solid transparent' }}>
          <button onClick={() => { if (isTrash) { setSelected(doc); setSelectedId(doc._id); setTitle(doc.title); setContent(doc.content || '') } else void openDocument(doc._id) }} className="w-full text-left"><div className="flex items-center gap-2"><FilePlus2 size={15} style={{ color: 'var(--color-amber-deep)' }} /><span className="truncate text-sm font-medium">{doc.title}</span>{doc.favorites?.length > 0 && <Star size={13} fill="var(--color-amber)" style={{ color: 'var(--color-amber)' }} />}</div><p className="mt-1 truncate text-xs" style={{ color: '#8a8672' }}>{doc.content?.replace(/[#*`_]/g, '').slice(0, 70) || 'Empty note'}</p><p className="mt-2 text-[10px]" style={{ color: '#aaa48e' }}>{new Date(doc.updatedAt).toLocaleDateString()}</p></button>
          <div className="mt-2 hidden items-center gap-1 group-hover:flex">{isTrash ? <><button onClick={() => updateDocumentAction('restore', doc)} title="Restore" className="rounded p-1 hover:bg-[var(--color-paper-dim)]"><RotateCcw size={14} /></button><button onClick={() => updateDocumentAction('permanent', doc)} title="Permanently delete" className="rounded p-1 text-red-600 hover:bg-red-50"><Trash2 size={14} /></button></> : <><button onClick={() => updateDocumentAction('favorite', doc)} title="Favorite" className="rounded p-1 hover:bg-[var(--color-paper-dim)]"><Star size={14} /></button><button onClick={() => updateDocumentAction('duplicate', doc)} title="Duplicate" className="rounded p-1 hover:bg-[var(--color-paper-dim)]"><Archive size={14} /></button><button onClick={() => updateDocumentAction('trash', doc)} title="Move to trash" className="rounded p-1 hover:bg-red-50"><Trash2 size={14} /></button></>}</div>
        </article>)}{documents.length === 0 && <p className="p-3 text-sm" style={{ color: '#8a8672' }}>No notes here yet.</p>}</div>
      </section>}
      <section className="min-w-0 flex-1 overflow-y-auto">
        {selected && !isTrash ? <div className="mx-auto w-full max-w-6xl px-5 py-5 md:px-8 xl:px-12">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs" style={{ color: '#8a8672' }}><span>{selectedWorkspace?.name || 'Workspace'}</span><ChevronRight size={13} /><span>{selected.title}</span><span className="ml-auto flex items-center gap-1">{saving ? <><Clock3 size={13} /> Saving</> : dirty ? 'Unsaved changes' : <><Check size={13} /> Saved to workspace</>}</span></div>
          <input value={title} onChange={event => { setTitle(event.target.value); setDirty(true) }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} placeholder="Untitled" className="mb-3 w-full bg-transparent font-display text-4xl outline-none" />
          <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-1 rounded-xl border bg-white/95 p-1.5 shadow-sm backdrop-blur" style={{ borderColor: 'var(--color-paper-line)' }}>
            {[
              ['Bold', Bold, 'bold'], ['Italic', Italic, 'italic'], ['Underline', UnderlineIcon, 'underline'], ['Strike', Strikethrough, 'strike'],
              ['Heading 1', Heading1, 'h1'], ['Heading 2', Heading2, 'h2'], ['Heading 3', Heading3, 'h3'], ['Bullet list', List, 'bullet'],
              ['Task list', ListChecks, 'task'], ['Quote', Quote, 'quote'], ['Code block', Code2, 'code'], ['Divider', Minus, 'divider'],
              ['Align left', AlignLeft, 'left'], ['Align center', AlignCenter, 'center'], ['Align right', AlignRight, 'right'], ['Highlight', Highlighter, 'highlight'],
              ['Insert link', LinkIcon, 'link'], ['Insert image', ImagePlus, 'image'], ['Insert table', Table2, 'table'], ['Undo', Undo2, 'undo'], ['Redo', Redo2, 'redo'],
            ].map(([label, Icon, command]) => <button key={label} type="button" title={label} aria-label={label} onClick={() => command === 'link' ? insertLink() : command === 'image' ? insertImage() : command === 'table' ? insertTable() : format(command)} className="rounded-md p-1.5 hover:bg-[var(--color-paper-dim)]"><Icon size={14} /></button>)}
            <span className="ml-2 flex items-center gap-1.5 border-l pl-3 text-xs" style={{ borderColor: 'var(--color-paper-line)', color: connection === 'Connected' || connection === 'Saved' ? '#198d76' : '#8a8672' }} title={connection}>{connection === 'Connected' || connection === 'Saved' ? <span className="h-2 w-2 rounded-full bg-emerald-500" /> : <span className="h-2 w-2 rounded-full bg-amber-400" />}{connection === 'Connected' || connection === 'Saved' ? `${collaborators.length || 1} here` : connection}</span>
            <select aria-label="Move to folder" value={selected.folderId || ''} onChange={event => moveDocument(event.target.value)} className="ml-auto max-w-40 rounded-lg border px-2 py-1.5 text-xs" style={{ borderColor: 'var(--color-paper-line)' }}><option value="">No folder</option>{folders.map(folder => <option key={folder._id} value={folder._id}>{folder.name}</option>)}</select>
            <button onClick={() => updateDocumentAction('favorite')} title="Toggle favorite" className="rounded-lg p-2 hover:bg-[var(--color-paper-dim)]"><Star size={15} /></button>
            <button onClick={saveDocument} disabled={!dirty || saving} className="rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-40" style={{ background: 'var(--color-ink)', color: 'white' }}>{saving ? 'Saving…' : 'Save'}</button>
          </div>
          {editor ? <EditorContent editor={editor} /> : <div className="min-h-[58vh] text-sm" style={{ color: '#8a8672' }}>{connection}</div>}
          <div className="mt-2 flex flex-wrap items-center gap-2" aria-label="Collaborators editing this note">{collaborators.map(person => <span key={person.id} title={person.name} className="rounded-full px-2 py-1 text-[11px]" style={{ background: `${person.color || '#2fc2b8'}22`, color: person.color || '#167b74' }}>{person.name || 'Teammate'}</span>)}</div>
          <div className="mt-5 flex items-center gap-4 border-t pt-4 text-xs" style={{ borderColor: 'var(--color-paper-line)', color: '#8a8672' }}><span>Last edited {selected.updatedAt ? new Date(selected.updatedAt).toLocaleString() : ''}</span><button onClick={() => { setRightPanel('comments'); setRightOpen(true) }} className="flex items-center gap-1"><MessageSquare size={14} /> Comments ({comments.length})</button><button onClick={() => { setRightPanel('history'); setRightOpen(true) }} className="flex items-center gap-1"><Clock3 size={14} /> Version history</button><button onClick={() => updateDocumentAction('duplicate')} className="ml-auto flex items-center gap-1"><MoreHorizontal size={14} /> Duplicate</button></div>
        </div> : isTrash && selected ? <div className="m-auto p-8 text-center"><h2 className="font-display text-2xl">{selected.title}</h2><p className="mt-2 text-sm">This note is in the trash.</p><button onClick={() => updateDocumentAction('restore')} className="mt-4 rounded-lg px-4 py-2" style={{ background: 'var(--color-amber)' }}>Restore note</button></div> : <div className="flex h-full flex-col items-center justify-center p-8 text-center"><FilePlus2 size={32} style={{ color: 'var(--color-amber-deep)' }} /><h2 className="mt-4 font-display text-2xl">Select a note or start a new one</h2><p className="mt-2 text-sm" style={{ color: '#8a8672' }}>Notes are stored in your selected workspace.</p><button onClick={createDocument} disabled={!workspaceId || isTrash} className="mt-5 rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-40" style={{ background: 'var(--color-amber)' }}><Plus size={15} className="mr-1 inline" /> Create note</button></div>}
      </section>
      {rightOpen && <aside className="hidden w-72 shrink-0 border-l p-4 xl:block overflow-y-auto" style={{ borderColor: 'var(--color-paper-line)' }}>
        <div className="mb-4 flex gap-1 border-b pb-2" style={{ borderColor: 'var(--color-paper-line)' }}>{[['outline', 'Outline'], ['comments', 'Comments'], ['history', 'History']].map(([id, label]) => <button key={id} onClick={() => setRightPanel(id)} className="rounded-md px-2 py-1.5 text-xs" style={{ background: rightPanel === id ? 'var(--color-paper-dim)' : 'transparent' }}>{label}</button>)}</div>
        {rightPanel === 'outline' && <div><h3 className="mb-3 font-semibold text-sm">Document outline</h3>{headings.map(({ text, position, level }, index) => <button key={`${position}-${index}`} onClick={() => editor?.chain().focus().setTextSelection(position + 1).run()} className="block w-full truncate py-1 text-left text-xs" style={{ paddingLeft: `${Math.max(0, level - 1) * 10}px`, color: '#706b5c' }}>{text}</button>)}{headings.length === 0 && <p className="text-xs" style={{ color: '#8a8672' }}>Add headings to build an outline.</p>}</div>}
        {rightPanel === 'comments' && <div><h3 className="mb-3 font-semibold text-sm">Discussion</h3><form onSubmit={createComment} className="mb-4 space-y-2"><textarea value={commentText} onChange={event => setCommentText(event.target.value)} placeholder="Add a comment" className="w-full rounded-lg border bg-white p-2 text-xs" rows={3} style={{ borderColor: 'var(--color-paper-line)' }} /><button disabled={!selectedId || !commentText.trim()} className="rounded-md px-3 py-1.5 text-xs disabled:opacity-40" style={{ background: 'var(--color-ink)', color: 'white' }}>Comment</button></form><div className="space-y-3">{comments.filter(comment => !comment.parentCommentId).map(comment => <article key={comment._id} className="rounded-lg bg-white p-3 text-xs"><p className="font-semibold">{comment.authorId?.name || 'Teammate'} <span className="font-normal" style={{ color: '#8a8672' }}>{new Date(comment.createdAt).toLocaleDateString()}</span></p><p className="mt-2 whitespace-pre-wrap">{comment.content}</p><div className="mt-2 flex gap-3"><button onClick={async () => { const reply = window.prompt('Write a reply'); if (!reply?.trim()) return; try { const { comment: response } = await api.post(`/workspaces/documents/${selectedId}/comments`, { content: reply.trim(), parentCommentId: comment._id }); setComments(list => [...list, response]) } catch (e) { setError(e.message) } }} className="underline">Reply</button><button onClick={async () => { const { comment: updated } = await api.patch(`/workspaces/documents/${selectedId}/comments/${comment._id}`, { resolved: !comment.resolved }); setComments(list => list.map(item => item._id === updated._id ? updated : item)) }} className="underline">{comment.resolved ? 'Reopen' : 'Resolve'}</button></div>{comments.filter(reply => reply.parentCommentId === comment._id).map(reply => <div key={reply._id} className="mt-3 border-l-2 pl-3" style={{ borderColor: 'var(--color-paper-line)' }}><p className="font-semibold">{reply.authorId?.name || 'Teammate'}</p><p className="mt-1 whitespace-pre-wrap">{reply.content}</p></div>)}</article>)}</div></div>}
        {rightPanel === 'history' && <div><h3 className="mb-3 font-semibold text-sm">Version history</h3><div className="space-y-2">{versions.map((version, index) => <article key={version._id} className="rounded-lg bg-white p-3 text-xs"><p className="font-medium">Version {versions.length - index}</p><p className="mt-1" style={{ color: '#8a8672' }}>{version.createdBy?.name || 'Editor'} · {new Date(version.createdAt).toLocaleString()}</p><button onClick={() => restoreVersion(version._id)} className="mt-2 underline">Restore this version</button></article>)}{versions.length === 0 && <p className="text-xs" style={{ color: '#8a8672' }}>Earlier saved versions will appear here.</p>}</div></div>}
      </aside>}
    </div>
  </main>
}
