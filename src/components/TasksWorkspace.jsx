import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api'
import { AlertCircle, CalendarDays, Check, ChevronDown, Circle, Clock3, LayoutGrid, List, LoaderCircle, Plus, Search, SlidersHorizontal, Trash2, UserRound, X } from 'lucide-react'

const columns = [
  { id: 'todo', label: 'To do', color: '#8a8672' },
  { id: 'in_progress', label: 'In progress', color: '#7a68da' },
  { id: 'done', label: 'Done', color: '#168875' },
]
const priorities = { low: { label: 'Low', color: '#168875' }, medium: { label: 'Medium', color: '#b57900' }, high: { label: 'High', color: '#c34d44' } }
const initialForm = { title: '', description: '', priority: 'medium', status: 'todo', dueDate: '', assigneeId: '' }

function dateInputValue(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export default function TasksWorkspace({ user }) {
  const [workspaces, setWorkspaces] = useState([])
  const [workspaceId, setWorkspaceId] = useState('')
  const [members, setMembers] = useState([])
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [assigneeFilter, setAssigneeFilter] = useState('all')
  const [view, setView] = useState('board')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingTask, setEditingTask] = useState(null)
  const [form, setForm] = useState(initialForm)

  useEffect(() => {
    let active = true
    api.get('/workspaces').then(({ workspaces: items }) => {
      if (!active) return
      setWorkspaces(items)
      setWorkspaceId(current => current || items[0]?._id || '')
    }).catch(err => { if (active) setError(err.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!workspaceId) { setTasks([]); setMembers([]); return undefined }
    let active = true
    setLoading(true); setError('')
    Promise.all([api.get(`/workspaces/${workspaceId}/tasks`), api.get(`/workspaces/${workspaceId}/members`)]).then(([taskResult, memberResult]) => {
      if (!active) return
      setTasks(taskResult.tasks); setMembers(memberResult.members)
    }).catch(err => { if (active) setError(err.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [workspaceId])

  const visibleTasks = useMemo(() => tasks.filter(task => {
    const matchesQuery = `${task.title} ${task.description || ''}`.toLowerCase().includes(query.trim().toLowerCase())
    const matchesStatus = statusFilter === 'all' || task.status === statusFilter
    const matchesAssignee = assigneeFilter === 'all' || (assigneeFilter === 'unassigned' ? !task.assigneeId : String(task.assigneeId?._id || task.assigneeId) === assigneeFilter)
    return matchesQuery && matchesStatus && matchesAssignee
  }), [tasks, query, statusFilter, assigneeFilter])

  function openCreate(status = 'todo') { setEditingTask(null); setForm({ ...initialForm, status }); setError(''); setModalOpen(true) }
  function openEdit(task) {
    setEditingTask(task)
    setForm({ title: task.title, description: task.description || '', priority: task.priority, status: task.status, dueDate: dateInputValue(task.dueDate), assigneeId: task.assigneeId?._id || '' })
    setError(''); setModalOpen(true)
  }
  async function saveTask(event) {
    event.preventDefault()
    if (!workspaceId) return
    setSaving(true); setError('')
    const payload = { ...form, title: form.title.trim(), description: form.description.trim(), dueDate: form.dueDate ? new Date(`${form.dueDate}T12:00:00`).toISOString() : null, assigneeId: form.assigneeId || null }
    try {
      const result = editingTask
        ? await api.patch(`/workspaces/tasks/${editingTask._id}`, payload)
        : await api.post(`/workspaces/${workspaceId}/tasks`, payload)
      setTasks(list => editingTask ? list.map(task => task._id === result.task._id ? result.task : task) : [result.task, ...list])
      setModalOpen(false)
    } catch (err) { setError(err.message) } finally { setSaving(false) }
  }
  async function updateTask(task, changes) {
    setError('')
    try {
      const { task: updated } = await api.patch(`/workspaces/tasks/${task._id}`, changes)
      setTasks(list => list.map(item => item._id === updated._id ? updated : item))
    } catch (err) { setError(err.message) }
  }
  async function deleteTask(task) {
    if (!window.confirm(`Delete “${task.title}”?`)) return
    try { await api.delete(`/workspaces/tasks/${task._id}`); setTasks(list => list.filter(item => item._id !== task._id)) }
    catch (err) { setError(err.message) }
  }

  const counts = Object.fromEntries(columns.map(column => [column.id, tasks.filter(task => task.status === column.id).length]))
  const dueLabel = dueDate => {
    if (!dueDate) return null
    const date = new Date(dueDate)
    const overdue = date < new Date(new Date().setHours(0, 0, 0, 0))
    return { text: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), overdue }
  }
  const selectedWorkspace = workspaces.find(item => item._id === workspaceId)

  function TaskCard({ task }) {
    const due = dueLabel(task.dueDate)
    const assignee = task.assigneeId?.name || ''
    return <article className="group rounded-xl border bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md" style={{ borderColor: 'var(--color-paper-line)' }}>
      <div className="flex items-start gap-2"><button onClick={() => updateTask(task, { status: task.status === 'done' ? 'todo' : 'done' })} aria-label={task.status === 'done' ? 'Reopen task' : 'Mark task complete'} className="mt-0.5 shrink-0 rounded-full" style={{ color: task.status === 'done' ? '#168875' : '#aaa48e' }}>{task.status === 'done' ? <Check size={18} /> : <Circle size={18} />}</button><button onClick={() => openEdit(task)} className="min-w-0 flex-1 text-left"><h3 className={`text-sm font-semibold ${task.status === 'done' ? 'line-through opacity-60' : ''}`}>{task.title}</h3>{task.description && <p className="mt-1 line-clamp-2 text-xs leading-5" style={{ color: '#75725f' }}>{task.description}</p>}</button><button onClick={() => deleteTask(task)} aria-label={`Delete ${task.title}`} title="Delete task" className="rounded p-1 opacity-0 transition group-hover:opacity-100 hover:bg-red-50" style={{ color: '#a43b32' }}><Trash2 size={14} /></button></div>
      <div className="mt-3 flex flex-wrap items-center gap-2"><span className="rounded-full px-2 py-1 text-[10px] font-semibold" style={{ color: priorities[task.priority]?.color, background: `${priorities[task.priority]?.color}16` }}>{priorities[task.priority]?.label || 'Medium'}</span>{due && <span className="flex items-center gap-1 text-[10px]" style={{ color: due.overdue && task.status !== 'done' ? '#c34d44' : '#8a8672' }}><CalendarDays size={12} />{due.text}{due.overdue && task.status !== 'done' ? ' · overdue' : ''}</span>}{assignee && <span className="ml-auto flex max-w-full items-center gap-1 truncate text-[10px]" style={{ color: '#75725f' }}><UserRound size={12} />{assignee}</span>}</div>
      <div className="mt-3 border-t pt-2" style={{ borderColor: 'var(--color-paper-line)' }}><label className="sr-only" htmlFor={`status-${task._id}`}>Task status</label><select id={`status-${task._id}`} value={task.status} onChange={event => updateTask(task, { status: event.target.value })} className="w-full rounded-md bg-transparent py-1 text-xs outline-none" style={{ color: '#75725f' }}>{columns.map(column => <option key={column.id} value={column.id}>{column.label}</option>)}</select></div>
    </article>
  }

  return <main className="min-w-0 flex-1 overflow-y-auto p-5 md:p-8">
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-mono text-xs uppercase tracking-[0.18em]" style={{ color: 'var(--color-teal)' }}>Plan together</p><h1 className="mt-1 font-display text-3xl">Tasks</h1><p className="mt-1 text-sm" style={{ color: '#75725f' }}>Turn team plans into clear next steps.</p></div><div className="flex flex-wrap items-center gap-2">{workspaces.length > 0 && <label className="sr-only" htmlFor="task-workspace">Workspace</label>}{workspaces.length > 0 && <select id="task-workspace" value={workspaceId} onChange={event => setWorkspaceId(event.target.value)} className="rounded-lg border bg-white px-3 py-2 text-sm" style={{ borderColor: 'var(--color-paper-line)' }}>{workspaces.map(item => <option key={item._id} value={item._id}>{item.name}</option>)}</select>}<button onClick={openCreate} disabled={!workspaceId} className="flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-40" style={{ background: 'var(--color-amber)' }}><Plus size={16} />Add task</button></div></header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl px-4 py-3 text-sm" style={{ color: '#a43b32', background: 'rgba(220,90,74,.1)' }}><AlertCircle size={16} className="mt-0.5 shrink-0" /><span className="flex-1">{error}</span><button onClick={() => setError('')} aria-label="Dismiss error"><X size={15} /></button></div>}
      {!loading && !workspaces.length && <section className="rounded-2xl border bg-white p-8 text-center" style={{ borderColor: 'var(--color-paper-line)' }}><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl" style={{ background: 'var(--color-paper-dim)', color: 'var(--color-amber-deep)' }}><UserRound size={22} /></div><h2 className="mt-4 font-display text-xl">Create or join a workspace first</h2><p className="mx-auto mt-2 max-w-md text-sm" style={{ color: '#75725f' }}>Tasks live in a shared workspace so teammates can assign and track work together.</p></section>}
      {workspaceId && <>
        <section className="grid gap-3 sm:grid-cols-3">{columns.map(column => <article key={column.id} className="rounded-xl border bg-white p-4" style={{ borderColor: 'var(--color-paper-line)' }}><p className="text-xs" style={{ color: '#8a8672' }}>{column.label}</p><p className="mt-1 font-display text-2xl">{counts[column.id]}</p></article>)}</section>
        <section className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3" style={{ borderColor: 'var(--color-paper-line)' }}><label className="relative min-w-48 flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: '#8a8672' }} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search tasks" className="w-full rounded-lg border py-2 pl-9 pr-3 text-sm outline-none" style={{ borderColor: 'var(--color-paper-line)' }} /></label><label className="flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs" style={{ borderColor: 'var(--color-paper-line)', color: '#75725f' }}><SlidersHorizontal size={14} /><select aria-label="Filter by status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="bg-transparent outline-none"><option value="all">All statuses</option>{columns.map(column => <option key={column.id} value={column.id}>{column.label}</option>)}</select></label><label className="flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs" style={{ borderColor: 'var(--color-paper-line)', color: '#75725f' }}><UserRound size={13} /><select aria-label="Filter by assignee" value={assigneeFilter} onChange={event => setAssigneeFilter(event.target.value)} className="max-w-40 bg-transparent outline-none"><option value="all">Everyone</option><option value="unassigned">Unassigned</option>{members.map(member => <option key={member.userId._id} value={member.userId._id}>{member.userId.name}</option>)}</select></label><div className="flex rounded-lg border p-0.5" style={{ borderColor: 'var(--color-paper-line)' }}><button onClick={() => setView('board')} aria-label="Board view" className="rounded-md p-2" style={{ background: view === 'board' ? 'var(--color-paper-dim)' : 'transparent' }}><LayoutGrid size={15} /></button><button onClick={() => setView('list')} aria-label="List view" className="rounded-md p-2" style={{ background: view === 'list' ? 'var(--color-paper-dim)' : 'transparent' }}><List size={15} /></button></div></section>
        {loading ? <div className="flex justify-center py-16" style={{ color: '#8a8672' }}><LoaderCircle className="animate-spin" /></div> : view === 'board' ? <section className="grid items-start gap-4 lg:grid-cols-3">{columns.map(column => {
          const columnTasks = visibleTasks.filter(task => task.status === column.id)
          return <div key={column.id} className="rounded-xl border p-3" style={{ borderColor: 'var(--color-paper-line)', background: 'rgba(239,234,219,.48)' }}><header className="mb-3 flex items-center justify-between px-1"><div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: column.color }} /><h2 className="text-sm font-semibold">{column.label}</h2><span className="rounded-full px-2 py-0.5 text-[10px]" style={{ background: 'white', color: '#75725f' }}>{columnTasks.length}</span></div><button onClick={() => openCreate(column.id)} aria-label={`Add task to ${column.label}`} title={`Add task to ${column.label}`} className="rounded-md p-1.5 hover:bg-white"><Plus size={15} /></button></header><div className="task-column-scroll h-[640px] space-y-2 overflow-y-auto overscroll-contain pr-1">{columnTasks.map(task => <TaskCard key={task._id} task={task} />)}{columnTasks.length === 0 && <p className="rounded-lg border border-dashed bg-white/60 p-4 text-center text-xs" style={{ borderColor: 'var(--color-paper-line)', color: '#8a8672' }}>{visibleTasks.length ? 'No tasks in this column.' : 'No matching tasks.'}</p>}</div></div>
        })}</section> : <section className="overflow-hidden rounded-xl border bg-white" style={{ borderColor: 'var(--color-paper-line)' }}>{visibleTasks.length ? <div className="divide-y" style={{ borderColor: 'var(--color-paper-line)' }}>{visibleTasks.map(task => <div key={task._id} className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_130px_100px_130px_auto] md:items-center"><button onClick={() => updateTask(task, { status: task.status === 'done' ? 'todo' : 'done' })} aria-label="Toggle task completion" className="flex min-w-0 items-center gap-3 text-left"><span style={{ color: task.status === 'done' ? '#168875' : '#aaa48e' }}>{task.status === 'done' ? <Check size={17} /> : <Circle size={17} />}</span><span className="min-w-0"><span className="block truncate text-sm font-semibold">{task.title}</span><span className="block truncate text-xs" style={{ color: '#8a8672' }}>{task.description || 'No description'}</span></span></button><span className="text-xs capitalize" style={{ color: priorities[task.priority]?.color }}>{priorities[task.priority]?.label} priority</span><span className="text-xs" style={{ color: '#75725f' }}>{columns.find(column => column.id === task.status)?.label}</span><span className="text-xs" style={{ color: '#75725f' }}>{task.assigneeId?.name || 'Unassigned'}</span><span className="flex gap-1"><button onClick={() => openEdit(task)} className="rounded-md border px-2 py-1 text-xs" style={{ borderColor: 'var(--color-paper-line)' }}>Edit</button><button onClick={() => deleteTask(task)} aria-label="Delete task" className="rounded-md p-1.5 hover:bg-red-50" style={{ color: '#a43b32' }}><Trash2 size={14} /></button></span></div>)}</div> : <p className="p-8 text-center text-sm" style={{ color: '#8a8672' }}>No tasks match your filters.</p>}</section>}
        {tasks.length === 0 && !loading && <div className="text-center text-xs" style={{ color: '#8a8672' }}>Add your first task to start planning with {selectedWorkspace?.name}.</div>}
      </>}
    </div>

    {modalOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={event => { if (event.target === event.currentTarget) setModalOpen(false) }}><section role="dialog" aria-modal="true" aria-labelledby="task-modal-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><header className="mb-5 flex items-start justify-between"><div><p className="font-mono text-[10px] uppercase tracking-widest" style={{ color: 'var(--color-teal)' }}>{editingTask ? 'Update task' : 'Workspace task'}</p><h2 id="task-modal-title" className="mt-1 font-display text-2xl">{editingTask ? 'Edit task' : 'Create a task'}</h2></div><button onClick={() => setModalOpen(false)} aria-label="Close"><X size={18} /></button></header><form onSubmit={saveTask} className="space-y-4"><label className="block text-xs font-semibold">Task name<input autoFocus required maxLength={180} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} placeholder="What needs to get done?" className="mt-1.5 w-full rounded-lg border px-3 py-2.5 text-sm font-normal" style={{ borderColor: 'var(--color-paper-line)' }} /></label><label className="block text-xs font-semibold">Description <span className="font-normal" style={{ color: '#8a8672' }}>optional</span><textarea maxLength={5000} rows={3} value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} placeholder="Add details or a clear next step" className="mt-1.5 w-full resize-y rounded-lg border px-3 py-2.5 text-sm font-normal" style={{ borderColor: 'var(--color-paper-line)' }} /></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Status<select value={form.status} onChange={event => setForm({ ...form, status: event.target.value })} className="mt-1.5 w-full rounded-lg border bg-white px-3 py-2.5 text-sm font-normal" style={{ borderColor: 'var(--color-paper-line)' }}>{columns.map(column => <option key={column.id} value={column.id}>{column.label}</option>)}</select></label><label className="text-xs font-semibold">Priority<select value={form.priority} onChange={event => setForm({ ...form, priority: event.target.value })} className="mt-1.5 w-full rounded-lg border bg-white px-3 py-2.5 text-sm font-normal" style={{ borderColor: 'var(--color-paper-line)' }}>{Object.entries(priorities).map(([id, priority]) => <option key={id} value={id}>{priority.label}</option>)}</select></label><label className="text-xs font-semibold">Due date<input type="date" value={form.dueDate} onChange={event => setForm({ ...form, dueDate: event.target.value })} className="mt-1.5 w-full rounded-lg border bg-white px-3 py-2.5 text-sm font-normal" style={{ borderColor: 'var(--color-paper-line)' }} /></label><label className="text-xs font-semibold">Assign to<select value={form.assigneeId} onChange={event => setForm({ ...form, assigneeId: event.target.value })} className="mt-1.5 w-full rounded-lg border bg-white px-3 py-2.5 text-sm font-normal" style={{ borderColor: 'var(--color-paper-line)' }}><option value="">Unassigned</option>{members.map(member => <option key={member.userId._id} value={member.userId._id}>{member.userId.name}{member.userId._id === user?._id ? ' (you)' : ''}</option>)}</select></label></div><footer className="flex justify-end gap-2 border-t pt-4" style={{ borderColor: 'var(--color-paper-line)' }}><button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border px-4 py-2 text-sm" style={{ borderColor: 'var(--color-paper-line)' }}>Cancel</button><button disabled={saving} className="rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50" style={{ background: 'var(--color-amber)' }}>{saving ? 'Saving…' : editingTask ? 'Save changes' : 'Create task'}</button></footer></form></section></div>}
  </main>
}
