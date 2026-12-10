import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, FileText, FolderOpen, LoaderCircle, Search, Trash2 } from 'lucide-react'
import { api } from '../lib/api'

function plainText(value = '') {
  return value.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
}

export default function FileManager({ refreshKey = 0, onOpenDocument }) {
  const [workspaces, setWorkspaces] = useState([])
  const [workspaceId, setWorkspaceId] = useState('all')
  const [documents, setDocuments] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deletingId, setDeletingId] = useState('')

  async function moveToTrash(document) {
    setDeletingId(document._id); setError('')
    try {
      await api.delete(`/workspaces/documents/${document._id}`)
      setDocuments(current => current.filter(item => item._id !== document._id))
    } catch (reason) { setError(reason.message) }
    finally { setDeletingId('') }
  }

  useEffect(() => {
    let active = true
    api.get('/workspaces').then(({ workspaces: list }) => {
      if (active) setWorkspaces(list || [])
    }).catch(reason => { if (active) setError(reason.message) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true); setError('')
      try {
        const targets = workspaceId === 'all' ? workspaces : workspaces.filter(item => item._id === workspaceId)
        const results = await Promise.all(targets.map(async workspace => {
          const { documents: list } = await api.get(`/workspaces/${workspace._id}/documents`)
          return list.map(document => ({ ...document, workspaceId: workspace._id, workspaceName: workspace.name }))
        }))
        if (active) setDocuments(results.flat().sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt)))
      } catch (reason) { if (active) setError(reason.message) }
      finally { if (active) setLoading(false) }
    }
    if (workspaces.length) void load()
    else { setDocuments([]); setLoading(false) }
    return () => { active = false }
  }, [workspaces, workspaceId, refreshKey])

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return documents
    return documents.filter(document => `${document.title} ${document.workspaceName} ${plainText(document.content)}`.toLocaleLowerCase().includes(query))
  }, [documents, search])

  return <main className="min-w-0 flex-1 h-screen overflow-y-auto px-5 py-6 md:px-8" style={{ background: 'var(--color-paper)' }}>
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-6" style={{ borderColor: 'var(--color-paper-line)' }}>
        <div><p className="font-mono text-[11px] uppercase tracking-[0.2em]" style={{ color: 'var(--color-teal)' }}>Your library</p><h1 className="mt-1 font-display text-4xl">File Manager</h1><p className="mt-2 text-sm" style={{ color: '#8a8672' }}>Saved notes in your workspaces, ready to open and continue editing.</p></div>
        <div className="flex items-center gap-2 rounded-xl px-4 py-3" style={{ background: 'var(--color-paper-dim)' }}><FolderOpen size={17} style={{ color: 'var(--color-amber-deep)' }} /><span className="text-sm font-medium">{documents.length} {documents.length === 1 ? 'document' : 'documents'}</span></div>
      </header>

      <section className="mt-6 flex flex-col gap-3 rounded-2xl border bg-white p-3 sm:flex-row" style={{ borderColor: 'var(--color-paper-line)' }}>
        <label className="relative min-w-0 flex-1"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: '#8a8672' }} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search saved documents" className="w-full rounded-xl border bg-white py-3 pl-10 pr-3 text-sm outline-none focus:ring-2 focus:ring-amber-300" style={{ borderColor: 'var(--color-paper-line)' }} /></label>
        <select aria-label="Filter by workspace" value={workspaceId} onChange={event => setWorkspaceId(event.target.value)} className="rounded-xl border bg-white px-4 py-3 text-sm" style={{ borderColor: 'var(--color-paper-line)' }}><option value="all">All workspaces</option>{workspaces.map(workspace => <option key={workspace._id} value={workspace._id}>{workspace.name}</option>)}</select>
      </section>

      {error && <div role="alert" className="mt-5 rounded-xl px-4 py-3 text-sm" style={{ color: '#a43b32', background: 'rgba(220,90,74,0.1)' }}>{error}</div>}
      {loading ? <div className="flex items-center justify-center gap-2 py-24 text-sm" style={{ color: '#8a8672' }}><LoaderCircle size={17} className="animate-spin" />Loading your files…</div> : filtered.length ? <section aria-label="Saved documents" className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {filtered.map(document => <article key={document._id} className="group flex min-h-52 flex-col rounded-2xl border bg-white p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg" style={{ borderColor: 'var(--color-paper-line)' }}>
          <div className="flex items-start justify-between gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: 'var(--color-paper-dim)', color: 'var(--color-amber-deep)' }}><FileText size={20} /></div><span className="max-w-36 truncate rounded-full px-3 py-1 font-mono text-[10px]" style={{ background: 'var(--color-paper-dim)', color: '#77725f' }}>{document.workspaceName}</span></div>
          <h2 className="mt-4 truncate text-lg font-semibold" title={document.title}>{document.title || 'Untitled'}</h2>
          <p className="mt-1 line-clamp-2 min-h-10 text-sm leading-5" style={{ color: '#8a8672' }}>{plainText(document.content) || 'No text in this document yet.'}</p>
          <div className="mt-auto flex items-center justify-between gap-2 pt-4"><span className="text-xs" style={{ color: '#9b957f' }}>Edited {document.updatedAt ? new Date(document.updatedAt).toLocaleDateString() : 'recently'}</span><div className="flex items-center gap-1.5"><button onClick={() => moveToTrash(document)} disabled={deletingId === document._id} aria-label={`Move ${document.title || 'document'} to trash`} title="Move to trash" className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium text-red-700 transition hover:bg-red-50 hover:border-red-200 disabled:opacity-50" style={{ borderColor: 'var(--color-paper-line)' }}>{deletingId === document._id ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />}<span className="hidden sm:inline">Delete</span></button><button onClick={() => onOpenDocument?.(document.workspaceId, document._id)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition hover:brightness-105" style={{ background: 'var(--color-amber)', color: 'var(--color-ink)' }}>Open in Notes <ArrowUpRight size={14} /></button></div></div>
        </article>)}
      </section> : <section className="mt-8 rounded-2xl border bg-white px-6 py-20 text-center" style={{ borderColor: 'var(--color-paper-line)' }}><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: 'var(--color-paper-dim)', color: 'var(--color-amber-deep)' }}><FolderOpen size={25} /></div><h2 className="mt-4 font-display text-2xl">{search ? 'No matching documents' : 'No saved documents yet'}</h2><p className="mx-auto mt-2 max-w-md text-sm" style={{ color: '#8a8672' }}>{search ? 'Try another title, workspace, or phrase.' : 'Save a note from Notes and it will appear here. Open it any time to keep working.'}</p></section>}
    </div>
  </main>
}
