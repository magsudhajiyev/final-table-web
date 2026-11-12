import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  getWaitlistUsers,
  getAppUsers, updateAppUser, deleteAppUser,
  getUserStats, getUserOpponents, getOpponentStats, getUserSessions, getUserSessionResults, getUserHands, getSessionHands,
  getSharedHands, deleteSharedHand,
  getActiveUserCounts, getDailyStats,
  getEmailTemplates, saveEmailTemplate, updateEmailTemplate, deleteEmailTemplate,
  saveEmailLog, getEmailLogs,
  saveInboxReply, getInboxReplies,
  setInboxEmailStatus, getAllInboxStatuses, markInboxEmailRead,
  signInAdmin, signOutAdmin, onAuthChange, ADMIN_EMAILS
} from './lib/firebase'
import { posts as blogPosts } from './lib/blog'
import { getAdminIdToken } from './lib/firebase'
import './AdminPage.css'

const SITE_URL = 'https://www.finaltable.io'

/* ══════════════════════════════════════════════
   UTILITIES
   ══════════════════════════════════════════════ */

const formatDate = (ts) => {
  if (!ts) return '—'
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}

function exportCSV(rows, filename, columns) {
  const header = columns.map(c => c.label).join(',')
  const body = rows.map(r =>
    columns.map(c => {
      let val = c.get ? c.get(r) : (r[c.key] || '')
      val = String(val).replace(/"/g, '""')
      return `"${val}"`
    }).join(',')
  ).join('\n')
  const blob = new Blob([header + '\n' + body], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

async function authInit() {
  return { headers: { Authorization: `Bearer ${await getAdminIdToken()}` } }
}

async function sendResendEmail(to, { subject, html, templateId, variables, headers } = {}) {
  const payload = { to }
  if (templateId) {
    payload.templateId = templateId
    if (variables) payload.variables = variables
    if (subject) payload.subject = subject
  } else {
    payload.subject = subject
    payload.html = html
  }
  if (headers) payload.headers = headers
  const res = await fetch('/api/send-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getAdminIdToken()}` },
    body: JSON.stringify(payload)
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Send failed' }))
    throw new Error(err.error || 'Send failed')
  }
  return res.json()
}

/* ══════════════════════════════════════════════
   SHARED COMPONENTS
   ══════════════════════════════════════════════ */

function LoginScreen({ onLogin }) {
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const handleSignIn = async () => {
    setLoading(true)
    setError('')
    try {
      await signInAdmin()
      onLogin()
    } catch (err) {
      setError(err.message || 'Sign-in failed')
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="adm-login-wrap">
      <div className="adm-login-card">
        <h1 className="adm-login-title">Admin</h1>
        <p style={{ color: '#888', fontSize: 13, marginBottom: 16, textAlign: 'center' }}>Sign in with the authorized Google account</p>
        {error && <p className="adm-login-error">{error}</p>}
        <button className="adm-login-btn" onClick={handleSignIn} disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in with Google'}
        </button>
      </div>
    </div>
  )
}

function SortableDate({ label, sortOrder, onToggle }) {
  return <th className="adm-th-sortable" onClick={onToggle}>{label} {sortOrder === 'desc' ? '↓' : '↑'}</th>
}

function SearchBar({ search, onSearch, dateFrom, dateTo, onDateFrom, onDateTo, statusFilter, statusOptions, onStatusFilter }) {
  return (
    <div className="adm-search-bar">
      <input className="adm-search-input" type="text" placeholder="Search..." value={search} onChange={e => onSearch(e.target.value)} />
      <input className="adm-date-input" type="date" value={dateFrom} onChange={e => onDateFrom(e.target.value)} />
      <span className="adm-date-sep">to</span>
      <input className="adm-date-input" type="date" value={dateTo} onChange={e => onDateTo(e.target.value)} />
      {statusOptions && (
        <select className="adm-status-filter" value={statusFilter} onChange={e => onStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      )}
    </div>
  )
}

function BulkBar({ count, onDeleteAll, extraActions }) {
  return (
    <div className="adm-bulk-bar">
      <span className="adm-bulk-count">{count} selected</span>
      {extraActions}
      <button className="adm-bulk-delete" onClick={onDeleteAll}>Delete selected</button>
    </div>
  )
}

function RowMenu({ onEdit, onDelete, extraItems }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ top: 0, left: 0, flipUp: false })
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  const handleOpen = () => {
    if (!open && ref.current) {
      const rect = ref.current.getBoundingClientRect()
      const flipUp = rect.bottom + 150 > window.innerHeight
      setPos({
        left: rect.right,
        top: flipUp ? rect.top : rect.bottom,
        flipUp,
      })
    }
    setOpen(o => !o)
  }
  return (
    <div className="adm-menu-wrap" ref={ref}>
      <button className="adm-menu-trigger" onClick={handleOpen}>⋮</button>
      {open && (
        <div className="adm-menu-dropdown" style={{
          position: 'fixed',
          top: pos.flipUp ? 'auto' : pos.top,
          bottom: pos.flipUp ? (window.innerHeight - pos.top) : 'auto',
          left: pos.left,
          transform: 'translateX(-100%)',
        }}>
          {extraItems?.map((item, i) => (
            <button key={i} className={item.danger ? 'adm-menu-danger' : ''} onClick={() => { setOpen(false); item.onClick() }}>{item.label}</button>
          ))}
          {onEdit && <button onClick={() => { setOpen(false); onEdit() }}>Edit</button>}
          {onDelete && <button className="adm-menu-danger" onClick={() => { setOpen(false); onDelete() }}>Delete</button>}
        </div>
      )}
    </div>
  )
}

function EditModal({ title, fields, initial, onSave, onClose }) {
  const [values, setValues] = useState(initial)
  const [saving, setSaving] = useState(false)
  const handleSave = async () => {
    setSaving(true)
    try { await onSave(values); onClose() } catch (err) { console.error(err); setSaving(false) }
  }
  return (
    <div className="adm-modal-overlay" onClick={onClose}>
      <div className="adm-modal" onClick={e => e.stopPropagation()}>
        <h2 className="adm-modal-title">{title}</h2>
        <div className="adm-modal-fields">
          {fields.map(f => (
            <label key={f.key} className="adm-modal-label">
              <span>{f.label}</span>
              {f.type === 'select' ? (
                <select className="adm-modal-input" value={values[f.key] || ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}>
                  {f.options.map(o => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : f.type === 'textarea' ? (
                <textarea className="adm-modal-input adm-modal-textarea" value={values[f.key] || ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} rows={4} />
              ) : (
                <input className="adm-modal-input" type="text" value={values[f.key] || ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} />
              )}
            </label>
          ))}
        </div>
        <div className="adm-modal-actions">
          <button className="adm-modal-cancel" onClick={onClose}>Cancel</button>
          <button className="adm-modal-save" onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </div>
      </div>
    </div>
  )
}

function DeleteConfirm({ label, onConfirm, onClose }) {
  const [deleting, setDeleting] = useState(false)
  const handleDelete = async () => {
    setDeleting(true)
    try { await onConfirm(); onClose() } catch (err) { console.error(err); setDeleting(false) }
  }
  return (
    <div className="adm-modal-overlay" onClick={onClose}>
      <div className="adm-modal adm-modal-sm" onClick={e => e.stopPropagation()}>
        <h2 className="adm-modal-title">Delete entry</h2>
        <p className="adm-modal-body">Are you sure you want to delete <strong>{label}</strong>? This cannot be undone.</p>
        <div className="adm-modal-actions">
          <button className="adm-modal-cancel" onClick={onClose}>Cancel</button>
          <button className="adm-modal-delete" onClick={handleDelete} disabled={deleting}>{deleting ? 'Deleting...' : 'Delete'}</button>
        </div>
      </div>
    </div>
  )
}

function ViewModal({ title, content, onClose }) {
  return (
    <div className="adm-modal-overlay" onClick={onClose}>
      <div className="adm-modal" onClick={e => e.stopPropagation()}>
        <h2 className="adm-modal-title">{title}</h2>
        <div className="adm-view-content">{content}</div>
        <div className="adm-modal-actions">
          <button className="adm-modal-cancel" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

function EmailModal({ to, onClose, onToast }) {
  const [subject, setSubject] = useState('Welcome to Final Table!')
  const [body, setBody] = useState(`<p>Hi there,</p><p>Your username has been approved! You're all set to join Final Table when we launch.</p><p>Stay tuned — we'll notify you as soon as early access opens.</p><p>— The Final Table Team</p>`)
  const [sending, setSending] = useState(false)
  const handleSend = async () => {
    setSending(true)
    try {
      await sendResendEmail(to, { subject, html: body })
      onToast('Email sent successfully', 'success')
      onClose()
    } catch (err) {
      onToast('Failed to send email: ' + err.message, 'error')
      setSending(false)
    }
  }
  return (
    <div className="adm-modal-overlay" onClick={onClose}>
      <div className="adm-modal adm-modal-lg" onClick={e => e.stopPropagation()}>
        <h2 className="adm-modal-title">Send Email</h2>
        <div className="adm-modal-fields">
          <label className="adm-modal-label"><span>To</span><input className="adm-modal-input" value={to} disabled /></label>
          <label className="adm-modal-label"><span>Subject</span><input className="adm-modal-input" value={subject} onChange={e => setSubject(e.target.value)} /></label>
          <label className="adm-modal-label"><span>Body (HTML)</span><textarea className="adm-modal-input adm-modal-textarea" value={body} onChange={e => setBody(e.target.value)} rows={6} /></label>
        </div>
        <div className="adm-modal-actions">
          <button className="adm-modal-cancel" onClick={onClose}>Cancel</button>
          <button className="adm-modal-save" onClick={handleSend} disabled={sending}>{sending ? 'Sending...' : 'Send'}</button>
        </div>
      </div>
    </div>
  )
}

function Toast({ message, type, onDone }) {
  useEffect(() => { const t = setTimeout(onDone, 3000); return () => clearTimeout(t) }, [onDone])
  return <div className={`adm-toast adm-toast-${type}`}>{message}</div>
}

/* ══════════════════════════════════════════════
   FILTER + SORT HOOK
   ══════════════════════════════════════════════ */

function useFilterSort(data, textKeys, statusKey, dateKey = 'timestamp') {
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sortOrder, setSortOrder] = useState('desc')
  const [selected, setSelected] = useState(new Set())

  const filtered = useMemo(() => {
    let items = [...data]
    if (search) {
      const q = search.toLowerCase()
      items = items.filter(r => textKeys.some(k => String(r[k] || '').toLowerCase().includes(q)))
    }
    if (dateFrom) {
      const from = new Date(dateFrom); from.setHours(0, 0, 0, 0)
      items = items.filter(r => r[dateKey] && r[dateKey] >= from)
    }
    if (dateTo) {
      const to = new Date(dateTo); to.setHours(23, 59, 59, 999)
      items = items.filter(r => r[dateKey] && r[dateKey] <= to)
    }
    if (statusFilter && statusKey) {
      items = items.filter(r => (r[statusKey] || '') === statusFilter)
    }
    items.sort((a, b) => {
      const ta = a[dateKey] ? a[dateKey].getTime() : 0
      const tb = b[dateKey] ? b[dateKey].getTime() : 0
      return sortOrder === 'desc' ? tb - ta : ta - tb
    })
    return items
  }, [data, search, dateFrom, dateTo, statusFilter, sortOrder, textKeys, statusKey, dateKey])

  useEffect(() => { setSelected(new Set()) }, [data])

  const toggleSelect = (id) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const toggleAll = () => setSelected(s => s.size === filtered.length ? new Set() : new Set(filtered.map(r => r.id)))

  return {
    search, setSearch, dateFrom, setDateFrom, dateTo, setDateTo,
    statusFilter, setStatusFilter, sortOrder, setSortOrder,
    filtered, selected, toggleSelect, toggleAll, setSelected
  }
}

/* ══════════════════════════════════════════════
   OVERVIEW TAB
   ══════════════════════════════════════════════ */

function OverviewTab() {
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    (async () => {
      try {
        const [h, au, active, daily] = await Promise.all([
          getSharedHands(),
          getAppUsers(),
          // Zeros until the mobile app ships the lastActiveAt heartbeat.
          getActiveUserCounts().catch(() => null),
          // Super-admin-only collection; empty until the daily cron has run.
          getDailyStats(30).catch(() => []),
        ])
        const now = new Date()
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
        const weekStart = new Date(todayStart); weekStart.setDate(weekStart.getDate() - 7)

        const usersToday = au.filter(r => r.createdAt && r.createdAt >= todayStart).length
        const usersWeek = au.filter(r => r.createdAt && r.createdAt >= weekStart).length

        const days = []
        for (let i = 29; i >= 0; i--) {
          const d = new Date(todayStart); d.setDate(d.getDate() - i)
          const next = new Date(d); next.setDate(next.getDate() + 1)
          const count = au.filter(r => r.createdAt && r.createdAt >= d && r.createdAt < next).length
          days.push({ label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), count })
        }
        const maxCount = Math.max(...days.map(d => d.count), 1)

        const dauDays = daily.map(d => ({
          label: new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
          count: d.dau || 0,
        }))
        const dauMax = Math.max(...dauDays.map(d => d.count), 1)

        setStats({ users: au.length, hands: h.length, usersToday, usersWeek, days, maxCount, active, dauDays, dauMax })
      } catch (err) { console.error(err) }
      finally { setLoading(false) }
    })()
  }, [])

  if (loading) return <div className="adm-loading">Loading overview...</div>
  if (!stats) return <div className="adm-loading">Failed to load</div>

  return (
    <>
      <div className="adm-header"><h1 className="adm-page-title">Overview</h1></div>
      <div className="adm-stats-grid">
        <div className="adm-stat-card"><div className="adm-stat-value">{stats.users}</div><div className="adm-stat-label">App Users</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{stats.hands}</div><div className="adm-stat-label">Shared Hands</div></div>
        <div className="adm-stat-card adm-stat-highlight"><div className="adm-stat-value">{stats.usersToday}</div><div className="adm-stat-label">New users today</div></div>
        <div className="adm-stat-card adm-stat-highlight"><div className="adm-stat-value">{stats.usersWeek}</div><div className="adm-stat-label">New users this week</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{stats.active ? stats.active.dau : '—'}</div><div className="adm-stat-label">Active last 24h (DAU)</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{stats.active ? stats.active.wau : '—'}</div><div className="adm-stat-label">Active last 7d (WAU)</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{stats.active ? stats.active.mau : '—'}</div><div className="adm-stat-label">Active last 30d (MAU)</div></div>
      </div>
      <div className="adm-chart-section">
        <h2 className="adm-chart-title">App user signups — last 30 days</h2>
        <div className="adm-chart">
          {stats.days.map((d, i) => (
            <div key={i} className="adm-chart-col" title={`${d.label}: ${d.count}`}>
              <div className="adm-chart-bar" style={{ height: `${(d.count / stats.maxCount) * 100}%` }} />
              {i % 5 === 0 && <span className="adm-chart-label">{d.label}</span>}
            </div>
          ))}
        </div>
      </div>
      <div className="adm-chart-section">
        <h2 className="adm-chart-title">Daily active users — last 30 days</h2>
        {stats.dauDays.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: '#888' }}>
            No snapshots yet — the daily stats cron fills this in once the app starts reporting activity.
          </p>
        ) : (
          <div className="adm-chart">
            {stats.dauDays.map((d, i) => (
              <div key={i} className="adm-chart-col" title={`${d.label}: ${d.count}`}>
                <div className="adm-chart-bar" style={{ height: `${(d.count / stats.dauMax) * 100}%` }} />
                {i % 5 === 0 && <span className="adm-chart-label">{d.label}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

/* ══════════════════════════════════════════════
   APP USERS TAB
   ══════════════════════════════════════════════ */

const APP_USERS_FIELDS = [
  { key: 'displayName', label: 'Display Name' },
  { key: 'email', label: 'Email' },
  { key: 'username', label: 'Username' },
]
const APP_USERS_CSV_COLS = [
  { key: 'displayName', label: 'Display Name' },
  { key: 'email', label: 'Email' },
  { key: 'username', label: 'Username' },
  { label: 'Created', get: r => r.createdAt ? r.createdAt.toISOString() : '' },
  { label: 'Last Login', get: r => r.lastLogin ? r.lastLogin.toISOString() : '' },
]

/* ── Onboarding survey (users.onboardingData) ── */

// Known answer labels. Unmapped values fall back to a title-cased raw string,
// so the UI stays correct if the app adds new options.
const SURVEY_LABELS = {
  pokerJourney: { fun: 'For fun', beginner: 'Beginner', regular: 'Regular', pro: 'Pro' },
  gameType: { cash: 'Cash', tournament: 'Tournament', both: 'Both' },
  purposes: {
    logging: 'Session logging', opponents: 'Opponent tracking', studying: 'Studying hands',
    ai: 'AI analysis', actions: 'Action tracking', bankroll: 'Bankroll', export: 'Data export',
    sharing: 'Sharing hands', stacks: 'Stack tracking',
  },
}
const titleCase = (s) => String(s).replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
const surveyLabel = (dim, value) => (value == null || value === '') ? '—' : (SURVEY_LABELS[dim]?.[value] || titleCase(value))
// monthlySessions is a raw number; group it into ordered buckets so charts
// don't show a separate slice per exact value. Each bucket has a stable order
// index so distributions can sort low→high.
const SESSION_BUCKETS = [
  { max: 1, order: 0, label: '1 or fewer / month' },
  { max: 3, order: 1, label: '2–3 / month' },
  { max: 7, order: 2, label: '4–7 / month' },
  { max: 15, order: 3, label: '8–15 / month' },
  { max: Infinity, order: 4, label: '15+ / month' },
]
const sessionBucket = (n) => {
  const num = Number(n)
  if (n == null || n === '' || Number.isNaN(num)) return null
  return SESSION_BUCKETS.find(b => num <= b.max)
}
const sessionsLabel = (n) => sessionBucket(n)?.label ?? '—'

// Count occurrences of a survey answer across users. `multi` handles array
// fields (purposes). Returns [{ value, label, count }] sorted by count desc.
function tallySurvey(users, dim, { multi = false, labelFn } = {}) {
  const counts = new Map()
  for (const u of users) {
    const od = u.onboardingData
    if (!od) continue
    const raw = od[dim]
    if (raw == null || raw === '') continue
    const values = multi ? (Array.isArray(raw) ? raw : [raw]) : [raw]
    for (const v of values) counts.set(v, (counts.get(v) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, label: labelFn ? labelFn(value) : surveyLabel(dim, value), count }))
    .sort((a, b) => b.count - a.count)
}

// monthlySessions grouped into ordered buckets (low→high), one row per bucket.
function tallySessions(users) {
  const counts = new Map() // order -> { label, count }
  for (const u of users) {
    const b = sessionBucket(u.onboardingData?.monthlySessions)
    if (!b) continue
    const cur = counts.get(b.order) || { value: b.order, label: b.label, count: 0 }
    cur.count += 1
    counts.set(b.order, cur)
  }
  return [...counts.values()].sort((a, b) => a.value - b.value)
}

const SURVEY_CSV_COLS = [
  { key: 'displayName', label: 'Display Name' },
  { key: 'email', label: 'Email' },
  { key: 'username', label: 'Username' },
  { label: 'Completed Onboarding', get: r => r.hasCompletedOnboarding ? 'yes' : 'no' },
  { label: 'Poker Journey', get: r => r.onboardingData ? surveyLabel('pokerJourney', r.onboardingData.pokerJourney) : '' },
  { label: 'Game Type', get: r => r.onboardingData ? surveyLabel('gameType', r.onboardingData.gameType) : '' },
  { label: 'Monthly Sessions', get: r => r.onboardingData ? sessionsLabel(r.onboardingData.monthlySessions) : '' },
  { label: 'Purposes', get: r => (r.onboardingData?.purposes || []).map(p => surveyLabel('purposes', p)).join('; ') },
  { label: 'Completed At', get: r => r.onboardingData?.completedAt?.toDate?.()?.toISOString?.() || '' },
]

/* ── Logged hands & AI analysis (poker_sessions/{id}/poker_hands) ── */

// Money formatting mirrors the in-app hand details / HandViewer: cash games
// use a "$" prefix, tournaments show plain chip counts with no currency sign.
const isCashGame = (gameType) => gameType === 'cash'
function fmtChips(value, gameType) {
  if (value == null || value === '' || Number(value) <= 0) return '—'
  const n = Number(value)
  return isCashGame(gameType) ? `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : n.toLocaleString()
}
// Signed result (buy-in vs cash-out etc.), same cash/tournament rule.
function fmtResult(value, gameType) {
  if (value == null) return '—'
  const n = Number(value)
  const sign = n >= 0 ? '+' : '-'
  const body = isCashGame(gameType) ? `$${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}` : Math.abs(n).toLocaleString()
  return `${sign}${body}`
}
function fmtBlinds(sb, bb, gameType) {
  if (sb == null && bb == null) return null
  return isCashGame(gameType) ? `$${sb || 0}/$${bb || 0}` : `${sb || 0}/${bb || 0}`
}

// Hole cards are stored as { card1, card2 }; board as { flop:[], turn, river }.
function holeCards(hand) {
  const c = hand.ourHoleCards
  if (!c) return []
  return [c.card1, c.card2].filter(Boolean)
}
function boardCards(hand) {
  const b = hand.boardCards
  if (!b) return []
  return [...(Array.isArray(b.flop) ? b.flop : []), b.turn, b.river].filter(Boolean)
}
// A red suit (♥/♦) card renders red; clubs/spades stay light.
const isRedCard = (card) => /[♥♦]/.test(card || '')

function Card({ card }) {
  return <span className={`adm-card${isRedCard(card) ? ' adm-card-red' : ''}`}>{card}</span>
}

// The app double-nests: hand.aiAnalysis.aiAnalysis holds the summary text, while
// grades/severity/streetBreakdown sit on the outer object.
function getAiAnalysis(hand) {
  const outer = hand.aiAnalysis
  if (!outer) return null
  return { ...outer, summary: outer.aiAnalysis || {} }
}

const GRADE_COLOR = (g) => {
  const c = String(g || '').toUpperCase()[0]
  if (c === 'A') return '#4ade80'
  if (c === 'B') return '#a3e635'
  if (c === 'C') return '#facc15'
  if (c === 'D') return '#fb923c'
  if (c === 'F') return '#f87171'
  return '#888'
}
const STREET_ORDER = ['preflop', 'flop', 'turn', 'river']

/* ── Anonymized hand-share email ──
   Opponent names must NEVER appear. Every player is referred to by position
   only; the sharing user's own seat becomes "Hero". Free-text notes/tags are
   dropped entirely because they can contain opponent names. */

// Map a player (by action or seat) to an anonymous label — "Hero" for the
// current user, otherwise their table position (never a name).
function anonPlayerLabel(action, posMap) {
  if (action.isCurrentUser) return 'Hero'
  const corrected = posMap?.get(Number(action.player))
  if (corrected) return corrected
  if (action.playerPosition) return action.playerPosition
  if (action.player != null) return `Seat ${action.player}`
  return 'Opponent'
}

// The mobile app sometimes stamps per-action playerPosition labels computed
// from a stale button seat (seen live: button on seat 1 makes seat 4 UTG, but
// the actions labeled seat 4 "BB" — everything shifted one seat). The seat
// geometry it records (buttonPosition + acting seats + hand.heroPositionName)
// is reliable, so rebuild seat → position from it. Returns null — meaning
// "keep the recorded labels" — unless the rebuilt map reproduces the
// hand-level heroPositionName exactly, so hands using a different naming
// convention are never made worse.
function correctedPositionMap(hand) {
  const actions = Array.isArray(hand.actions) ? hand.actions : []
  const btn = Number(actions.find(a => a.buttonPosition != null)?.buttonPosition ?? hand.buttonPosition)
  const heroSeat = Number(hand.heroSeatNumber)
  if (!Number.isFinite(btn) || !Number.isFinite(heroSeat)) return null
  const seats = [...new Set(actions.map(a => Number(a.player)).filter(Number.isFinite))]
  if (seats.length < 3 || !seats.includes(heroSeat)) return null

  // Clockwise distance from the button; the ring wraps at the highest seat in play.
  const ring = Math.max(...seats, btn, Number(hand.playerCount) || 0)
  const offset = (s) => (s - btn + ring) % ring
  const ordered = seats.slice().sort((a, b) => offset(a) - offset(b))

  const map = new Map()
  let rest = ordered
  if (ordered[0] === btn) { map.set(btn, 'BTN'); rest = ordered.slice(1) }
  if (rest.length < 2) return null
  map.set(rest[0], 'SB')
  map.set(rest[1], 'BB')
  const early = rest.slice(2)
  early.forEach((seat, i) => map.set(seat, i === 0 ? 'UTG' : `UTG+${i}`))
  if (early.length >= 3) {
    map.set(early[early.length - 1], 'CO')
    map.set(early[early.length - 2], 'HJ')
  }

  return map.get(heroSeat) === hand.heroPositionName ? map : null
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

// A poker card as an inline HTML chip (email-safe inline styles), matching the
// in-app white card with a red/black rank.
function cardChipHtml(card, { size = 'normal' } = {}) {
  const red = isRedCard(card)
  const w = size === 'tiny' ? 26 : 30
  const h = size === 'tiny' ? 34 : 40
  const fs = size === 'tiny' ? 12 : 14
  return `<span style="display:inline-block;width:${w}px;height:${h}px;line-height:${h}px;text-align:center;margin:0 2px;background:#fff;border:1px solid #e2e2dc;border-radius:5px;font-weight:700;font-size:${fs}px;color:${red ? '#D32F2F' : '#1a1a1a'};vertical-align:middle">${esc(card)}</span>`
}

// Build the full anonymized email HTML for one hand, laid out like the in-app
// hand details: header, POT/BLINDS/WINNER summary, hero cards, per-street
// PLAYER/STACK/ACTION/AMT tables, then AI analysis.
function buildHandEmailHtml(hand, { note } = {}) {
  const gt = hand.gameType
  const ai = getAiAnalysis(hand)
  const hole = holeCards(hand)
  const gameLabel = gt ? titleCase(gt) : ''
  const potStr = fmtChips(hand.potAmount, gt)
  const blindsStr = fmtBlinds(hand.smallBlind, hand.bigBlind, gt)
  const heroSeat = Number(hand.heroSeatNumber)

  // Board cards per street.
  const b = hand.boardCards || {}
  const flop = Array.isArray(b.flop) ? b.flop : []
  const streetBoard = { preflop: [], flop, turn: b.turn ? [b.turn] : [], river: b.river ? [b.river] : [] }

  // Group actions by street. Winner position is resolved anonymously, using
  // geometry-corrected labels when the recorded ones are unreliable.
  const posMap = correctedPositionMap(hand)
  const byStreet = { preflop: [], flop: [], turn: [], river: [] }
  let winnerPos = null
  for (const a of (Array.isArray(hand.actions) ? hand.actions : [])) {
    const street = STREET_ORDER.includes(a.street) ? a.street : 'preflop'
    byStreet[street].push(a)
    if (hand.winnerId != null && Number(a.player) === Number(hand.winnerId)) {
      winnerPos = a.isCurrentUser ? 'Hero' : (posMap?.get(Number(a.player)) || a.playerPosition || null)
    }
  }
  if (winnerPos == null && hand.winnerId != null && Number(hand.winnerId) === heroSeat) winnerPos = 'Hero'

  const actionColor = (action) => {
    const a = String(action || '').toLowerCase().replace(/[\s-]/g, '')
    if (a === 'fold') return '#c0392b'
    if (a === 'call' || a === 'check') return '#0b8f86'
    if (a === 'raise' || a === 'bet') return '#c77700'
    if (a === 'allin') return '#c0392b'
    return '#666'
  }

  const streetSections = STREET_ORDER.filter(st => byStreet[st].length).map(st => {
    const rows = byStreet[st].map(a => {
      const hero = !!a.isCurrentUser
      const who = anonPlayerLabel(a, posMap)
      const stack = a.playerStack != null ? fmtChips(a.playerStack, gt) : '—'
      const amt = a.amount != null ? fmtChips(a.amount, gt) : '—'
      const isWinner = winnerPos && (hero ? winnerPos === 'Hero' : who === winnerPos)
      return `<tr>
        <td style="padding:5px 0;font-size:13px;color:${hero ? '#0c7a72' : '#333'};font-weight:${hero ? 600 : 400}">${isWinner ? '🏆 ' : ''}${esc(who)}</td>
        <td style="padding:5px 0;font-size:12px;color:#999;font-family:'Roboto Mono',monospace">${esc(stack)}</td>
        <td style="padding:5px 0;font-size:12px;font-weight:600;color:${actionColor(a.action)};text-transform:uppercase">${esc(a.action || '')}</td>
        <td style="padding:5px 0;font-size:12px;color:#555;font-family:'Roboto Mono',monospace;text-align:right">${esc(amt)}</td>
      </tr>`
    }).join('')
    const boardChips = streetBoard[st].length ? `&nbsp;&nbsp;${streetBoard[st].map(c => cardChipHtml(c, { size: 'tiny' })).join('')}` : ''
    return `<tr><td style="padding:14px 48px 0" class="mp">
      <div style="background:#FAFBF9;border:1px solid #ECEEEC;border-radius:12px;overflow:hidden">
        <div style="padding:10px 16px;background:#F2F4F1;font-size:12px;font-weight:700;letter-spacing:0.08em;color:#5a7a56;text-transform:uppercase">${esc(st)}${boardChips}</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:8px 16px">
          <tr>
            <td style="font-size:10px;color:#aaa;letter-spacing:0.05em;padding-bottom:4px">PLAYER</td>
            <td style="font-size:10px;color:#aaa;letter-spacing:0.05em;padding-bottom:4px">STACK</td>
            <td style="font-size:10px;color:#aaa;letter-spacing:0.05em;padding-bottom:4px">ACTION</td>
            <td style="font-size:10px;color:#aaa;letter-spacing:0.05em;padding-bottom:4px;text-align:right">AMT</td>
          </tr>
          ${rows}
        </table>
      </div>
    </td></tr>`
  }).join('')

  const aiBlock = ai ? (() => {
    const s = ai.summary || {}
    const sb = ai.streetBreakdown || {}
    const grades = STREET_ORDER.filter(st => sb[st]).map(st =>
      `<tr>
        <td style="padding:8px 8px 8px 0;vertical-align:top;white-space:nowrap;width:58px">
          <span style="display:inline-block;text-transform:capitalize;font-size:13px;font-weight:600;line-height:20px;color:#0c0c0e">${esc(st)}</span>
        </td>
        <td style="padding:8px 12px 8px 0;vertical-align:top;width:28px">
          <span style="display:inline-block;min-width:16px;text-align:center;padding:2px 6px;border-radius:5px;font-weight:800;font-size:12px;line-height:16px;color:#111;background:${GRADE_COLOR(sb[st].grade)}">${esc(sb[st].grade || '—')}</span>
        </td>
        <td style="padding:8px 0;font-size:13px;line-height:1.5;color:#444">${esc(sb[st].analysis || '')}</td>
      </tr>`
    ).join('')
    const field = (label, val) => val ? `<p style="margin:0 0 8px;font-size:14px;line-height:1.55;color:#333"><strong style="color:#0c0c0e">${label}:</strong> ${esc(val)}</p>` : ''
    return `
      <tr><td style="padding:24px 48px 0" class="mp">
        <div style="border-top:1px solid #ECEEEC;padding-top:20px">
          <p style="margin:0 0 12px;font-size:13px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#7aa874">AI analysis</p>
          ${s.reasoning ? `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#222">${esc(s.reasoning)}</p>` : ''}
          ${field('Optimal action', s.optimalAction)}
          ${field('Learning point', s.learningPoint)}
          ${grades ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px">${grades}</table>` : ''}
        </div>
      </td></tr>`
  })() : ''

  const summaryCol = (value, label, color) =>
    `<td width="33%" style="text-align:center;padding:0 6px"><div style="font-size:15px;font-weight:700;color:${color || '#0c7a72'}">${esc(value)}</div><div style="font-size:10px;color:#999;letter-spacing:0.05em;margin-top:2px">${label}</div></td>`

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><style>@media only screen and (max-width:620px){.container{width:100%!important}.mp{padding-left:24px!important;padding-right:24px!important}}</style></head>
<body style="margin:0;padding:0;background-color:#F6F8F6;font-family:'Inter',Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F6F8F6"><tr><td style="padding:40px 16px">
<table role="presentation" width="680" align="center" cellpadding="0" cellspacing="0" class="container" style="max-width:680px;width:100%;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04)">
  <tr><td style="background:linear-gradient(90deg,#A2F69A,#E0FF96);height:4px;font-size:0;line-height:0">&nbsp;</td></tr>
  <tr><td style="padding:36px 48px 4px" class="mp"><img src="https://finaltable.io/logo.png" alt="Final Table" width="84" style="display:block;width:84px;height:auto"></td></tr>
  <tr><td style="padding:12px 48px 0" class="mp">
    <h1 style="margin:0;font-family:'Playfair Display',Georgia,serif;font-size:24px;font-weight:700;color:#0c0c0e">Hand #${esc(hand.handNumber ?? '?')}</h1>
    <p style="margin:4px 0 0;font-size:13px;color:#888">Position: ${esc(hand.heroPositionName || '?')}${gameLabel ? ` · ${esc(gameLabel)}` : ''}</p>
  </td></tr>
  ${note ? `<tr><td style="padding:12px 48px 0" class="mp"><p style="margin:0;font-size:15px;line-height:1.6;color:#444">${esc(note).replace(/\n/g, '<br>')}</p></td></tr>` : ''}
  <tr><td style="padding:18px 48px 0" class="mp">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#FAFBF9;border:1px solid #ECEEEC;border-radius:12px"><tr><td style="padding:16px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        ${summaryCol(potStr, 'POT')}
        ${summaryCol(blindsStr || '—', 'BLINDS')}
        ${summaryCol(winnerPos || '—', 'WINNER', '#b8860b')}
      </tr></table>
    </td></tr></table>
  </td></tr>
  <tr><td style="padding:16px 48px 0" class="mp">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#FAFBF9;border:1px solid #ECEEEC;border-radius:12px"><tr><td style="padding:14px 16px">
      <div style="font-size:11px;color:#0b8f86;font-weight:600;letter-spacing:0.05em;margin-bottom:8px">YOUR CARDS</div>
      ${hole.length ? hole.map(c => cardChipHtml(c)).join('') : '<span style="font-size:13px;color:#aaa">Not shown</span>'}
    </td></tr></table>
  </td></tr>
  ${streetSections}
  ${aiBlock}
  <tr><td style="padding:28px 48px 36px" class="mp"><div style="border-top:1px solid #ECEEEC;padding-top:16px"><p style="margin:0;font-size:13px;color:#999;line-height:1.6">Shared from Final Table. Opponent identities are hidden — players are shown by position only.<br><a href="https://finaltable.io" style="color:#7aa874;text-decoration:none">finaltable.io</a></p></div></td></tr>
</table>
</td></tr></table></body></html>`
}

function ShareHandModal({ hand, sessionName, onClose, onToast }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(new Set())
  const [search, setSearch] = useState('')
  const [note, setNote] = useState('')
  const [subject, setSubject] = useState(`A hand worth studying${sessionName ? ` — ${sessionName}` : ''}`)
  const [sending, setSending] = useState(false)
  const [showPreview, setShowPreview] = useState(false)

  useEffect(() => {
    (async () => {
      try {
        const all = await getAppUsers()
        setUsers(all.filter(u => u.email))
      } catch (err) { console.error(err) }
      finally { setLoading(false) }
    })()
  }, [])

  const html = useMemo(() => buildHandEmailHtml(hand, { note }), [hand, note])

  const filtered = useMemo(() => {
    if (!search) return users
    const q = search.toLowerCase()
    return users.filter(u => (u.displayName || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q))
  }, [users, search])

  const toggle = (email) => setSelected(s => { const n = new Set(s); n.has(email) ? n.delete(email) : n.add(email); return n })
  const allVisibleChecked = filtered.length > 0 && filtered.every(u => selected.has(u.email))
  const toggleAllVisible = () => setSelected(s => {
    const n = new Set(s)
    if (allVisibleChecked) filtered.forEach(u => n.delete(u.email))
    else filtered.forEach(u => n.add(u.email))
    return n
  })

  const handleSend = async () => {
    if (selected.size === 0) { onToast('Select at least one recipient', 'error'); return }
    setSending(true)
    const emails = [...selected]
    let failed = 0
    for (const email of emails) {
      try { await sendResendEmail(email, { subject, html }) }
      catch (err) { console.error('share send error:', err); failed++ }
      await new Promise(r => setTimeout(r, 100))
    }
    setSending(false)
    if (failed === 0) { onToast(`Hand shared with ${emails.length} user${emails.length !== 1 ? 's' : ''}`, 'success'); onClose() }
    else onToast(`Sent ${emails.length - failed}/${emails.length} — ${failed} failed`, 'error')
  }

  return (
    <div className="adm-modal-overlay" onClick={onClose}>
      <div className="adm-modal adm-modal-lg" onClick={e => e.stopPropagation()} style={{ width: 860 }}>
        <h2 className="adm-modal-title">Share hand #{hand.handNumber ?? ''}</h2>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: '#888' }}>
          Opponent names are hidden — recipients see only position names and “Hero”.
        </p>

        <div className="adm-modal-fields">
          <label className="adm-modal-label"><span>Subject</span>
            <input className="adm-modal-input" value={subject} onChange={e => setSubject(e.target.value)} />
          </label>
          <label className="adm-modal-label"><span>Note (optional)</span>
            <textarea className="adm-modal-input adm-modal-textarea" rows={4} value={note}
              onChange={e => setNote(e.target.value)} placeholder="A short intro shown at the top of the email" />
          </label>
        </div>

        <div style={{ margin: '4px 0 8px', display: 'flex', gap: 8, alignItems: 'center' }}>
          <button className="adm-refresh-btn" onClick={() => setShowPreview(p => !p)}>{showPreview ? 'Hide preview' : 'Preview email'}</button>
        </div>
        {showPreview && (
          <iframe title="preview" srcDoc={html} style={{ width: '100%', height: 340, border: '1px solid #1e1e1e', borderRadius: 8, marginBottom: 12, background: '#fff' }} />
        )}

        <div className="adm-modal-label" style={{ display: 'block' }}>
          <span>Recipients</span>
          <input className="adm-modal-input" placeholder="Search name or email…" value={search}
            onChange={e => setSearch(e.target.value)} style={{ marginTop: 6 }} />
        </div>
        <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid #1e1e1e', borderRadius: 8, marginTop: 8 }}>
          <table className="adm-table" style={{ margin: 0 }}>
            <thead>
              <tr>
                <th style={{ width: 40 }}><input type="checkbox" checked={allVisibleChecked} onChange={toggleAllVisible} aria-label="Select all visible" /></th>
                <th>Name</th><th>Email</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={3} style={{ color: '#888', padding: 16 }}>Loading users…</td></tr>}
              {!loading && filtered.map(u => (
                <tr key={u.id} onClick={() => toggle(u.email)} style={{ cursor: 'pointer' }}>
                  <td onClick={e => e.stopPropagation()}><input type="checkbox" checked={selected.has(u.email)} onChange={() => toggle(u.email)} /></td>
                  <td>{u.displayName || '—'}</td>
                  <td>{u.email}</td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && <tr><td colSpan={3} style={{ color: '#888', padding: 16 }}>No matching users.</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="adm-modal-actions" style={{ marginTop: 16 }}>
          <button className="adm-modal-cancel" onClick={onClose}>Cancel</button>
          <button className="adm-modal-save" onClick={handleSend} disabled={sending || selected.size === 0}>
            {sending ? 'Sending…' : `Share with ${selected.size} user${selected.size !== 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  )
}

function AiAnalysisReport({ ai }) {
  const s = ai.summary || {}
  const sb = ai.streetBreakdown || {}
  const analyzedAt = ai.analyzedAt?.toDate?.() || null
  return (
    <div className="adm-ai-report">
      <div className="adm-ai-report-head">
        <span className="adm-ai-badge">AI analysis</span>
        {ai.severity && <span className={`adm-ai-severity adm-ai-severity-${ai.severity}`}>{ai.severity}</span>}
        {typeof ai.correct === 'boolean' && (
          <span className="adm-ai-verdict" style={{ color: ai.correct ? '#4ade80' : '#f87171' }}>
            {ai.correct ? '✓ Played well' : '✗ Mistake flagged'}
          </span>
        )}
        {analyzedAt && <span className="adm-ai-when">{formatDate(analyzedAt)}</span>}
      </div>
      {s.reasoning && <p className="adm-ai-reasoning">{s.reasoning}</p>}
      <div className="adm-ai-fields">
        {s.optimalAction && <div className="adm-ai-field"><span className="adm-ai-field-label">Optimal action</span><span>{s.optimalAction}</span></div>}
        {s.learningPoint && <div className="adm-ai-field"><span className="adm-ai-field-label">Learning point</span><span>{s.learningPoint}</span></div>}
        {s.exploitativeAdjustment && <div className="adm-ai-field"><span className="adm-ai-field-label">Exploit adjustment</span><span>{s.exploitativeAdjustment}</span></div>}
      </div>
      {Object.keys(sb).length > 0 && (
        <div className="adm-ai-streets">
          {STREET_ORDER.filter(st => sb[st]).map(st => (
            <div key={st} className="adm-ai-street">
              <div className="adm-ai-street-head">
                <span className="adm-ai-street-name">{st}</span>
                <span className="adm-ai-grade" style={{ background: GRADE_COLOR(sb[st].grade) }}>{sb[st].grade || '—'}</span>
              </div>
              <p className="adm-ai-street-text">{sb[st].analysis}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function HandRow({ hand, sessionName, onToast }) {
  const [open, setOpen] = useState(false)
  const [sharing, setSharing] = useState(false)
  const ai = getAiAnalysis(hand)
  const hole = holeCards(hand)
  const board = boardCards(hand)
  const heroWon = hand.winnerId != null && Number(hand.winnerId) === Number(hand.heroSeatNumber)
  return (
    <div className="adm-hand">
      <button className={`adm-hand-summary${open ? ' open' : ''}`} onClick={() => setOpen(o => !o)}>
        <span className="adm-hand-caret">{open ? '▾' : '▸'}</span>
        <span className="adm-hand-num">#{hand.handNumber ?? '—'}</span>
        <span className="adm-hand-cards">{hole.length ? hole.map((c, i) => <Card key={i} card={c} />) : <span className="adm-hand-muted">no cards</span>}</span>
        <span className="adm-hand-pos">{hand.heroPositionName || '—'}</span>
        <span className="adm-hand-result" style={{ color: heroWon ? '#4ade80' : '#999' }}>{heroWon ? 'Won' : '—'}</span>
        <span className="adm-hand-pot">{fmtChips(hand.potAmount, hand.gameType)}</span>
        {ai && <span className="adm-hand-ai-flag">AI</span>}
      </button>
      {open && (
        <div className="adm-hand-detail">
          {board.length > 0 && (
            <div className="adm-hand-board">
              <span className="adm-hand-board-label">Board</span>
              {board.map((c, i) => <Card key={i} card={c} />)}
            </div>
          )}
          {ai ? <AiAnalysisReport ai={ai} /> : <p className="adm-hand-noai">No AI analysis for this hand.</p>}
          <div className="adm-hand-actions">
            <button className="adm-hand-share-btn" onClick={() => setSharing(true)}>Share via email</button>
          </div>
        </div>
      )}
      {sharing && <ShareHandModal hand={hand} sessionName={sessionName} onClose={() => setSharing(false)} onToast={onToast} />}
    </div>
  )
}

// One expandable session. Hands load lazily the first time it's opened so we
// don't hit every session's subcollection up front.
function SessionRow({ session, formatMin, onToast }) {
  const [open, setOpen] = useState(false)
  const [hands, setHands] = useState(null)
  const [loading, setLoading] = useState(false)

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next && hands == null && !loading) {
      setLoading(true)
      try { setHands(await getSessionHands(session.id)) }
      catch (err) { console.error('getSessionHands error:', err); setHands([]) }
      finally { setLoading(false) }
    }
  }

  const result = session.currentStack != null && session.totalBuyIn != null ? (session.currentStack - session.totalBuyIn) : null
  const dur = session.startTime && session.endTime ? Math.round((session.endTime - session.startTime) / 60000) : null
  const handCount = session.handsLogged || session.totalHands || 0

  return (
    <div className="adm-session">
      <button className={`adm-session-summary${open ? ' open' : ''}`} onClick={toggle}>
        <span className="adm-hand-caret">{open ? '▾' : '▸'}</span>
        <span className="adm-session-name"><strong>{session.sessionName || '—'}</strong></span>
        <span className={`adm-status adm-status-${session.gameType || 'cash'}`}>{session.gameType || 'cash'}</span>
        <span className="adm-session-meta">{fmtChips(session.totalBuyIn || session.buyInAmount, session.gameType)} buy-in</span>
        <span className="adm-session-result" style={{ color: result > 0 ? '#4ade80' : result < 0 ? '#f87171' : '#888' }}>
          {result != null ? fmtResult(result, session.gameType) : '—'}
        </span>
        <span className="adm-session-meta">{handCount} hand{handCount === 1 ? '' : 's'}</span>
        <span className="adm-session-meta">{dur != null ? formatMin(dur) : '—'}</span>
        <span className="adm-session-date">{formatDate(session.startTime)}</span>
      </button>
      {open && (
        <div className="adm-session-hands">
          {loading && <p className="adm-hand-muted" style={{ padding: '8px 12px' }}>Loading hands…</p>}
          {!loading && hands && hands.length === 0 && <p className="adm-hand-muted" style={{ padding: '8px 12px' }}>No logged hands in this session.</p>}
          {!loading && hands && hands.map(h => <HandRow key={h.id} hand={h} sessionName={session.sessionName} onToast={onToast} />)}
        </div>
      )}
    </div>
  )
}

function UserDetailView({ user, onBack, onToast }) {
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState(null)
  const [opponents, setOpponents] = useState([])
  const [sessions, setSessions] = useState([])
  const [sessionResults, setSessionResults] = useState([])
  const [hands, setHands] = useState([])
  const [subTab, setSubTab] = useState('opponents')

  useEffect(() => {
    (async () => {
      setLoading(true)
      const uid = user.uid || user.id
      // Fetch each independently so one failure doesn't block the rest
      const safe = (fn) => fn.catch(err => { console.error('UserDetailView query error:', err); return null })
      const [st, opp, sess, sr, h] = await Promise.all([
        safe(getUserStats(uid)),
        safe(getUserOpponents(uid)),
        safe(getUserSessions(uid)),
        safe(getUserSessionResults(uid)),
        safe(getUserHands(uid)),
      ])
      try {
        setStats(st)
        // Join opponent stats
        if (opp && opp.length > 0) {
          const os = await getOpponentStats(opp.map(o => o.id)).catch(() => ({}))
          setOpponents(opp.map(o => ({ ...o, stats: os[o.id] || {} })))
        }
        if (sess) setSessions(sess.sort((a, b) => (b.startTime || 0) - (a.startTime || 0)))
        if (sr) setSessionResults(sr.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0)))
        if (h) setHands(h.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)))
      } catch (err) { console.error('UserDetailView fetch error:', err) }
      finally { setLoading(false) }
    })()
  }, [user])

  const pct = (num, den) => den > 0 ? ((num / den) * 100).toFixed(1) + '%' : '—'
  const formatMin = (min) => {
    if (!min) return '—'
    if (min < 60) return `${min}m`
    return `${Math.floor(min / 60)}h ${min % 60}m`
  }

  if (loading) return <div className="adm-loading">Loading user data...</div>

  const winRate = stats ? pct(stats.wonHands || 0, stats.handsPlayed || 0) : '—'

  return (
    <>
      {/* Header */}
      <div className="adm-header" style={{ alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <button className="adm-refresh-btn" onClick={onBack} style={{ padding: '6px 12px' }}>&larr; Back</button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {user.photoURL
              ? <img src={user.photoURL} alt="" style={{ width: 40, height: 40, borderRadius: '50%', objectFit: 'cover' }} />
              : <span className="adm-avatar-placeholder" style={{ width: 40, height: 40, fontSize: 16 }}>{(user.displayName || user.email || '?')[0].toUpperCase()}</span>}
            <div>
              <h1 className="adm-page-title" style={{ margin: 0, fontSize: 20 }}>{user.displayName || '—'}</h1>
              <p style={{ margin: 0, fontSize: 13, color: '#888' }}>
                {user.email}{user.username ? ` · @${user.username}` : ''}
                {user.createdAt ? ` · Joined ${formatDate(user.createdAt)}` : ''}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Stats cards */}
      <div className="adm-stats-grid" style={{ marginBottom: 24 }}>
        <div className="adm-stat-card"><div className="adm-stat-value">{stats?.totalSessions || 0}</div><div className="adm-stat-label">Sessions</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{stats?.totalHands || 0}</div><div className="adm-stat-label">Hands</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{winRate}</div><div className="adm-stat-label">Win Rate</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{formatMin(stats?.totalPlayTimeMinutes)}</div><div className="adm-stat-label">Play Time</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{opponents.length}</div><div className="adm-stat-label">Opponents</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{user.currentBankroll != null ? `$${Number(user.currentBankroll).toLocaleString()}` : '—'}</div><div className="adm-stat-label">Bankroll</div></div>
      </div>

      {/* Onboarding survey answers */}
      {user.onboardingData && (
        <div className="adm-survey-detail">
          <h3 className="adm-survey-detail-title">Onboarding survey</h3>
          <div className="adm-survey-detail-grid">
            <div className="adm-survey-detail-item"><span className="adm-survey-detail-label">Poker journey</span><span className="adm-survey-detail-value">{surveyLabel('pokerJourney', user.onboardingData.pokerJourney)}</span></div>
            <div className="adm-survey-detail-item"><span className="adm-survey-detail-label">Game type</span><span className="adm-survey-detail-value">{surveyLabel('gameType', user.onboardingData.gameType)}</span></div>
            <div className="adm-survey-detail-item"><span className="adm-survey-detail-label">Sessions / month</span><span className="adm-survey-detail-value">{sessionsLabel(user.onboardingData.monthlySessions)}</span></div>
            <div className="adm-survey-detail-item"><span className="adm-survey-detail-label">Purposes</span><span className="adm-survey-detail-value">{(user.onboardingData.purposes || []).map(p => surveyLabel('purposes', p)).join(', ') || '—'}</span></div>
          </div>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="adm-email-subtabs" style={{ marginBottom: 16 }}>
        {[{ id: 'opponents', label: `Opponents (${opponents.length})` }, { id: 'sessions', label: `Sessions (${sessions.length + sessionResults.length})` }, { id: 'hands', label: `Hands (${hands.length})` }].map(t => (
          <button key={t.id} className={`adm-email-subtab${subTab === t.id ? ' active' : ''}`} onClick={() => setSubTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {/* Opponents */}
      {subTab === 'opponents' && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr><th></th><th>Name</th><th>Hands</th><th>VPIP</th><th>PFR</th><th>3-Bet</th><th>C-Bet</th><th>Last Seen</th></tr>
            </thead>
            <tbody>
              {opponents.map(o => (
                <tr key={o.id}>
                  <td style={{ width: 24 }}><span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: '50%', background: o.color || '#666' }} /></td>
                  <td><strong>{o.name}</strong>{o.notes ? <span style={{ color: '#888', fontSize: 12, marginLeft: 8 }}>{o.notes}</span> : null}</td>
                  <td>{o.stats.handsPlayed || 0}</td>
                  <td>{pct(o.stats.vpipCount, o.stats.handsPlayed)}</td>
                  <td>{pct(o.stats.pfrCount, o.stats.handsPlayed)}</td>
                  <td>{pct(o.stats.threeBetCount, o.stats.threeBetOpportunity)}</td>
                  <td>{pct(o.stats.cbetCount, o.stats.cbetOpportunity)}</td>
                  <td className="adm-td-date">{formatDate(o.lastSeenAt)}</td>
                </tr>
              ))}
              {opponents.length === 0 && <tr><td colSpan="8" className="adm-empty">No opponents tracked</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* Sessions — each expands to its logged hands (with AI analysis) */}
      {subTab === 'sessions' && (
        <div>
          <div className="adm-session-list">
            {sessions.map(s => <SessionRow key={s.id} session={s} formatMin={formatMin} onToast={onToast} />)}
          </div>
          {sessionResults.length > 0 && (
            <div className="adm-table-wrap" style={{ marginTop: 20 }}>
              <p className="adm-subhead">Tournament results (no hand-by-hand log)</p>
              <table className="adm-table">
                <thead>
                  <tr><th>Type</th><th>Buy-In</th><th>Result</th><th>Finish</th><th>Duration</th><th>Date</th></tr>
                </thead>
                <tbody>
                  {sessionResults.map(sr => (
                    <tr key={sr.id}>
                      <td><span className={`adm-status adm-status-${sr.gameType || 'tournament'}`}>{sr.gameType || 'tournament'}</span></td>
                      <td>{fmtChips(sr.buyInAmount, sr.gameType || 'tournament')}</td>
                      <td style={{ color: sr.amount > 0 ? '#4ade80' : sr.amount < 0 ? '#f87171' : '#888', fontWeight: 600 }}>
                        {sr.amount != null ? fmtResult(sr.amount, sr.gameType || 'tournament') : '—'}
                      </td>
                      <td>{sr.finishedPlace ? `#${sr.finishedPlace}${sr.fieldSize ? '/' + sr.fieldSize : ''}` : '—'}</td>
                      <td>{sr.durationMinutes ? formatMin(sr.durationMinutes) : '—'}</td>
                      <td className="adm-td-date">{formatDate(sr.timestamp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {sessions.length === 0 && sessionResults.length === 0 && <div className="adm-empty" style={{ padding: 40 }}>No sessions found</div>}
        </div>
      )}

      {/* Hands */}
      {subTab === 'hands' && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr><th>Hand #</th><th>Session</th><th>Position</th><th>Result</th><th>Pot</th><th>Game</th><th>Date</th></tr>
            </thead>
            <tbody>
              {hands.map(h => (
                <tr key={h.id}>
                  <td><strong>#{h.handNumber || '—'}</strong></td>
                  <td>{h.sessionName || '—'}</td>
                  <td>{h.heroPositionName || '—'}</td>
                  <td style={{ color: h.result === 'Won' ? '#4ade80' : h.result === 'Lost' ? '#f87171' : '#888', fontWeight: 600 }}>{h.result || '—'}</td>
                  <td>{fmtChips(h.potAmount, h.gameType)}</td>
                  <td>{h.gameType || '—'}</td>
                  <td className="adm-td-date">{formatDate(h.createdAt)}</td>
                </tr>
              ))}
              {hands.length === 0 && <tr><td colSpan="7" className="adm-empty">No hands shared</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function AppUsersTab({ onToast }) {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [viewingUser, setViewingUser] = useState(null)
  const [view, setView] = useState('list') // list | survey

  const fetchData = useCallback(async () => {
    setLoading(true)
    try { setData(await getAppUsers()) } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { fetchData() }, [fetchData])

  const fs = useFilterSort(data, ['displayName', 'email', 'username'], null, 'createdAt')

  const handleBulkDelete = async () => {
    if (!confirm(`Delete ${fs.selected.size} users? This action is irreversible.`)) return
    await Promise.all([...fs.selected].map(id => deleteAppUser(id)))
    await fetchData()
  }

  if (viewingUser) return <UserDetailView user={viewingUser} onBack={() => setViewingUser(null)} onToast={onToast} />

  const viewToggle = (
    <div className="adm-email-subtabs" style={{ marginBottom: 16 }}>
      {[{ id: 'list', label: 'Users' }, { id: 'survey', label: 'Survey Results' }].map(t => (
        <button key={t.id} className={`adm-email-subtab${view === t.id ? ' active' : ''}`} onClick={() => setView(t.id)}>{t.label}</button>
      ))}
    </div>
  )

  if (view === 'survey') {
    return (
      <>
        <div className="adm-header">
          <h1 className="adm-page-title">Users</h1>
          <div className="adm-header-right">
            <button className="adm-refresh-btn" onClick={fetchData} disabled={loading}>{loading ? 'Loading...' : 'Refresh'}</button>
          </div>
        </div>
        {viewToggle}
        <SurveyResultsView users={data} loading={loading} onViewUser={setViewingUser} />
      </>
    )
  }

  return (
    <>
      <div className="adm-header">
        <h1 className="adm-page-title">Users</h1>
        <div className="adm-header-right">
          <span className="adm-count">{fs.filtered.length} of {data.length}</span>
          <button className="adm-refresh-btn" onClick={() => exportCSV(fs.filtered, 'users.csv', APP_USERS_CSV_COLS)}>Export CSV</button>
          <button className="adm-refresh-btn" onClick={fetchData} disabled={loading}>{loading ? 'Loading...' : 'Refresh'}</button>
        </div>
      </div>
      {viewToggle}
      <SearchBar search={fs.search} onSearch={fs.setSearch} dateFrom={fs.dateFrom} dateTo={fs.dateTo}
        onDateFrom={fs.setDateFrom} onDateTo={fs.setDateTo} />
      {fs.selected.size > 0 && <BulkBar count={fs.selected.size} onDeleteAll={handleBulkDelete} />}
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th className="adm-th-check"><input type="checkbox" checked={fs.selected.size === fs.filtered.length && fs.filtered.length > 0} onChange={fs.toggleAll} /></th>
              <th>#</th>
              <th></th>
              <th>Display Name</th>
              <th>Email</th>
              <th>Username</th>
              <SortableDate label="Created" sortOrder={fs.sortOrder} onToggle={() => fs.setSortOrder(s => s === 'desc' ? 'asc' : 'desc')} />
              <th>Last Login</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {fs.filtered.map((u, i) => (
              <tr key={u.id} className={fs.selected.has(u.id) ? 'adm-row-selected' : ''} style={{ cursor: 'pointer' }} onClick={() => setViewingUser(u)}>
                <td className="adm-td-check" onClick={e => e.stopPropagation()}><input type="checkbox" checked={fs.selected.has(u.id)} onChange={() => fs.toggleSelect(u.id)} /></td>
                <td className="adm-td-num">{i + 1}</td>
                <td className="adm-td-avatar">
                  {u.photoURL
                    ? <img src={u.photoURL} alt="" className="adm-avatar" />
                    : <span className="adm-avatar adm-avatar-placeholder">{(u.displayName || u.email || '?')[0].toUpperCase()}</span>}
                </td>
                <td>
                  {u.displayName || '—'}
                  {u._authOnly && <span className="adm-status adm-status-pending" style={{ fontSize: 10, marginLeft: 6 }}>Auth only</span>}
                </td>
                <td>{u.email || '—'}</td>
                <td className="adm-td-username">{u.username ? `@${u.username}` : '—'}</td>
                <td className="adm-td-date">{formatDate(u.createdAt)}</td>
                <td className="adm-td-date">{formatDate(u.lastLogin)}</td>
                <td className="adm-td-actions" onClick={e => e.stopPropagation()}>
                  <RowMenu onEdit={() => setEditing(u)} onDelete={() => setDeleting(u)}
                    extraItems={[{ label: 'View', onClick: () => setViewingUser(u) }]} />
                </td>
              </tr>
            ))}
            {!loading && fs.filtered.length === 0 && <tr><td colSpan="9" className="adm-empty">No users found</td></tr>}
          </tbody>
        </table>
      </div>
      {editing && <EditModal title="Edit User" fields={APP_USERS_FIELDS}
        initial={{ displayName: editing.displayName || '', email: editing.email || '', username: editing.username || '' }}
        onSave={async v => { await updateAppUser(editing.id, v); await fetchData() }} onClose={() => setEditing(null)} />}
      {deleting && <DeleteConfirm label={deleting.displayName || deleting.email || deleting.id}
        onConfirm={async () => { await deleteAppUser(deleting.id); await fetchData() }} onClose={() => setDeleting(null)} />}
    </>
  )
}

/* ── Onboarding survey results (a sub-view of the Users tab) ── */

function SurveyDistribution({ title, rows, total }) {
  return (
    <div className="adm-survey-dist">
      <h3 className="adm-survey-dist-title">{title}</h3>
      {rows.length === 0
        ? <p className="adm-survey-dist-empty">No answers yet</p>
        : rows.map(r => {
          const pct = total > 0 ? Math.round((r.count / total) * 100) : 0
          return (
            <div key={r.value} className="adm-survey-row">
              <div className="adm-survey-row-head">
                <span className="adm-survey-row-label">{r.label}</span>
                <span className="adm-survey-row-count">{r.count} · {pct}%</span>
              </div>
              <div className="adm-survey-bar"><div className="adm-survey-bar-fill" style={{ width: `${pct}%` }} /></div>
            </div>
          )
        })}
    </div>
  )
}

function SurveyResultsView({ users, loading, onViewUser }) {
  const answered = useMemo(() => users.filter(u => u.onboardingData), [users])
  const completed = useMemo(() => users.filter(u => u.hasCompletedOnboarding), [users])

  const journey = useMemo(() => tallySurvey(answered, 'pokerJourney'), [answered])
  const gameType = useMemo(() => tallySurvey(answered, 'gameType'), [answered])
  const sessions = useMemo(() => tallySessions(answered), [answered])
  const purposes = useMemo(() => tallySurvey(answered, 'purposes', { multi: true }), [answered])

  const fs = useFilterSort(answered, ['displayName', 'email', 'username'], null, 'createdAt')
  const completionRate = users.length > 0 ? Math.round((completed.length / users.length) * 100) : 0

  return (
    <>
      <div className="adm-stats-grid" style={{ marginBottom: 24 }}>
        <div className="adm-stat-card"><div className="adm-stat-value">{answered.length}</div><div className="adm-stat-label">Answered survey</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{completed.length}</div><div className="adm-stat-label">Completed onboarding</div></div>
        <div className="adm-stat-card adm-stat-highlight"><div className="adm-stat-value">{completionRate}%</div><div className="adm-stat-label">Completion rate</div></div>
      </div>

      <div className="adm-survey-grid">
        <SurveyDistribution title="Poker journey" rows={journey} total={answered.length} />
        <SurveyDistribution title="Game type" rows={gameType} total={answered.length} />
        <SurveyDistribution title="Sessions per month" rows={sessions} total={answered.length} />
        <SurveyDistribution title="Why they use Final Table" rows={purposes} total={answered.length} />
      </div>

      <div className="adm-header" style={{ marginTop: 8 }}>
        <h2 className="adm-page-title" style={{ fontSize: 18 }}>Per-user answers</h2>
        <div className="adm-header-right">
          <span className="adm-count">{fs.filtered.length} of {answered.length}</span>
          <button className="adm-refresh-btn" onClick={() => exportCSV(fs.filtered, 'onboarding-survey.csv', SURVEY_CSV_COLS)}>Export CSV</button>
        </div>
      </div>
      <SearchBar search={fs.search} onSearch={fs.setSearch} dateFrom={fs.dateFrom} dateTo={fs.dateTo}
        onDateFrom={fs.setDateFrom} onDateTo={fs.setDateTo} />
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>#</th>
              <th>User</th>
              <th>Journey</th>
              <th>Game</th>
              <th>Sessions/mo</th>
              <th>Purposes</th>
              <SortableDate label="Created" sortOrder={fs.sortOrder} onToggle={() => fs.setSortOrder(s => s === 'desc' ? 'asc' : 'desc')} />
            </tr>
          </thead>
          <tbody>
            {fs.filtered.map((u, i) => {
              const od = u.onboardingData || {}
              return (
                <tr key={u.id} style={{ cursor: 'pointer' }} onClick={() => onViewUser(u)}>
                  <td className="adm-td-num">{i + 1}</td>
                  <td>
                    <div>{u.displayName || u.email || '—'}</div>
                    {u.username && <div className="adm-td-username" style={{ fontSize: 12 }}>@{u.username}</div>}
                  </td>
                  <td>{surveyLabel('pokerJourney', od.pokerJourney)}</td>
                  <td>{surveyLabel('gameType', od.gameType)}</td>
                  <td>{sessionsLabel(od.monthlySessions)}</td>
                  <td>
                    <div className="adm-survey-tags">
                      {(od.purposes || []).length === 0
                        ? '—'
                        : od.purposes.map(p => <span key={p} className="adm-survey-tag">{surveyLabel('purposes', p)}</span>)}
                    </div>
                  </td>
                  <td className="adm-td-date">{formatDate(u.createdAt)}</td>
                </tr>
              )
            })}
            {!loading && fs.filtered.length === 0 && <tr><td colSpan="7" className="adm-empty">No survey responses found</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}

/* ══════════════════════════════════════════════
   SHARED HANDS TAB
   ══════════════════════════════════════════════ */

const HANDS_CSV_COLS = [
  { key: 'id', label: 'Share ID' },
  { label: 'Date', get: r => r.timestamp ? r.timestamp.toISOString() : '' },
]

function SharedHandsTab() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try { setData(await getSharedHands()) } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { fetchData() }, [fetchData])

  const fs = useFilterSort(data, ['id'])

  const handleBulkDelete = async () => {
    if (!confirm(`Delete ${fs.selected.size} entries?`)) return
    await Promise.all([...fs.selected].map(id => deleteSharedHand(id)))
    await fetchData()
  }

  return (
    <>
      <div className="adm-header">
        <h1 className="adm-page-title">Shared Hands</h1>
        <div className="adm-header-right">
          <span className="adm-count">{fs.filtered.length} of {data.length}</span>
          <button className="adm-refresh-btn" onClick={() => exportCSV(fs.filtered, 'shared-hands.csv', HANDS_CSV_COLS)}>Export CSV</button>
          <button className="adm-refresh-btn" onClick={fetchData} disabled={loading}>{loading ? 'Loading...' : 'Refresh'}</button>
        </div>
      </div>
      <SearchBar search={fs.search} onSearch={fs.setSearch} dateFrom={fs.dateFrom} dateTo={fs.dateTo} onDateFrom={fs.setDateFrom} onDateTo={fs.setDateTo} />
      {fs.selected.size > 0 && <BulkBar count={fs.selected.size} onDeleteAll={handleBulkDelete} />}
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th className="adm-th-check"><input type="checkbox" checked={fs.selected.size === fs.filtered.length && fs.filtered.length > 0} onChange={fs.toggleAll} /></th>
              <th>#</th><th>Share ID</th>
              <SortableDate label="Date" sortOrder={fs.sortOrder} onToggle={() => fs.setSortOrder(s => s === 'desc' ? 'asc' : 'desc')} />
              <th></th>
            </tr>
          </thead>
          <tbody>
            {fs.filtered.map((h, i) => (
              <tr key={h.id} className={fs.selected.has(h.id) ? 'adm-row-selected' : ''}>
                <td className="adm-td-check"><input type="checkbox" checked={fs.selected.has(h.id)} onChange={() => fs.toggleSelect(h.id)} /></td>
                <td className="adm-td-num">{i + 1}</td>
                <td><a className="adm-hand-link" href={`/hand/${h.id}`} target="_blank" rel="noreferrer">{h.id}</a></td>
                <td className="adm-td-date">{formatDate(h.timestamp)}</td>
                <td className="adm-td-actions">
                  <RowMenu onDelete={() => setDeleting(h)}
                    extraItems={[{ label: 'View', onClick: () => window.open(`/hand/${h.id}`, '_blank') }]} />
                </td>
              </tr>
            ))}
            {!loading && fs.filtered.length === 0 && <tr><td colSpan="5" className="adm-empty">No entries found</td></tr>}
          </tbody>
        </table>
      </div>
      {deleting && <DeleteConfirm label={deleting.id}
        onConfirm={async () => { await deleteSharedHand(deleting.id); await fetchData() }} onClose={() => setDeleting(null)} />}
    </>
  )
}

/* ══════════════════════════════════════════════
   EMAIL TAB
   ══════════════════════════════════════════════ */

const BUILTIN_TEMPLATES = [
  {
    id: '__app_live__',
    name: 'App Launch (App is Live)',
    subject: 'Final Table is live! Deal yourself in 🃏',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Final Table is live</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; }body { margin: 0; padding: 0; width: 100% !important; height: 100% !important; }a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }@media only screen and (max-width: 620px) {.email-container { width: 100% !important; max-width: 100% !important; }.fluid { max-width: 100% !important; height: auto !important; }.stack-column { display: block !important; width: 100% !important; }.mobile-padding { padding-left: 24px !important; padding-right: 24px !important; }}</style></head><body style="margin: 0; padding: 0; background-color: #F6F8F6; font-family: 'Inter', Arial, Helvetica, sans-serif;"><!-- Preheader (hidden text for inbox preview) --><div style="display: none; font-size: 1px; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden; mso-hide: all;">The wait is over — Final Table is on the app stores! Download it and log your first session tonight.</div><!-- Outer wrapper --><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F6F8F6;"><tr><td style="padding: 40px 16px;"><!-- Email container --><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width: 680px; width: 100%; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.04);"><!-- Green accent bar --><tr><td style="background: linear-gradient(90deg, #A2F69A, #E0FF96); height: 4px; font-size: 0; line-height: 0;">&nbsp;</td></tr><!-- Logo --><tr><td style="padding: 40px 48px 24px;" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display: block; width: 90px; height: auto;"></td></tr><!-- Heading --><tr><td style="padding: 0 48px 8px;" class="mobile-padding"><h1 style="margin: 0; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 34px; font-weight: 700; color: #0c0c0e; line-height: 1.15; letter-spacing: -0.02em;">It's live! <em style="font-style: italic;">Deal yourself in.</em></h1></td></tr><!-- Intro copy --><tr><td style="padding: 12px 48px 8px;" class="mobile-padding"><p style="margin: 0; font-size: 16px; color: #444; line-height: 1.65;">You signed up early — so you're hearing it first: <strong>Final Table is now on the app stores.</strong>The live-poker tracker you've been waiting for is ready for tonight's session.</p></td></tr><!-- Store buttons (official badges, hosted at finaltable.io/email/) --><tr><td style="padding: 24px 48px 12px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td><a href="https://play.google.com/store/apps/details?id=com.finaltable.app" target="_blank" style="display: inline-block; text-decoration: none;"><img src="https://finaltable.io/email/google-play-badge.png" alt="Get it on Google Play" width="162" height="48" style="display: block; width: 162px; height: 48px; border: 0;"></a></td><td style="width: 14px; font-size: 0;">&nbsp;</td><td><a href="https://apps.apple.com/us/app/final-table/id6760188970" target="_blank" style="display: inline-block; text-decoration: none;"><img src="https://finaltable.io/email/app-store-badge.png" alt="Download on the App Store" width="144" height="48" style="display: block; width: 144px; height: 48px; border: 0;"></a></td></tr></table></td></tr><!-- Divider --><tr><td style="padding: 24px 48px 0;" class="mobile-padding"><div style="height: 1px; background-color: #ECEEEC; font-size: 0; line-height: 0;">&nbsp;</div></td></tr><!-- What you get --><tr><td style="padding: 28px 48px 8px;" class="mobile-padding"><p style="margin: 0 0 16px; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">What's waiting for you</p><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">Log hands in seconds, not minutes</strong> — built for live tables, so your attention stays on the game.</p></td></tr><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">Real stats on you and your opponents</strong> — VPIP, aggression, tendencies. Know who you're really up against.</p></td></tr><tr><td style="padding: 0 0 4px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">Sessions and bankroll, finally organized</strong> — every buy-in, every cash-out, one clean picture of your game.</p></td></tr></table></td></tr><!-- Discord nudge --><tr><td style="padding: 20px 48px 36px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F7F8FD; border: 1px solid #E4E7F8; border-radius: 12px;"><tr><td style="padding: 18px 20px;"><p style="margin: 0; font-size: 14px; color: #444; line-height: 1.6;"><strong style="color: #5865F2;">Founding members wanted:</strong> our Discord just opened its doors. Join now, talk directly with the founders, and help decide what we build next.<a href="https://discord.gg/nn4yxh74b" target="_blank" style="color: #5865F2; font-weight: 600; text-decoration: none;">Join the Discord &rarr;</a></p></td></tr></table></td></tr><!-- Reply line --><tr><td style="padding: 0 48px 8px; font-family: 'Inter', Arial, Helvetica, sans-serif; font-size: 15px; line-height: 1.65; color: #4B5563;" class="mobile-padding"><p style="margin: 0;">If you run into any issues or have questions, just reply to this email — we read every message.</p></td></tr><!-- Sign-off --><tr><td style="padding: 8px 48px 32px; font-family: 'Inter', Arial, Helvetica, sans-serif; font-size: 16px; line-height: 1.65; color: #4B5563;" class="mobile-padding"><p style="margin: 0;">See you at the tables,<br><strong style="color: #000;">Magsud &amp; Tural</strong></p></td></tr><!-- Footer --><tr><td style="background-color: #FAFAFA; padding: 28px 48px; border-top: 1px solid #E5E7EB;" class="mobile-padding"><p style="margin: 0 0 6px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 15px; font-weight: 600; color: #999; font-style: italic; line-height: 1.4;">Log a hand in three gestures.<br>Not three minutes.</p><p style="margin: 16px 0 0; font-family: 'Inter', Arial, Helvetica, sans-serif; font-size: 13px; color: #999; line-height: 1.6;">You're receiving this because you joined the Final Table waitlist.<br>Final Table &middot; <a href="https://finaltable.io" target="_blank" style="color: #999; text-decoration: underline;">finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    id: '__welcome__',
    name: 'Welcome (Waitlist)',
    subject: 'Welcome to Final Table!',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Welcome to Final Table</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none}body{margin:0;padding:0;width:100%!important;height:100%!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;font-size:inherit!important;font-family:inherit!important;font-weight:inherit!important;line-height:inherit!important}@media only screen and (max-width:620px){.email-container{width:100%!important;max-width:100%!important}.fluid{max-width:100%!important;height:auto!important}.stack-column{display:block!important;width:100%!important}.mobile-padding{padding-left:24px!important;padding-right:24px!important}}</style></head><body style="margin:0;padding:0;background-color:#F6F8F6;font-family:'Inter',Arial,Helvetica,sans-serif"><div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all">You're on the waitlist! Here's what's next for your poker game.</div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F6F8F6"><tr><td style="padding:40px 16px"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width:680px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04)"><tr><td style="background:linear-gradient(90deg,#A2F69A,#E0FF96);height:4px;font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:40px 48px 24px" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display:block;width:90px;height:auto"></td></tr><tr><td style="padding:0 48px 16px" class="mobile-padding"><h1 style="margin:0;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:32px;font-weight:700;line-height:1.15;color:#000000;letter-spacing:-0.01em">Final Table.</h1></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 16px">Hey, you took the first step toward becoming a better poker player. Wise choice, congratulations!</p><p style="margin:0 0 16px">We're building the best possible poker app for you to track your poker journey effortlessly, and Final Table is launching in the coming weeks.</p><p style="margin:0">We'd love to give you free, early access before anyone else, in exchange for your feedback. Our goal is to grow this app with you, and we always appreciate our users' honest input, because it's what shapes every feature we build.</p></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">One quick thing</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 10px">Visit our page and let us know which platform you're using, <strong style="color:#000">iOS</strong> or <strong style="color:#000">Android</strong>, so we can get your access ready. It takes 10 seconds.</p><p style="margin:0;font-size:13px;color:#999">Ignore this if you've already selected your platform.</p></td></tr><tr><td style="padding:0 48px 32px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:12px;background-color:#A2F69A"><a href="https://finaltable.io" target="_blank" style="display:inline-block;padding:14px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;font-weight:600;color:#000000;text-decoration:none;border-radius:12px;letter-spacing:-0.01em">Select Your Platform &rarr;</a></td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:28px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">What you'll get</p></td></tr><tr><td style="padding:0 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#4B5563" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Three-gesture logging</strong>: Log any action in three taps, fast enough to use one-handed between deals</td></tr><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Opponent reads in real time</strong>: Get data-backed profiles on every player so you can make smarter decisions at the table</td></tr><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Session + hand-level data</strong>: From quick session tracking to full hand-by-hand analysis</td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">Join our community</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">We have a Discord server where users share hands, ask questions, and talk directly to us. Come hang out.</p></td></tr><tr><td style="padding:0 48px 32px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:12px;background-color:#5865F2"><a href="https://discord.gg/nn4yxh74b" target="_blank" style="display:inline-block;padding:14px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px;letter-spacing:-0.01em">Join the Discord &rarr;</a></td></tr></table></td></tr><tr><td style="padding:8px 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Thanks,<br><strong style="color:#000">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color:#FAFAFA;padding:28px 48px;border-top:1px solid #E5E7EB" class="mobile-padding"><p style="margin:0 0 6px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:15px;font-weight:600;color:#999;font-style:italic;line-height:1.4">Log a hand in three gestures.<br>Not three minutes.</p><p style="margin:16px 0 0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:13px;color:#999;line-height:1.6">&copy; 2026 Final Table &middot; <a href="https://finaltable.io" style="color:#999;text-decoration:underline">finaltable.io</a><br>Questions? <a href="mailto:contact@finaltable.io" style="color:#999;text-decoration:underline">contact@finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    id: '__beta_invite__',
    name: 'Beta Invite (No Platform)',
    subject: 'Join the Final Table beta — get 3 months free',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Join the Beta</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none}body{margin:0;padding:0;width:100%!important;height:100%!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}@media only screen and (max-width:620px){.email-container{width:100%!important;max-width:100%!important}.mobile-padding{padding-left:24px!important;padding-right:24px!important}}</style></head><body style="margin:0;padding:0;background-color:#F6F8F6;font-family:'Inter',Arial,Helvetica,sans-serif"><div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all">Beta is live — join now and get 3 months of free access after launch.</div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F6F8F6"><tr><td style="padding:40px 16px"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width:680px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04)"><tr><td style="background:linear-gradient(90deg,#A2F69A,#E0FF96);height:4px;font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:40px 48px 24px" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display:block;width:90px;height:auto"></td></tr><tr><td style="padding:0 48px 16px" class="mobile-padding"><h1 style="margin:0;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:30px;font-weight:700;line-height:1.2;color:#000000;letter-spacing:-0.01em">The beta is live.<br>Your spot is waiting.</h1></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 16px">Hey! You signed up for the Final Table waitlist — thank you for that.</p><p style="margin:0 0 16px">We noticed you haven't selected your platform yet. We need to know whether you're on <strong style="color:#000">iOS</strong> or <strong style="color:#000">Android</strong> so we can get your beta access ready.</p><p style="margin:0">Here's the deal: <strong style="color:#000">join the beta now and you'll get 3 months of free access</strong> after public release. No strings attached — just help us test and share your honest feedback.</p></td></tr><tr><td style="padding:0 48px 32px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:12px;background-color:#A2F69A"><a href="https://finaltable.io" target="_blank" style="display:inline-block;padding:14px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;font-weight:600;color:#000000;text-decoration:none;border-radius:12px;letter-spacing:-0.01em">Select Your Platform &rarr;</a></td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 4px;font-size:13px;font-weight:600;color:#000;text-transform:uppercase;letter-spacing:0.06em">It takes 10 seconds</p><p style="margin:0">Visit the link above, pick iOS or Android, and you're in. We'll reach out with your beta invite shortly after.</p></td></tr><tr><td style="padding:0 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Thanks,<br><strong style="color:#000">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color:#FAFAFA;padding:28px 48px;border-top:1px solid #E5E7EB" class="mobile-padding"><p style="margin:0 0 6px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:15px;font-weight:600;color:#999;font-style:italic;line-height:1.4">Log a hand in three gestures.<br>Not three minutes.</p><p style="margin:16px 0 0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:13px;color:#999;line-height:1.6">&copy; 2026 Final Table &middot; <a href="https://finaltable.io" style="color:#999;text-decoration:underline">finaltable.io</a><br>Questions? <a href="mailto:contact@finaltable.io" style="color:#999;text-decoration:underline">contact@finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    id: '__ios_beta__',
    name: 'Beta Invite (iOS)',
    subject: 'Your Final Table beta access is ready — iOS',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Final Table Beta – iOS</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none}body{margin:0;padding:0;width:100%!important;height:100%!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}@media only screen and (max-width:620px){.email-container{width:100%!important;max-width:100%!important}.mobile-padding{padding-left:24px!important;padding-right:24px!important}}</style></head><body style="margin:0;padding:0;background-color:#F6F8F6;font-family:'Inter',Arial,Helvetica,sans-serif"><div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all">Your iOS beta access is ready — here's how to install Final Table via TestFlight.</div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F6F8F6"><tr><td style="padding:40px 16px"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width:680px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04)"><tr><td style="background:linear-gradient(90deg,#A2F69A,#E0FF96);height:4px;font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:40px 48px 24px" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display:block;width:90px;height:auto"></td></tr><tr><td style="padding:0 48px 16px" class="mobile-padding"><h1 style="margin:0;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:30px;font-weight:700;line-height:1.2;color:#000000;letter-spacing:-0.01em">Your beta access is ready.</h1></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 16px">Hey! Great news — Final Table is now available for beta testing on iOS. You're one of the first people to get access.</p><p style="margin:0 0 16px">Follow the steps below to get started. It only takes a minute.</p><p style="margin:0"><strong style="color:#000">As a thank you</strong> — beta testers who use the app and share their feedback will get <strong style="color:#000">3 months of free access</strong> after public release.</p></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">How to install</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#4B5563" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">1</span></td><td style="padding:8px 0 8px 10px;vertical-align:top">Click on the link below and download the <strong style="color:#000">TestFlight</strong> app</td></tr><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">2</span></td><td style="padding:8px 0 8px 10px;vertical-align:top">Open the <strong style="color:#000">TestFlight</strong> app and set it up</td></tr><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">3</span></td><td style="padding:8px 0 8px 10px;vertical-align:top">You will see <strong style="color:#000">Final Table</strong> in it — install and enjoy!</td></tr></table></td></tr><tr><td style="padding:0 48px 32px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:12px;background-color:#A2F69A"><a href="https://testflight.apple.com/join/sFnxTkKV" target="_blank" style="display:inline-block;padding:14px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;font-weight:600;color:#000000;text-decoration:none;border-radius:12px;letter-spacing:-0.01em">Join the iOS Beta &rarr;</a></td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 16px">Please share your feedback by replying to this email. Any comment, bug report, or feature request is welcomed. We are trying to shape this experience with you.</p><p style="margin:0">If you encounter any issues with the installation process, please let us know and we will guide you through it.</p></td></tr><tr><td style="padding:0 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Thanks,<br><strong style="color:#000">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color:#FAFAFA;padding:28px 48px;border-top:1px solid #E5E7EB" class="mobile-padding"><p style="margin:0 0 6px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:15px;font-weight:600;color:#999;font-style:italic;line-height:1.4">Log a hand in three gestures.<br>Not three minutes.</p><p style="margin:16px 0 0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:13px;color:#999;line-height:1.6">&copy; 2026 Final Table &middot; <a href="https://finaltable.io" style="color:#999;text-decoration:underline">finaltable.io</a><br>Questions? <a href="mailto:contact@finaltable.io" style="color:#999;text-decoration:underline">contact@finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    id: '__discord_invite__',
    name: 'Discord Invite',
    subject: 'Join the Final Table community on Discord',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Join Our Discord</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none}body{margin:0;padding:0;width:100%!important;height:100%!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}@media only screen and (max-width:620px){.email-container{width:100%!important;max-width:100%!important}.mobile-padding{padding-left:24px!important;padding-right:24px!important}}</style></head><body style="margin:0;padding:0;background-color:#F6F8F6;font-family:'Inter',Arial,Helvetica,sans-serif"><div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all">Join the Final Table community on Discord — share hands, get tips, talk poker.</div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F6F8F6"><tr><td style="padding:40px 16px"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width:680px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04)"><tr><td style="background:linear-gradient(90deg,#A2F69A,#E0FF96);height:4px;font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:40px 48px 24px" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display:block;width:90px;height:auto"></td></tr><tr><td style="padding:0 48px 16px" class="mobile-padding"><h1 style="margin:0;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:30px;font-weight:700;line-height:1.2;color:#000000;letter-spacing:-0.01em">We just opened<br>our Discord server.</h1></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 16px">Hey! We've launched a community Discord for Final Table users — and you're one of the first people we're inviting.</p><p style="margin:0 0 16px">It's the place to share hands, ask questions, give feedback directly to us, and connect with other users who are serious about improving their game.</p><p style="margin:0">We're in there every day. Come say hi.</p></td></tr><tr><td style="padding:0 48px 32px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:12px;background-color:#5865F2"><a href="https://discord.gg/nn4yxh74b" target="_blank" style="display:inline-block;padding:14px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px;letter-spacing:-0.01em">Join the Discord &rarr;</a></td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">What's in the server</p></td></tr><tr><td style="padding:0 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#4B5563" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Hand reviews</strong>: Share hands from the app and get honest feedback from the community</td></tr><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Direct access to us</strong>: Feature requests, bugs, questions — talk to Magsud &amp; Tural directly</td></tr><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Early announcements</strong>: Be the first to hear about new features and updates before anyone else</td></tr></table></td></tr><tr><td style="padding:0 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Thanks,<br><strong style="color:#000">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color:#FAFAFA;padding:28px 48px;border-top:1px solid #E5E7EB" class="mobile-padding"><p style="margin:0 0 6px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:15px;font-weight:600;color:#999;font-style:italic;line-height:1.4">Log a hand in three gestures.<br>Not three minutes.</p><p style="margin:16px 0 0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:13px;color:#999;line-height:1.6">&copy; 2026 Final Table &middot; <a href="https://finaltable.io" style="color:#999;text-decoration:underline">finaltable.io</a><br>Questions? <a href="mailto:contact@finaltable.io" style="color:#999;text-decoration:underline">contact@finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    // Also sent automatically 30 days after signup by api/cron-founder-call.js —
    // that server-side copy lives in api/_founder-call-email.js; keep both in sync.
    id: '__founder_call__',
    name: 'Founder Call (3 Months Free)',
    subject: 'Talk to the founder — get 3 months of Final Table free',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Book a call, get 3 months free</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none}body{margin:0;padding:0;width:100%!important;height:100%!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}@media only screen and (max-width:620px){.email-container{width:100%!important;max-width:100%!important}.mobile-padding{padding-left:24px!important;padding-right:24px!important}}</style></head><body style="margin:0;padding:0;background-color:#F6F8F6;font-family:'Inter',Arial,Helvetica,sans-serif"><div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all">Book a short call with the founder, tell us what you really think — and get 3 months of Final Table free.</div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F6F8F6"><tr><td style="padding:40px 16px"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width:680px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04)"><tr><td style="background:linear-gradient(90deg,#A2F69A,#E0FF96);height:4px;font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:40px 48px 24px" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display:block;width:90px;height:auto"></td></tr><tr><td style="padding:0 48px 16px" class="mobile-padding"><h1 style="margin:0;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:30px;font-weight:700;line-height:1.2;color:#000000;letter-spacing:-0.01em">Your feedback is worth<br>3 months of Final Table.</h1></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 16px">Hey! You've been using Final Table, and that makes your opinion exactly what we need right now.</p><p style="margin:0 0 16px">I'd love to hop on a short call with you — 30 minutes, no script. What works, what's annoying, what's missing. The app is being built around conversations like this one.</p><p style="margin:0">As a thank you, <strong style="color:#000">you'll get 3 months of Final Table completely free</strong> after we talk.</p></td></tr><tr><td style="padding:0 48px 32px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:12px;background-color:#A2F69A"><a href="https://calendly.com/magsud94/30min" target="_blank" style="display:inline-block;padding:14px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;font-weight:600;color:#000000;text-decoration:none;border-radius:12px;letter-spacing:-0.01em">Book a Call &rarr;</a></td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">How it works</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#4B5563" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">1</span></td><td style="padding:8px 0 8px 10px;vertical-align:top">Pick any time that suits you on <a href="https://calendly.com/magsud94/30min" target="_blank" style="color:#0b8f86;font-weight:600;text-decoration:none">Calendly</a> — it takes 10 seconds</td></tr><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">2</span></td><td style="padding:8px 0 8px 10px;vertical-align:top">We chat for ~30 minutes about your experience with the app — the good and the bad</td></tr><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">3</span></td><td style="padding:8px 0 8px 10px;vertical-align:top"><strong style="color:#000">3 months of free access</strong> get added to your account right after the call</td></tr></table></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Only a handful of spots each week — if none of the times work for you, just reply to this email and we'll figure something out.</p></td></tr><tr><td style="padding:0 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Talk soon,<br><strong style="color:#000">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color:#FAFAFA;padding:28px 48px;border-top:1px solid #E5E7EB" class="mobile-padding"><p style="margin:0 0 6px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:15px;font-weight:600;color:#999;font-style:italic;line-height:1.4">Log a hand in three gestures.<br>Not three minutes.</p><p style="margin:16px 0 0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:13px;color:#999;line-height:1.6">&copy; 2026 Final Table &middot; <a href="https://finaltable.io" style="color:#999;text-decoration:underline">finaltable.io</a><br>Questions? <a href="mailto:contact@finaltable.io" style="color:#999;text-decoration:underline">contact@finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    // Screenshots served from public/email/leak-detector-{leaks,ranges,health}.png — deploy before sending.
    id: '__leak_detector__',
    name: 'Leak Detector Launch',
    subject: 'Leak Detector is live: find the habits costing you money',
    body: `<!-- Images must be deployed to finaltable.io/email/ before sending. --><!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Leak Detector is live</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none}body{margin:0;padding:0;width:100%!important;height:100%!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}@media only screen and (max-width:620px){.email-container{width:100%!important;max-width:100%!important}.stack-column{display:block!important;width:100%!important;padding-bottom:20px!important}.mobile-padding{padding-left:24px!important;padding-right:24px!important}}</style></head><body style="margin:0;padding:0;background-color:#F6F8F6;font-family:'Inter',Arial,Helvetica,sans-serif"><div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all">Leak Detector reads every hand you log, finds your biggest leak, and shows you how to fix it.</div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F6F8F6"><tr><td style="padding:40px 16px"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width:680px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04)"><tr><td style="background:linear-gradient(90deg,#A2F69A,#E0FF96);height:4px;font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:40px 48px 24px" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display:block;width:90px;height:auto"></td></tr><tr><td style="padding:0 48px 16px" class="mobile-padding"><h1 style="margin:0;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:30px;font-weight:700;line-height:1.2;color:#000000;letter-spacing:-0.01em">Your hands already know<br>where you're losing.</h1></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Hey! <strong style="color:#000">Leak Detector</strong> is now open to everyone on Final Table. It re-reads every hand you've logged, measures your habits against healthy ranges, and picks the one leak worth fixing first.</p></td></tr><tr><td style="padding:0 48px 28px;text-align:center" class="mobile-padding"><img src="https://finaltable.io/email/leak-detector-leaks.png" alt="Leak Detector Leaks tab showing a focus leak with what we saw, what it costs, and the fix" width="320" style="display:inline-block;width:320px;max-width:100%;height:auto;border-radius:16px;border:1px solid #E5E7EB"></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">What you get</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#4B5563" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Your focus leak</strong>: One leak at a time: what we saw, what it costs, and the fix, with the real hands behind it.</td></tr><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Progress on every visit</strong>: See if you're moving toward the healthy band.</td></tr><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Ranges</strong>: The hands you actually open from each position, next to a standard chart.</td></tr><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Health</strong>: What's already solid, money by position, and the spots costing you the most big blinds.</td></tr></table></td></tr><tr><td style="padding:0 40px 28px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td width="50%" valign="top" class="stack-column" style="text-align:center;padding:0 8px"><img src="https://finaltable.io/email/leak-detector-ranges.png" alt="Leak Detector Ranges tab showing the opening range grid" width="280" style="display:block;margin:0 auto;width:280px;max-width:100%;height:auto;border-radius:16px;border:1px solid #E5E7EB"></td><td width="50%" valign="top" class="stack-column" style="text-align:center;padding:0 8px"><img src="https://finaltable.io/email/leak-detector-health.png" alt="Leak Detector Health tab showing money by position and the worst spots" width="280" style="display:block;margin:0 auto;width:280px;max-width:100%;height:auto;border-radius:16px;border:1px solid #E5E7EB"></td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">Your real ranges, cell by cell</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Tap <strong style="color:#000">Open in grid</strong> on the Ranges tab to see every hand you have played from each position, built from your logged hands. Filter by cash or tournament, by position, by spot (raise first in or versus a raise) and by action: all-in, raise, call or fold.</p></td></tr><tr><td style="padding:8px 48px 28px;text-align:center" class="mobile-padding"><img src="https://finaltable.io/email/leak-detector-range-grid.png" alt="Range Grid built from logged hands, showing which hands were opened from early position" width="320" style="display:block;margin:0 auto;width:320px;max-width:100%;height:auto;border-radius:16px;border:1px solid #E5E7EB"></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">Where to find it</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">On the Home screen, tap the <strong style="color:#000">menu</strong> button at the top right, then <strong style="color:#000">Leak Detector</strong>. Your report opens in seconds.</p></td></tr><tr><td style="padding:8px 48px 28px;text-align:center" class="mobile-padding"><img src="https://finaltable.io/email/leak-detector-menu.png" alt="The Final Table menu with the Leak Detector entry highlighted" width="320" style="display:block;margin:0 auto;width:320px;max-width:100%;height:auto;border-radius:16px;border:1px solid #E5E7EB"></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">It runs on your hands</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Every check unlocks once you've logged enough hands, and the read gets sharper with every session. Bring Final Table to your next game and log as you play.</p></td></tr><tr><td style="padding:0 48px 32px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td><a href="https://play.google.com/store/apps/details?id=com.finaltable.app" target="_blank" style="display:inline-block;text-decoration:none"><img src="https://finaltable.io/email/google-play-badge.png" alt="Get it on Google Play" width="162" height="48" style="display:block;width:162px;height:48px;border:0"></a></td><td style="width:14px;font-size:0">&nbsp;</td><td><a href="https://apps.apple.com/gb/app/final-table-poker-tracker/id6760188970" target="_blank" style="display:inline-block;text-decoration:none"><img src="https://finaltable.io/email/app-store-badge.png" alt="Download on the App Store" width="144" height="48" style="display:block;width:144px;height:48px;border:0"></a></td></tr></table></td></tr><tr><td style="padding:0 48px 8px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Tried it? Hit reply and tell us what it found. We read every message.</p></td></tr><tr><td style="padding:8px 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Good luck out there,<br><strong style="color:#000">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color:#FAFAFA;padding:28px 48px;border-top:1px solid #E5E7EB" class="mobile-padding"><p style="margin:0 0 6px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:15px;font-weight:600;color:#999;font-style:italic;line-height:1.4">Log a hand in three gestures.<br>Not three minutes.</p><p style="margin:16px 0 0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:13px;color:#999;line-height:1.6">&copy; 2026 Final Table &middot; <a href="https://finaltable.io" style="color:#999;text-decoration:underline">finaltable.io</a><br>Questions? <a href="mailto:contact@finaltable.io" style="color:#999;text-decoration:underline">contact@finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    id: '__android_beta__',
    name: 'Beta Invite (Android)',
    subject: 'Your Final Table beta access is ready — Android',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Final Table Beta – Android</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none}body{margin:0;padding:0;width:100%!important;height:100%!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}@media only screen and (max-width:620px){.email-container{width:100%!important;max-width:100%!important}.mobile-padding{padding-left:24px!important;padding-right:24px!important}}</style></head><body style="margin:0;padding:0;background-color:#F6F8F6;font-family:'Inter',Arial,Helvetica,sans-serif"><div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all">Your Android beta access is ready — here's how to install Final Table from Google Play.</div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F6F8F6"><tr><td style="padding:40px 16px"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width:680px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04)"><tr><td style="background:linear-gradient(90deg,#A2F69A,#E0FF96);height:4px;font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:40px 48px 24px" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display:block;width:90px;height:auto"></td></tr><tr><td style="padding:0 48px 16px" class="mobile-padding"><h1 style="margin:0;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:30px;font-weight:700;line-height:1.2;color:#000000;letter-spacing:-0.01em">Your beta access is ready.</h1></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 16px">Hey! Great news — Final Table is now available for beta testing on Android. You're one of the first people to get access.</p><p style="margin:0 0 16px">Follow the steps below to get started. It only takes a minute.</p><p style="margin:0"><strong style="color:#000">As a thank you</strong> — beta testers who use the app and share their feedback will get <strong style="color:#000">3 months of free access</strong> after public release.</p></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">How to install</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#4B5563" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">1</span></td><td style="padding:8px 0 8px 10px;vertical-align:top">Click on the link below</td></tr><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">2</span></td><td style="padding:8px 0 8px 10px;vertical-align:top"><strong style="color:#000">Accept the invitation</strong></td></tr><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">3</span></td><td style="padding:8px 0 8px 10px;vertical-align:top">Click on <strong style="color:#000">"download it on Google Play"</strong></td></tr><tr><td style="padding:8px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:22px;height:22px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:22px;font-size:12px;font-weight:700;color:#000">4</span></td><td style="padding:8px 0 8px 10px;vertical-align:top">Enjoy the experience!</td></tr></table></td></tr><tr><td style="padding:0 48px 32px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:12px;background-color:#A2F69A"><a href="https://play.google.com/apps/internaltest/4700568783471854875" target="_blank" style="display:inline-block;padding:14px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;font-weight:600;color:#000000;text-decoration:none;border-radius:12px;letter-spacing:-0.01em">Join the Android Beta &rarr;</a></td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0 0 16px">Please share your feedback by replying to this email. Any comment, bug report, or feature request is welcomed. We are trying to shape this experience with you.</p><p style="margin:0">If you encounter any issues with the installation process, please let us know and we will guide you through it.</p></td></tr><tr><td style="padding:0 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Thanks,<br><strong style="color:#000">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color:#FAFAFA;padding:28px 48px;border-top:1px solid #E5E7EB" class="mobile-padding"><p style="margin:0 0 6px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:15px;font-weight:600;color:#999;font-style:italic;line-height:1.4">Log a hand in three gestures.<br>Not three minutes.</p><p style="margin:16px 0 0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:13px;color:#999;line-height:1.6">&copy; 2026 Final Table &middot; <a href="https://finaltable.io" style="color:#999;text-decoration:underline">finaltable.io</a><br>Questions? <a href="mailto:contact@finaltable.io" style="color:#999;text-decoration:underline">contact@finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    id: '__daily_challenge__',
    name: 'Daily Challenge + Coaches',
    subject: 'Meet your new poker coaches 🃏 Daily Challenge is live',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Meet your new poker coaches</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style> @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap'); body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; } table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; } img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; } body { margin: 0; padding: 0; width: 100% !important; height: 100% !important; } a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; } @media only screen and (max-width: 620px) { .email-container { width: 100% !important; max-width: 100% !important; } .fluid { max-width: 100% !important; height: auto !important; } .stack-column { display: block !important; width: 100% !important; padding-bottom: 20px !important; } .mobile-padding { padding-left: 24px !important; padding-right: 24px !important; } } </style></head><body style="margin: 0; padding: 0; background-color: #F6F8F6; font-family: 'Inter', Arial, Helvetica, sans-serif;"><!-- Preheader (hidden text for inbox preview) --><div style="display: none; font-size: 1px; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden; mso-hide: all;"> Five hands a day. Three coaches with opinions. One global leaderboard. The new Daily Challenge is live. </div><!-- Outer wrapper --><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F6F8F6;"><tr><td style="padding: 40px 16px;"><!-- Email container --><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width: 680px; width: 100%; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.04);"><!-- Green accent bar --><tr><td style="background: linear-gradient(90deg, #A2F69A, #E0FF96); height: 4px; font-size: 0; line-height: 0;">&nbsp;</td></tr><!-- Logo --><tr><td style="padding: 40px 48px 24px;" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display: block; width: 90px; height: auto;"></td></tr><!-- Heading --><tr><td style="padding: 0 48px 8px;" class="mobile-padding"><h1 style="margin: 0; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 34px; font-weight: 700; color: #0c0c0e; line-height: 1.15; letter-spacing: -0.02em;"> Five hands a day. <em style="font-style: italic;">Three coaches with opinions.</em></h1></td></tr><!-- Intro copy --><tr><td style="padding: 12px 48px 8px;" class="mobile-padding"><p style="margin: 0; font-size: 16px; color: #444; line-height: 1.65;"> Meet the <strong>Daily Challenge</strong> — a fresh set of five real poker decisions, the same for every player, every day. Make your calls, and a coach breaks down each one, out loud, in their own voice. Build a streak. Climb the global leaderboard. Come back tomorrow for five more. </p></td></tr><!-- Coach section header --><tr><td style="padding: 28px 48px 4px;" class="mobile-padding"><p style="margin: 0; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">Pick your coach</p></td></tr><!-- Coaches row (stacks on mobile) --><tr><td style="padding: 16px 40px 8px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><!-- Duke --><td width="33.33%" valign="top" class="stack-column" style="text-align: center; padding: 0 8px;"><img src="https://finaltable.io/email/coach-duke.png" alt="Duke" width="96" height="96" style="display: block; margin: 0 auto 10px; width: 96px; height: 96px; border-radius: 50%; background-color: #F2F4F2;"><p style="margin: 0 0 2px; font-size: 16px; font-weight: 700; color: #0c0c0e;">Duke</p><p style="margin: 0; font-size: 13px; color: #7a7a7a; line-height: 1.5;">Old-school Vegas grinder. Blunt. Seen it all.</p></td><!-- Prof. Vega --><td width="33.33%" valign="top" class="stack-column" style="text-align: center; padding: 0 8px;"><img src="https://finaltable.io/email/coach-vega.png" alt="Prof. Vega" width="96" height="96" style="display: block; margin: 0 auto 10px; width: 96px; height: 96px; border-radius: 50%; background-color: #F2F4F2;"><p style="margin: 0 0 2px; font-size: 16px; font-weight: 700; color: #0c0c0e;">Prof. Vega</p><p style="margin: 0; font-size: 13px; color: #7a7a7a; line-height: 1.5;">Dry GTO theorist. Pure equilibrium, no mercy.</p></td><!-- Nova --><td width="33.33%" valign="top" class="stack-column" style="text-align: center; padding: 0 8px;"><img src="https://finaltable.io/email/coach-nova.png" alt="Nova" width="96" height="96" style="display: block; margin: 0 auto 10px; width: 96px; height: 96px; border-radius: 50%; background-color: #F2F4F2;"><p style="margin: 0 0 2px; font-size: 16px; font-weight: 700; color: #0c0c0e;">Nova</p><p style="margin: 0; font-size: 13px; color: #7a7a7a; line-height: 1.5;">High-energy hype coach. Celebrates every good fold.</p></td></tr></table></td></tr><!-- Coach note --><tr><td style="padding: 8px 48px 4px;" class="mobile-padding"><p style="margin: 0; font-size: 14px; color: #666; line-height: 1.6; text-align: center;"> Same spots, three personalities — and each one adapts to how you actually play. </p></td></tr><!-- Divider --><tr><td style="padding: 24px 48px 0;" class="mobile-padding"><div style="height: 1px; background-color: #ECEEEC; font-size: 0; line-height: 0;">&nbsp;</div></td></tr><!-- How it works --><tr><td style="padding: 28px 48px 8px;" class="mobile-padding"><p style="margin: 0 0 16px; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">How it works</p><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🃏 Five decisions, graded instantly</strong> — the exact same hands for everyone, so it's a fair fight every single day. </p></td></tr><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🎙️ Your coach talks you through it</strong> — a real spoken breakdown of every call, plus the GTO range behind it. </p></td></tr><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🔥 Build a streak</strong> — come back daily and keep it alive. Miss a day and it resets, so don't. </p></td></tr><tr><td style="padding: 0 0 4px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🏆 Climb the global leaderboard</strong> — longest streak, today's best score, all-time greats. See where you really stand. </p></td></tr></table></td></tr><!-- CTA / store buttons --><tr><td style="padding: 24px 48px 8px;" class="mobile-padding"><p style="margin: 0 0 16px; font-size: 16px; color: #444; line-height: 1.6;"> Today's five are waiting. Open the app and take your shot. </p><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td><a href="https://play.google.com/store/apps/details?id=com.finaltable.app" target="_blank" style="display: inline-block; text-decoration: none;"><img src="https://finaltable.io/email/google-play-badge.png" alt="Get it on Google Play" width="162" height="48" style="display: block; width: 162px; height: 48px; border: 0;"></a></td><td style="width: 14px; font-size: 0;">&nbsp;</td><td><a href="https://apps.apple.com/gb/app/final-table-poker-tracker/id6760188970" target="_blank" style="display: inline-block; text-decoration: none;"><img src="https://finaltable.io/email/app-store-badge.png" alt="Download on the App Store" width="144" height="48" style="display: block; width: 144px; height: 48px; border: 0;"></a></td></tr></table></td></tr><!-- Discord nudge --><tr><td style="padding: 24px 48px 36px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F7F8FD; border: 1px solid #E4E7F8; border-radius: 12px;"><tr><td style="padding: 18px 20px;"><p style="margin: 0; font-size: 14px; color: #444; line-height: 1.6;"><strong style="color: #5865F2;">Got a favourite coach?</strong> Tell us in the Discord — and help shape the next one. <a href="https://discord.gg/nn4yxh74b" target="_blank" style="color: #5865F2; font-weight: 600; text-decoration: none;">Join the Discord &rarr;</a></p></td></tr></table></td></tr><!-- Sign-off --><tr><td style="padding: 8px 48px 32px; font-family: 'Inter', Arial, Helvetica, sans-serif; font-size: 16px; line-height: 1.65; color: #4B5563;" class="mobile-padding"><p style="margin: 0;">See you on the leaderboard,<br><strong style="color: #000;">Magsud &amp; Tural</strong></p></td></tr><!-- Footer --><tr><td style="background-color: #FAFAFA; padding: 28px 48px; border-top: 1px solid #E5E7EB;" class="mobile-padding"><p style="margin: 0 0 6px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 15px; font-weight: 600; color: #999; font-style: italic; line-height: 1.4;"> Five hands a day.<br>Chase better decisions. </p><p style="margin: 16px 0 0; font-family: 'Inter', Arial, Helvetica, sans-serif; font-size: 13px; color: #999; line-height: 1.6;"> You're receiving this because you have a Final Table account.<br> Final Table &middot; <a href="https://finaltable.io" target="_blank" style="color: #999; text-decoration: underline;">finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    // Screenshots served from public/email/dashboard/*.png — deploy before sending.
    id: '__web_dashboard__',
    name: 'Web Dashboard Launch',
    subject: 'Your poker data, on the big screen: the Final Table web dashboard',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>Your Final Table web dashboard</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style>@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap');body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none}body{margin:0;padding:0;width:100%!important;height:100%!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}@media only screen and (max-width:620px){.email-container{width:100%!important;max-width:100%!important}.stack-column{display:block!important;width:100%!important;padding-bottom:20px!important}.mobile-padding{padding-left:24px!important;padding-right:24px!important}}</style></head><body style="margin:0;padding:0;background-color:#F6F8F6;font-family:'Inter',Arial,Helvetica,sans-serif"><div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all">Sessions, stack charts, hand replays, Leak Detector and exports. Included in your plan.</div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color:#F6F8F6"><tr><td style="padding:40px 16px"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width:680px;width:100%;background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.04)"><tr><td style="background:linear-gradient(90deg,#A2F69A,#E0FF96);height:4px;font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:40px 48px 24px" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display:block;width:90px;height:auto"></td></tr><tr><td style="padding:0 48px 16px" class="mobile-padding"><h1 style="margin:0;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:30px;font-weight:700;line-height:1.2;color:#000000;letter-spacing:-0.01em">Your poker data,<br>on the big screen.</h1></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Hey! Every session and hand you log in the app is now on the web too. Open the <strong style="color:#000">Final Table dashboard</strong> on your laptop or phone and review your game with room to breathe.</p></td></tr><tr><td style="padding:0 48px 24px;text-align:center" class="mobile-padding"><a href="https://www.finaltable.io/app" target="_blank" style="text-decoration:none"><img src="https://finaltable.io/email/dashboard/overview.png" alt="Final Table web dashboard Overview with quick stats and recent sessions" width="584" style="display:block;margin:0 auto;width:584px;max-width:100%;height:auto;border-radius:12px;border:1px solid #E5E7EB"></a></td></tr><tr><td style="padding:0 48px 32px;text-align:center" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center"><tr><td style="border-radius:60px;background-color:#000000"><!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="https://www.finaltable.io/app" style="height:50px;v-text-anchor:middle;width:260px" arcsize="50%" fillcolor="#000000" stroke="f"><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:600">Open your dashboard</center></v:roundrect><![endif]--><!--[if !mso]><!--><a href="https://www.finaltable.io/app" target="_blank" style="display:inline-block;padding:15px 36px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:60px;background-color:#000000">Open your dashboard &rarr;</a><!--<![endif]--></td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">See every swing</p></td></tr><tr><td style="padding:0 48px 20px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Open a session to see your stack over time. Hover any point on the chart to see that hand's hole cards and your position, then click to replay it.</p></td></tr><tr><td style="padding:0 48px 28px;text-align:center" class="mobile-padding"><img src="https://finaltable.io/email/dashboard/stack-chart.png" alt="Session stack chart with a hover card showing the hand's hole cards and position" width="584" style="display:block;margin:0 auto;width:584px;max-width:100%;height:auto;border-radius:12px;border:1px solid #E5E7EB"></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">Replay any hand</p></td></tr><tr><td style="padding:0 48px 20px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Step through the hand on a full table, street by street. Switch amounts between chips and big blinds, jump to the previous or next hand, and copy the PokerStars hand history in one click.</p></td></tr><tr><td style="padding:0 48px 28px;text-align:center" class="mobile-padding"><img src="https://finaltable.io/email/dashboard/hand-replay.png" alt="Hand replay on a poker table with the action log grouped by street and amounts in big blinds" width="584" style="display:block;margin:0 auto;width:584px;max-width:100%;height:auto;border-radius:12px;border:1px solid #E5E7EB"></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">Find your leaks</p></td></tr><tr><td style="padding:0 48px 20px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0"><strong style="color:#000">Statistics</strong>, <strong style="color:#000">Leak Detector</strong> and the <strong style="color:#000">Range Grid</strong> are all here. Filter your stats by date and game type, see which leak to fix first, and click any cell in your range to see the hands behind it.</p></td></tr><tr><td style="padding:0 40px 28px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td width="50%" valign="top" class="stack-column" style="text-align:center;padding:0 8px"><img src="https://finaltable.io/email/dashboard/leak-detector.png" alt="Leak Detector showing the leak to fix first against its healthy band" width="280" style="display:block;margin:0 auto;width:280px;max-width:100%;height:auto;border-radius:12px;border:1px solid #E5E7EB"></td><td width="50%" valign="top" class="stack-column" style="text-align:center;padding:0 8px"><img src="https://finaltable.io/email/dashboard/range-grid.png" alt="Preflop Range Grid built from logged hands" width="280" style="display:block;margin:0 auto;width:280px;max-width:100%;height:auto;border-radius:12px;border:1px solid #E5E7EB"></td></tr></table></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">Take your hands anywhere</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#4B5563" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Export</strong>: one hand, one session or a date range as PokerStars hand history, CSV, Open Hand History, PHH or a solver spot summary. Your plan's monthly export limits apply.</td></tr><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Works with your tools</strong>: import into GTO Wizard, PokerTracker 4, Hold'em Manager 3, Hand2Note and more.</td></tr><tr><td style="padding:10px 0;vertical-align:top;width:28px"><span style="display:inline-block;width:20px;height:20px;background-color:#A2F69A;border-radius:50%;text-align:center;line-height:20px;font-size:11px;font-weight:700;color:#000">&#10003;</span></td><td style="padding:10px 0 10px 8px;vertical-align:top;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#4B5563"><strong style="color:#000">Desktop and phone</strong>: the same dashboard in any browser, always in sync with the app.</td></tr></table></td></tr><tr><td style="padding:0 48px 28px;text-align:center" class="mobile-padding"><img src="https://finaltable.io/email/dashboard/mobile.png" alt="The Final Table dashboard on a phone" width="260" style="display:block;margin:0 auto;width:260px;max-width:100%;height:auto;border-radius:16px;border:1px solid #E5E7EB"></td></tr><tr><td style="padding:0 48px" class="mobile-padding"><div style="border-top:1px solid #E5E7EB;margin:0"></div></td></tr><tr><td style="padding:24px 48px 8px" class="mobile-padding"><p style="margin:0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:14px;font-weight:600;color:#000000;text-transform:uppercase;letter-spacing:0.06em">Already in your plan</p></td></tr><tr><td style="padding:0 48px 24px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">The web dashboard is included with Pro, Elite and Club at no extra cost. Sign in with the same account you use in the app: email and password, or Google.</p></td></tr><tr><td style="padding:0 48px 32px" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td style="border-radius:60px;background-color:#000000"><!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="https://www.finaltable.io/app" style="height:50px;v-text-anchor:middle;width:260px" arcsize="50%" fillcolor="#000000" stroke="f"><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:600">Open your dashboard</center></v:roundrect><![endif]--><!--[if !mso]><!--><a href="https://www.finaltable.io/app" target="_blank" style="display:inline-block;padding:15px 36px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:60px;background-color:#000000">Open your dashboard &rarr;</a><!--<![endif]--></td></tr></table></td></tr><tr><td style="padding:0 48px 8px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Tried it? Hit reply and tell us what you want to see next. We read every message.</p></td></tr><tr><td style="padding:8px 48px 32px;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:#4B5563" class="mobile-padding"><p style="margin:0">Good luck out there,<br><strong style="color:#000">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color:#FAFAFA;padding:28px 48px;border-top:1px solid #E5E7EB" class="mobile-padding"><p style="margin:0 0 6px;font-family:'Playfair Display',Georgia,'Times New Roman',serif;font-size:15px;font-weight:600;color:#999;font-style:italic;line-height:1.4">Log a hand in three gestures.<br>Not three minutes.</p><p style="margin:16px 0 0;font-family:'Inter',Arial,Helvetica,sans-serif;font-size:13px;color:#999;line-height:1.6">&copy; 2026 Final Table &middot; <a href="https://finaltable.io" style="color:#999;text-decoration:underline">finaltable.io</a><br>Questions? <a href="mailto:contact@finaltable.io" style="color:#999;text-decoration:underline">contact@finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    id: '__whats_new_blinds_challenge__',
    name: "What's New: Dead Button + Daily Challenge",
    subject: 'Blinds that move like a real table (and a smarter Daily Challenge)',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>What's new in Final Table</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style> @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap'); body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; } table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; } img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; } body { margin: 0; padding: 0; width: 100% !important; height: 100% !important; } a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; } @media only screen and (max-width: 620px) { .email-container { width: 100% !important; max-width: 100% !important; } .fluid { max-width: 100% !important; height: auto !important; } .stack-column { display: block !important; width: 100% !important; padding-bottom: 20px !important; } .mobile-padding { padding-left: 24px !important; padding-right: 24px !important; } } </style></head><body style="margin: 0; padding: 0; background-color: #F6F8F6; font-family: 'Inter', Arial, Helvetica, sans-serif;"><div style="display: none; font-size: 1px; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden; mso-hide: all;"> Dead button, dead small blind, and Daily Challenge hands you play all the way to the river. Update Final Table to get them. </div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F6F8F6;"><tr><td style="padding: 40px 16px;"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width: 680px; width: 100%; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.04);"><tr><td style="background: linear-gradient(90deg, #A2F69A, #E0FF96); height: 4px; font-size: 0; line-height: 0;">&nbsp;</td></tr><tr><td style="padding: 40px 48px 24px;" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display: block; width: 90px; height: auto;"></td></tr><tr><td style="padding: 0 48px 8px;" class="mobile-padding"><h1 style="margin: 0; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 34px; font-weight: 700; color: #0c0c0e; line-height: 1.15; letter-spacing: -0.02em;"> Your table just got <em style="font-style: italic;">more real.</em></h1></td></tr><tr><td style="padding: 12px 48px 8px;" class="mobile-padding"><p style="margin: 0; font-size: 16px; color: #444; line-height: 1.65;"> We've shipped a run of updates over the last few weeks. Two of them change how you log and how you train, every day. Here's what's new, and why it's worth updating before your next session. </p></td></tr><tr><td style="padding: 28px 48px 4px;" class="mobile-padding"><p style="margin: 0; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">Hand logging</p></td></tr><tr><td style="padding: 8px 48px 4px;" class="mobile-padding"><h2 style="margin: 0 0 10px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: 700; color: #0c0c0e; line-height: 1.25;"> Blinds that follow the real rules </h2><p style="margin: 0 0 16px; font-size: 15px; color: #444; line-height: 1.65;"> Someone busts in the big blind. What happens next hand? Before, Final Table just slid the blinds to the next player. Now it follows <strong>TDA Rule 34</strong>, the same rule tournament directors use, in cash games and tournaments. </p><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🔘 Dead button</strong> — if the player due the button has left, the button sits on the empty seat for a hand. Just like a real dealer would do it. </p></td></tr><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🪑 Dead small blind</strong> — if the small blind seat is empty, nobody posts it. Only the big blind (and the ante) go in. </p></td></tr><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🎯 Nobody pays twice</strong> — no player gets the big blind two hands in a row, and heads-up play is handled correctly. </p></td></tr><tr><td style="padding: 0 0 4px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">📊 Stats and exports you can trust</strong> — positions, your stats by position and your PokerStars-format hand histories all use the true blind seats. </p></td></tr></table><p style="margin: 12px 0 0; font-size: 14px; color: #7a7a7a; line-height: 1.6;"> You don't need to set anything. Hands you logged before keep working as they were. </p></td></tr><tr><td style="padding: 28px 48px 0;" class="mobile-padding"><div style="height: 1px; background-color: #ECEEEC; font-size: 0; line-height: 0;">&nbsp;</div></td></tr><tr><td style="padding: 28px 48px 4px;" class="mobile-padding"><p style="margin: 0; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">Daily Challenge</p></td></tr><tr><td style="padding: 8px 48px 4px;" class="mobile-padding"><h2 style="margin: 0 0 10px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: 700; color: #0c0c0e; line-height: 1.25;"> Real hands, played to the river </h2><p style="margin: 0 0 16px; font-size: 15px; color: #444; line-height: 1.65;"> The Daily Challenge is no longer just preflop. On challenge days you play whole hands, street by street, taken from real solver game trees. </p><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🌳 Your choices change the hand</strong> — take any action you like. The villain answers the way the solver would, so the hand goes wherever your line takes it. Every decision is graded against the solver. </p></td></tr><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🗣️ Your coach reads the board with you</strong> — before each decision, your coach reacts to the villain's move and the new card. After it, they explain the line in a way that fits your level, from beginner to advanced, based on how you actually play. </p></td></tr><tr><td style="padding: 0 0 14px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🎯 An accuracy score that means something</strong> — each hand gets an accuracy score, and big-pot decisions count for more. Just like at the real table. </p></td></tr><tr><td style="padding: 0 0 4px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">📅 Missed a day? Replay it</strong> — open <em>Past challenges</em> and play any earlier day for practice. Replays never touch your streak or the leaderboard. Pro gets the last 15 days. Elite and Club get every challenge. </p></td></tr></table></td></tr><tr><td style="padding: 20px 40px 4px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td width="33.33%" valign="top" style="text-align: center; padding: 0 8px;"><img src="https://finaltable.io/email/coach-duke.png" alt="Duke" width="72" height="72" style="display: block; margin: 0 auto 8px; width: 72px; height: 72px; border-radius: 50%; background-color: #F2F4F2;"><p style="margin: 0; font-size: 14px; font-weight: 700; color: #0c0c0e;">Duke</p></td><td width="33.33%" valign="top" style="text-align: center; padding: 0 8px;"><img src="https://finaltable.io/email/coach-vega.png" alt="Prof. Vega" width="72" height="72" style="display: block; margin: 0 auto 8px; width: 72px; height: 72px; border-radius: 50%; background-color: #F2F4F2;"><p style="margin: 0; font-size: 14px; font-weight: 700; color: #0c0c0e;">Prof. Vega</p></td><td width="33.33%" valign="top" style="text-align: center; padding: 0 8px;"><img src="https://finaltable.io/email/coach-nova.png" alt="Nova" width="72" height="72" style="display: block; margin: 0 auto 8px; width: 72px; height: 72px; border-radius: 50%; background-color: #F2F4F2;"><p style="margin: 0; font-size: 14px; font-weight: 700; color: #0c0c0e;">Nova</p></td></tr></table><p style="margin: 12px 0 0; font-size: 14px; color: #666; line-height: 1.6; text-align: center;"> Same hands for everyone. Three very different opinions. </p></td></tr><tr><td style="padding: 28px 48px 0;" class="mobile-padding"><div style="height: 1px; background-color: #ECEEEC; font-size: 0; line-height: 0;">&nbsp;</div></td></tr><tr><td style="padding: 28px 48px 4px;" class="mobile-padding"><p style="margin: 0 0 14px; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">Also in this update</p><p style="margin: 0 0 10px; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🔔 iPhone notifications fixed</strong> — streak reminders now reach iPhones, so a busy day doesn't cost you your streak. </p><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">🛠️ Plus a stack of smaller fixes</strong> — cleaner coach explanations and smoother play on challenge days. </p></td></tr><tr><td style="padding: 28px 48px 8px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F3FBF1; border: 1px solid #DDF2D8; border-radius: 12px;"><tr><td style="padding: 22px 24px;"><p style="margin: 0 0 6px; font-size: 18px; font-weight: 700; color: #0c0c0e; line-height: 1.4;"> Update now to get it all </p><p style="margin: 0 0 18px; font-size: 15px; color: #444; line-height: 1.6;"> Older versions still use the old blind rotation and the old challenge, so update before your next session. It takes less than a minute. </p><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td><a href="https://play.google.com/store/apps/details?id=com.finaltable.app" target="_blank" style="display: inline-block; text-decoration: none;"><img src="https://finaltable.io/email/google-play-badge.png" alt="Get it on Google Play" width="162" height="48" style="display: block; width: 162px; height: 48px; border: 0;"></a></td><td style="width: 14px; font-size: 0;">&nbsp;</td><td><a href="https://apps.apple.com/gb/app/final-table-poker-tracker/id6760188970" target="_blank" style="display: inline-block; text-decoration: none;"><img src="https://finaltable.io/email/app-store-badge.png" alt="Download on the App Store" width="144" height="48" style="display: block; width: 144px; height: 48px; border: 0;"></a></td></tr></table></td></tr></table></td></tr><tr><td style="padding: 20px 48px 32px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F7F8FD; border: 1px solid #E4E7F8; border-radius: 12px;"><tr><td style="padding: 18px 20px;"><p style="margin: 0; font-size: 14px; color: #444; line-height: 1.6;"><strong style="color: #5865F2;">Had a weird blind spot at your table?</strong> Tell us in the Discord. Real hands make the app better. <a href="https://discord.gg/nn4yxh74b" target="_blank" style="color: #5865F2; font-weight: 600; text-decoration: none;">Join the Discord &rarr;</a></p></td></tr></table></td></tr><tr><td style="padding: 8px 48px 32px; font-family: 'Inter', Arial, Helvetica, sans-serif; font-size: 16px; line-height: 1.65; color: #4B5563;" class="mobile-padding"><p style="margin: 0;">See you at the table,<br><strong style="color: #000;">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color: #FAFAFA; padding: 28px 48px; border-top: 1px solid #E5E7EB;" class="mobile-padding"><p style="margin: 0 0 6px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 15px; font-weight: 600; color: #999; font-style: italic; line-height: 1.4;"> Log every hand.<br>Chase better decisions. </p><p style="margin: 16px 0 0; font-family: 'Inter', Arial, Helvetica, sans-serif; font-size: 13px; color: #999; line-height: 1.6;"> You're receiving this because you have a Final Table account.<br> Final Table &middot; <a href="https://finaltable.io" target="_blank" style="color: #999; text-decoration: underline;">finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
  {
    id: '__whats_new_log_a_hand__',
    name: "What's New: Log a Hand",
    subject: 'Log a single hand in seconds',
    body: `<!DOCTYPE html><html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><title>What's new in Final Table</title><!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]--><style> @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Inter:wght@400;500;600&display=swap'); body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; } table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; } img { -ms-interpolation-mode: bicubic; border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; } body { margin: 0; padding: 0; width: 100% !important; height: 100% !important; } a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; } @media only screen and (max-width: 620px) { .email-container { width: 100% !important; max-width: 100% !important; } .fluid { max-width: 100% !important; height: auto !important; } .stack-column { display: block !important; width: 100% !important; padding-bottom: 20px !important; } .mobile-padding { padding-left: 24px !important; padding-right: 24px !important; } } </style></head><body style="margin: 0; padding: 0; background-color: #F6F8F6; font-family: 'Inter', Arial, Helvetica, sans-serif;"><div style="display: none; font-size: 1px; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden; mso-hide: all;"> No session needed. Open, log, done. Save the hero call, the cooler or the spot you want to review. </div><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F6F8F6;"><tr><td style="padding: 40px 16px;"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="680" align="center" class="email-container" style="max-width: 680px; width: 100%; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.04);"><tr><td style="background: linear-gradient(90deg, #A2F69A, #E0FF96); height: 4px; font-size: 0; line-height: 0;">&nbsp;</td></tr><tr><td style="padding: 40px 48px 24px;" class="mobile-padding"><img src="https://finaltable.io/logo.png" alt="Final Table" width="90" style="display: block; width: 90px; height: auto;"></td></tr><tr><td style="padding: 0 48px 8px;" class="mobile-padding"><h1 style="margin: 0; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 34px; font-weight: 700; color: #0c0c0e; line-height: 1.15; letter-spacing: -0.02em;"> Log a single hand, <em style="font-style: italic;">in seconds.</em></h1></td></tr><tr><td style="padding: 12px 48px 8px;" class="mobile-padding"><p style="margin: 0; font-size: 16px; color: #444; line-height: 1.65;"> Sometimes you don't want to track a whole session. You just want to save that one hand: the hero call, the cooler, the spot you want to review later. Now you can. Open the app, log the hand, done. </p></td></tr><tr><td style="padding: 28px 48px 4px;" class="mobile-padding"><p style="margin: 0; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">Step 1</p></td></tr><tr><td style="padding: 8px 48px 12px;" class="mobile-padding"><h2 style="margin: 0 0 10px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: 700; color: #0c0c0e; line-height: 1.25;"> Tap + and pick &ldquo;Log a hand&rdquo; </h2><p style="margin: 0 0 0; font-size: 15px; color: #444; line-height: 1.65;"> It&rsquo;s the new card on the + sheet. No session to start, no buy-in to enter. Setup is quick, the hand is grouped for you, and it is not counted in your stats. </p></td></tr><tr><td style="padding: 8px 48px 4px;" class="mobile-padding" align="center"><img src="https://finaltable.io/email/single-hand/1-choose-mode.jpg" alt="The + sheet with the new Log a hand card" width="250" style="display: block; margin: 0 auto; width: 250px; max-width: 100%; height: auto; border-radius: 22px; border: 1px solid #E5E7EB;"></td></tr><tr><td style="padding: 28px 48px 0;" class="mobile-padding"><div style="height: 1px; background-color: #ECEEEC; font-size: 0; line-height: 0;">&nbsp;</div></td></tr><tr><td style="padding: 28px 48px 4px;" class="mobile-padding"><p style="margin: 0; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">Step 2</p></td></tr><tr><td style="padding: 8px 48px 12px;" class="mobile-padding"><h2 style="margin: 0 0 10px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: 700; color: #0c0c0e; line-height: 1.25;"> Set the table in a few flicks </h2><p style="margin: 0 0 14px; font-size: 15px; color: #444; line-height: 1.65;"> Pick game type, blinds, number of players and your position on simple scroll wheels. The app remembers your last setup, and you can type custom blinds if yours are unusual. </p><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%"><tr><td style="padding: 0 0 12px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">Your stack</strong> &mdash; enter it in $ or chips, or switch to big blinds. </p></td></tr><tr><td style="padding: 0 0 12px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">Stacks around the table</strong> &mdash; choose <em>Same</em> (everyone has your stack), <em>Near</em> (about &plusmn;10%) or <em>Similar</em> (about &plusmn;25%). </p></td></tr><tr><td style="padding: 0 0 4px;"><p style="margin: 0; font-size: 15px; color: #333; line-height: 1.6;"><strong style="color: #0c0c0e;">Your cards</strong> &mdash; optional. Add them now or fill them in as you play. </p></td></tr></table></td></tr><tr><td style="padding: 8px 48px 4px;" class="mobile-padding" align="center"><img src="https://finaltable.io/email/single-hand/2-setup.jpg" alt="The Log a hand setup sheet with scroll wheels for blinds, players and position" width="250" style="display: block; margin: 0 auto; width: 250px; max-width: 100%; height: auto; border-radius: 22px; border: 1px solid #E5E7EB;"></td></tr><tr><td style="padding: 28px 48px 0;" class="mobile-padding"><div style="height: 1px; background-color: #ECEEEC; font-size: 0; line-height: 0;">&nbsp;</div></td></tr><tr><td style="padding: 28px 48px 4px;" class="mobile-padding"><p style="margin: 0; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">Step 3</p></td></tr><tr><td style="padding: 8px 48px 12px;" class="mobile-padding"><h2 style="margin: 0 0 10px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: 700; color: #0c0c0e; line-height: 1.25;"> Play the hand out </h2><p style="margin: 0 0 14px; font-size: 15px; color: #444; line-height: 1.65;"> You get the same logger you already know. Your nickname sits on your seat, and the other players are named by position. </p><p style="margin: 0 0 0; font-size: 15px; color: #444; line-height: 1.65;"> Played against someone from your opponent list? Rename a villain to that opponent and the hand is saved to their profile too. </p></td></tr><tr><td style="padding: 8px 48px 4px;" class="mobile-padding" align="center"><img src="https://finaltable.io/email/single-hand/3-table.jpg" alt="The hand table with a banner saying Single hand, not counted in stats" width="250" style="display: block; margin: 0 auto; width: 250px; max-width: 100%; height: auto; border-radius: 22px; border: 1px solid #E5E7EB;"></td></tr><tr><td style="padding: 28px 48px 0;" class="mobile-padding"><div style="height: 1px; background-color: #ECEEEC; font-size: 0; line-height: 0;">&nbsp;</div></td></tr><tr><td style="padding: 28px 48px 4px;" class="mobile-padding"><p style="margin: 0; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">Step 4</p></td></tr><tr><td style="padding: 8px 48px 12px;" class="mobile-padding"><h2 style="margin: 0 0 10px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: 700; color: #0c0c0e; line-height: 1.25;"> Save it, note it, tag it </h2><p style="margin: 0 0 14px; font-size: 15px; color: #444; line-height: 1.65;"> When the hand ends you get a quick save sheet. Star the hand, add a note, and tag it: Bluff, Hero call, Bad beat, Big pot or Review. </p><p style="margin: 0 0 0; font-size: 15px; color: #444; line-height: 1.65;"> From there you can open <strong>View hand</strong> for AI analysis, sharing and replay, or tap <strong>Log another</strong> and keep going. </p></td></tr><tr><td style="padding: 8px 48px 4px;" class="mobile-padding" align="center"><img src="https://finaltable.io/email/single-hand/4-saved.jpg" alt="The Hand saved sheet with star, note, tags and View hand, Log another, Done buttons" width="250" style="display: block; margin: 0 auto; width: 250px; max-width: 100%; height: auto; border-radius: 22px; border: 1px solid #E5E7EB;"></td></tr><tr><td style="padding: 28px 48px 0;" class="mobile-padding"><div style="height: 1px; background-color: #ECEEEC; font-size: 0; line-height: 0;">&nbsp;</div></td></tr><tr><td style="padding: 28px 48px 4px;" class="mobile-padding"><p style="margin: 0; font-size: 13px; font-weight: 600; color: #7aa874; letter-spacing: 0.08em; text-transform: uppercase;">Where they go</p></td></tr><tr><td style="padding: 8px 48px 12px;" class="mobile-padding"><h2 style="margin: 0 0 10px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 24px; font-weight: 700; color: #0c0c0e; line-height: 1.25;"> Your hands, grouped for you </h2><p style="margin: 0 0 0; font-size: 15px; color: #444; line-height: 1.65;"> Hands logged within about 12 hours at the same game and blinds are grouped together automatically. You will find them in Session History with a green <strong>Hands</strong> badge. Tap one to open the hands inside. </p></td></tr><tr><td style="padding: 8px 48px 4px;" class="mobile-padding" align="center"><img src="https://finaltable.io/email/single-hand/5-history.jpg" alt="Session History showing a hand group with a Hands badge" width="250" style="display: block; margin: 0 auto; width: 250px; max-width: 100%; height: auto; border-radius: 22px; border: 1px solid #E5E7EB;"></td></tr><tr><td style="padding: 24px 48px 8px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F7F8F7; border: 1px solid #E5E7EB; border-radius: 12px;"><tr><td style="padding: 18px 20px;"><p style="margin: 0 0 6px; font-size: 15px; font-weight: 700; color: #0c0c0e; line-height: 1.4;">Why aren&rsquo;t these in my stats?</p><p style="margin: 0; font-size: 14px; color: #444; line-height: 1.6;"> Single hands are hand-picked, so they would skew your VPIP, PFR and Leak Detector. That is why they never touch your stats or bankroll. For full stats, log a full session. </p></td></tr></table></td></tr><tr><td style="padding: 28px 48px 8px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F3FBF1; border: 1px solid #DDF2D8; border-radius: 12px;"><tr><td style="padding: 22px 24px;"><p style="margin: 0 0 6px; font-size: 18px; font-weight: 700; color: #0c0c0e; line-height: 1.4;"> Update to get Log a hand </p><p style="margin: 0 0 18px; font-size: 15px; color: #444; line-height: 1.6;"> Log a hand is available in version 2.2.0. Update the app and it is on your + sheet. It takes less than a minute. </p><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td><a href="https://play.google.com/store/apps/details?id=com.finaltable.app" target="_blank" style="display: inline-block; text-decoration: none;"><img src="https://finaltable.io/email/google-play-badge.png" alt="Get it on Google Play" width="162" height="48" style="display: block; width: 162px; height: 48px; border: 0;"></a></td><td style="width: 14px; font-size: 0;">&nbsp;</td><td><a href="https://apps.apple.com/gb/app/final-table-poker-tracker/id6760188970" target="_blank" style="display: inline-block; text-decoration: none;"><img src="https://finaltable.io/email/app-store-badge.png" alt="Download on the App Store" width="144" height="48" style="display: block; width: 144px; height: 48px; border: 0;"></a></td></tr></table></td></tr></table></td></tr><tr><td style="padding: 20px 48px 32px;" class="mobile-padding"><table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="background-color: #F7F8FD; border: 1px solid #E4E7F8; border-radius: 12px;"><tr><td style="padding: 18px 20px;"><p style="margin: 0; font-size: 14px; color: #444; line-height: 1.6;"><strong style="color: #5865F2;">Got a hand you can&rsquo;t stop thinking about?</strong> Share it in the Discord. Real hands make the app better. <a href="https://discord.gg/nn4yxh74b" target="_blank" style="color: #5865F2; font-weight: 600; text-decoration: none;">Join the Discord &rarr;</a></p></td></tr></table></td></tr><tr><td style="padding: 8px 48px 32px; font-family: 'Inter', Arial, Helvetica, sans-serif; font-size: 16px; line-height: 1.65; color: #4B5563;" class="mobile-padding"><p style="margin: 0;">See you at the table,<br><strong style="color: #000;">Magsud &amp; Tural</strong></p></td></tr><tr><td style="background-color: #FAFAFA; padding: 28px 48px; border-top: 1px solid #E5E7EB;" class="mobile-padding"><p style="margin: 0 0 6px; font-family: 'Playfair Display', Georgia, 'Times New Roman', serif; font-size: 15px; font-weight: 600; color: #999; font-style: italic; line-height: 1.4;"> Log every hand.<br>Chase better decisions. </p><p style="margin: 16px 0 0; font-family: 'Inter', Arial, Helvetica, sans-serif; font-size: 13px; color: #999; line-height: 1.6;"> You're receiving this because you have a Final Table account.<br> Final Table &middot; <a href="https://finaltable.io" target="_blank" style="color: #999; text-decoration: underline;">finaltable.io</a></p></td></tr></table></td></tr></table></body></html>`,
    builtin: true,
  },
]

function EmailTab({ onToast }) {
  const [subTab, setSubTab] = useState('compose')
  const [waitlistData, setWaitlistData] = useState([])
  const [templates, setTemplates] = useState([])
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(true)

  // Compose state
  const [platformFilter, setPlatformFilter] = useState('')
  const [userStatusFilter, setUserStatusFilter] = useState('')
  const [recipientSearch, setRecipientSearch] = useState('')
  const [selected, setSelected] = useState(new Set())
  const [sendMode, setSendMode] = useState('html') // 'html' | 'template'
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [resendTemplateId, setResendTemplateId] = useState('')
  const [resendTemplates, setResendTemplates] = useState([])
  const [loadingResendTemplates, setLoadingResendTemplates] = useState(false)
  const [templateVars, setTemplateVars] = useState('')
  const [sending, setSending] = useState(false)
  const [sendProgress, setSendProgress] = useState(null)
  const [confirmSend, setConfirmSend] = useState(false)

  // Template editing
  const [editingTemplate, setEditingTemplate] = useState(null)
  const [deletingTemplate, setDeletingTemplate] = useState(null)

  // History expand
  const [expandedLog, setExpandedLog] = useState(null)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    try {
      const [w, t, l, users] = await Promise.all([getWaitlistUsers(), getEmailTemplates(), getEmailLogs(), getAppUsers()])
      const userEmails = new Set(users.map(u => (u.email || '').toLowerCase()))
      const waitlistEmails = new Set(w.map(e => (e.email || '').toLowerCase()))
      // Build a lookup of app user displayName by email for backfilling
      const userNameByEmail = {}
      users.forEach(u => { if (u.email && u.displayName) userNameByEmail[u.email.toLowerCase()] = u.displayName })
      // Merge app users who never joined the waitlist as synthetic entries
      const appOnlyUsers = users
        .filter(u => u.email && !waitlistEmails.has(u.email.toLowerCase()))
        .map(u => ({
          id: `appuser_${u.id}`,
          email: u.email,
          firstName: u.displayName ? u.displayName.split(' ')[0] : '',
          lastName: u.displayName ? u.displayName.split(' ').slice(1).join(' ') : '',
          platform: '',
          source: 'app',
          timestamp: u.createdAt,
          isUser: true,
        }))
      setWaitlistData([
        ...w.map(entry => {
          const isUser = userEmails.has((entry.email || '').toLowerCase())
          // Backfill name from app user if waitlist entry has no name
          if (isUser && !entry.firstName && !entry.lastName) {
            const dn = userNameByEmail[(entry.email || '').toLowerCase()]
            if (dn) {
              return { ...entry, isUser, firstName: dn.split(' ')[0], lastName: dn.split(' ').slice(1).join(' '), _nameFromApp: true }
            }
          }
          return { ...entry, isUser }
        }),
        ...appOnlyUsers,
      ])
      setTemplates(t)
      setLogs(l)
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { fetchAll() }, [fetchAll])

  const fetchResendTemplates = useCallback(async () => {
    setLoadingResendTemplates(true)
    try {
      const res = await fetch('/api/list-templates', await authInit())
      if (res.ok) {
        const json = await res.json()
        setResendTemplates(json.data || [])
      }
    } catch (err) { console.error(err) }
    finally { setLoadingResendTemplates(false) }
  }, [])

  useEffect(() => { if (sendMode === 'template' && resendTemplates.length === 0) fetchResendTemplates() }, [sendMode])

  // Filtered recipients
  const filteredRecipients = useMemo(() => {
    let items = [...waitlistData]
    if (platformFilter) {
      if (platformFilter === 'unspecified') items = items.filter(r => !r.platform)
      else items = items.filter(r => r.platform === platformFilter)
    }
    if (userStatusFilter) {
      if (userStatusFilter === 'active') items = items.filter(r => r.isUser)
      else if (userStatusFilter === 'not_user') items = items.filter(r => !r.isUser)
    }
    if (recipientSearch) {
      const q = recipientSearch.toLowerCase()
      items = items.filter(r =>
        (r.email || '').toLowerCase().includes(q) ||
        (r.firstName || '').toLowerCase().includes(q) ||
        (r.lastName || '').toLowerCase().includes(q) ||
        (`${r.firstName || ''} ${r.lastName || ''}`).toLowerCase().includes(q)
      )
    }
    return items
  }, [waitlistData, platformFilter, userStatusFilter, recipientSearch])

  const toggleRecipient = (id) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const toggleAllRecipients = () => setSelected(s => s.size === filteredRecipients.length ? new Set() : new Set(filteredRecipients.map(r => r.id)))

  // Send bulk email
  const handleSend = async () => {
    setConfirmSend(false)
    const recipients = waitlistData.filter(r => selected.has(r.id))
    if (!recipients.length) {
      onToast('Please select recipients', 'error')
      return
    }
    if (sendMode === 'html' && (!subject.trim() || !body.trim())) {
      onToast('Please fill in subject & body', 'error')
      return
    }
    if (sendMode === 'template' && !resendTemplateId.trim()) {
      onToast('Please enter a Resend template ID', 'error')
      return
    }

    // Parse template variables JSON
    let parsedVars = undefined
    if (sendMode === 'template' && templateVars.trim()) {
      try { parsedVars = JSON.parse(templateVars) } catch {
        onToast('Invalid JSON in template variables', 'error')
        return
      }
    }

    setSending(true)
    setSendProgress({ sent: 0, total: recipients.length, failed: [] })
    const failed = []
    for (let i = 0; i < recipients.length; i++) {
      const emailOpts = sendMode === 'template'
        ? { templateId: resendTemplateId.trim(), variables: parsedVars, subject: subject.trim() || undefined }
        : { subject, html: body.replace(/\n/g, '<br>') }
      try {
        await sendResendEmail(recipients[i].email, emailOpts)
      } catch (err) {
        failed.push({ email: recipients[i].email, error: err.message })
      }
      setSendProgress({ sent: i + 1, total: recipients.length, failed: [...failed] })
      if (i < recipients.length - 1) await new Promise(r => setTimeout(r, 100))
    }
    // Log the send
    try {
      await saveEmailLog({
        subject,
        body,
        recipientCount: recipients.length,
        recipientEmails: recipients.map(r => r.email),
        filters: { platform: platformFilter || 'all', userStatus: userStatusFilter || 'all', search: recipientSearch || '' },
        status: failed.length === 0 ? 'sent' : failed.length === recipients.length ? 'failed' : 'partial',
        failedEmails: failed.map(f => f.email),
      })
    } catch (err) { console.error('Failed to log email send:', err) }

    setSending(false)
    setSendProgress(null)
    if (failed.length === 0) {
      onToast(`Email sent to ${recipients.length} recipients`, 'success')
    } else {
      onToast(`Sent ${recipients.length - failed.length}/${recipients.length} — ${failed.length} failed`, 'error')
    }
    setSelected(new Set())
    // Refresh logs
    try { setLogs(await getEmailLogs()) } catch (err) { console.error(err) }
  }

  // Save as template
  const handleSaveTemplate = async () => {
    const name = prompt('Template name:')
    if (!name?.trim()) return
    try {
      await saveEmailTemplate({ name: name.trim(), subject, body })
      onToast('Template saved', 'success')
      setTemplates(await getEmailTemplates())
    } catch (err) {
      onToast('Failed to save template: ' + err.message, 'error')
    }
  }

  // Load template into compose
  const loadTemplate = (t) => {
    setSubject(t.subject || '')
    setBody(t.body || '')
    setSubTab('compose')
  }

  if (loading) return <div className="adm-loading">Loading email module...</div>

  return (
    <>
      <div className="adm-header">
        <h1 className="adm-page-title">Email</h1>
        <div className="adm-header-right">
          <button className="adm-refresh-btn" onClick={fetchAll} disabled={loading}>Refresh</button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="adm-email-subtabs">
        {[{ id: 'compose', label: 'Compose' }, { id: 'templates', label: 'Templates' }, { id: 'history', label: 'History' }].map(t => (
          <button key={t.id} className={`adm-email-subtab${subTab === t.id ? ' active' : ''}`} onClick={() => setSubTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {/* ── COMPOSE ── */}
      {subTab === 'compose' && (
        <div className="adm-email-compose">
          {/* Recipients panel */}
          <div className="adm-email-recipients">
            <h3 className="adm-email-section-title">
              Recipients
              <span className="adm-recipient-chip">{selected.size} of {filteredRecipients.length} selected</span>
            </h3>
            <div className="adm-email-filters">
              <select className="adm-email-filter-select" value={platformFilter} onChange={e => { setPlatformFilter(e.target.value); setSelected(new Set()) }}>
                <option value="">All platforms</option>
                <option value="ios">iOS</option>
                <option value="android">Android</option>
                <option value="unspecified">No platform</option>
              </select>
              <select className="adm-email-filter-select" value={userStatusFilter} onChange={e => { setUserStatusFilter(e.target.value); setSelected(new Set()) }}>
                <option value="">All users</option>
                <option value="active">Active users</option>
                <option value="not_user">Not yet users</option>
              </select>
              <input className="adm-email-filter-search" type="text" placeholder="Search by name or email..." value={recipientSearch} onChange={e => setRecipientSearch(e.target.value)} />
            </div>
            <div className="adm-email-recipient-list">
              <div className="adm-email-recipient-header">
                <label className="adm-email-check-all">
                  <input type="checkbox" checked={selected.size === filteredRecipients.length && filteredRecipients.length > 0} onChange={toggleAllRecipients} />
                  <span>Select all ({filteredRecipients.length})</span>
                </label>
              </div>
              <div className="adm-email-recipient-scroll">
                {filteredRecipients.map(r => (
                  <label key={r.id} className={`adm-email-recipient-row${selected.has(r.id) ? ' selected' : ''}`}>
                    <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleRecipient(r.id)} />
                    <span className="adm-email-recipient-email">{r.email}</span>
                    <span className="adm-email-recipient-meta">
                      {r.isUser && <span style={{ color: '#A2F69A', fontSize: '11px', fontWeight: 600, marginRight: 4 }}>ACTIVE</span>}
                      {r.firstName || r.lastName ? `${r.firstName || ''} ${r.lastName || ''}`.trim() : ''}
                      {r.platform ? ` · ${r.platform}` : ''}
                    </span>
                  </label>
                ))}
                {filteredRecipients.length === 0 && <div className="adm-empty" style={{ padding: '20px 0' }}>No recipients match filters</div>}
              </div>
            </div>
          </div>

          {/* Compose panel */}
          <div className="adm-email-editor">
            <h3 className="adm-email-section-title">Compose</h3>

            {/* Mode toggle */}
            <div className="adm-email-mode-toggle">
              <button className={`adm-email-mode-btn${sendMode === 'html' ? ' active' : ''}`} onClick={() => setSendMode('html')}>Write HTML</button>
              <button className={`adm-email-mode-btn${sendMode === 'template' ? ' active' : ''}`} onClick={() => setSendMode('template')}>Resend Template</button>
            </div>

            {sendMode === 'html' && (
              <>
                <div className="adm-email-template-bar">
                  <select className="adm-email-filter-select" defaultValue="" onChange={e => {
                    const allTpls = [...BUILTIN_TEMPLATES, ...templates]
                    const t = allTpls.find(t => t.id === e.target.value)
                    if (t) loadTemplate(t)
                    e.target.value = ''
                  }}>
                    <option value="" disabled>Load template...</option>
                    {BUILTIN_TEMPLATES.map(t => <option key={t.id} value={t.id}>⚡ {t.name}</option>)}
                    {templates.length > 0 && <option disabled>──────────</option>}
                    {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  <button className="adm-email-save-tpl" onClick={handleSaveTemplate} disabled={!subject.trim() && !body.trim()}>Save as Template</button>
                </div>
                <label className="adm-modal-label">
                  <span>Subject</span>
                  <input className="adm-modal-input" type="text" value={subject} onChange={e => setSubject(e.target.value)} placeholder="Email subject..." />
                </label>
                <label className="adm-modal-label">
                  <span>Body</span>
                  <span className="adm-email-hint">Plain text (newlines become line breaks) or raw HTML</span>
                  <textarea className="adm-modal-input adm-modal-textarea adm-email-body" value={body} onChange={e => setBody(e.target.value)} rows={10} placeholder="Write your email content here..." />
                </label>
              </>
            )}

            {sendMode === 'template' && (
              <>
                <label className="adm-modal-label">
                  <span>Resend Template</span>
                  <div className="adm-email-template-bar">
                    <select className="adm-email-filter-select" style={{ flex: 1 }} value={resendTemplateId} onChange={e => setResendTemplateId(e.target.value)}>
                      <option value="">Select a template...</option>
                      {resendTemplates.map(t => (
                        <option key={t.id} value={t.id}>{t.name}{t.alias ? ` (${t.alias})` : ''}</option>
                      ))}
                    </select>
                    <button className="adm-email-save-tpl" onClick={fetchResendTemplates} disabled={loadingResendTemplates}>
                      {loadingResendTemplates ? 'Loading...' : 'Refresh'}
                    </button>
                  </div>
                </label>
                <label className="adm-modal-label">
                  <span>Subject override <span style={{ color: '#666', fontWeight: 400 }}>(optional)</span></span>
                  <input className="adm-modal-input" type="text" value={subject} onChange={e => setSubject(e.target.value)} placeholder="Leave empty to use template default" />
                </label>
                <label className="adm-modal-label">
                  <span>Template variables <span style={{ color: '#666', fontWeight: 400 }}>(optional JSON)</span></span>
                  <span className="adm-email-hint">Key/value pairs for your template, e.g. {`{"name": "John", "cta_link": "https://..."}`}</span>
                  <textarea className="adm-modal-input adm-modal-textarea" value={templateVars} onChange={e => setTemplateVars(e.target.value)} rows={4} placeholder='{"key": "value"}' />
                </label>
              </>
            )}

            {/* Send progress */}
            {sendProgress && (
              <div className="adm-email-progress-wrap">
                <div className="adm-email-progress-bar">
                  <div className="adm-email-progress-fill" style={{ width: `${(sendProgress.sent / sendProgress.total) * 100}%` }} />
                </div>
                <span className="adm-email-progress-text">Sending {sendProgress.sent}/{sendProgress.total}...</span>
              </div>
            )}

            <div className="adm-email-send-actions">
              <button className="adm-email-send-btn" onClick={() => setConfirmSend(true)} disabled={
                sending || selected.size === 0 ||
                (sendMode === 'html' && (!subject.trim() || !body.trim())) ||
                (sendMode === 'template' && !resendTemplateId.trim())
              }>
                {sending ? `Sending...` : `Send to ${selected.size} recipient${selected.size !== 1 ? 's' : ''}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── TEMPLATES ── */}
      {subTab === 'templates' && (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr><th>Name</th><th>Subject</th><th>Created</th><th></th></tr>
              </thead>
              <tbody>
                {BUILTIN_TEMPLATES.map(t => (
                  <tr key={t.id}>
                    <td className="adm-td-template-name">⚡ {t.name}</td>
                    <td>{t.subject || '—'}</td>
                    <td className="adm-td-date">Built-in</td>
                    <td className="adm-td-actions">
                      <button className="adm-refresh-btn" onClick={() => loadTemplate(t)}>Use</button>
                    </td>
                  </tr>
                ))}
                {templates.map(t => (
                  <tr key={t.id}>
                    <td className="adm-td-template-name">{t.name}</td>
                    <td>{t.subject || '—'}</td>
                    <td className="adm-td-date">{formatDate(t.createdAt)}</td>
                    <td className="adm-td-actions">
                      <RowMenu
                        onEdit={() => setEditingTemplate(t)}
                        onDelete={() => setDeletingTemplate(t)}
                        extraItems={[{ label: 'Use', onClick: () => loadTemplate(t) }]}
                      />
                    </td>
                  </tr>
                ))}
                {templates.length === 0 && <tr><td colSpan="4" className="adm-empty">No custom templates saved yet — built-ins above are always available</td></tr>}
              </tbody>
            </table>
          </div>
          {editingTemplate && (
            <EditModal title="Edit Template" fields={[
              { key: 'name', label: 'Name' },
              { key: 'subject', label: 'Subject' },
              { key: 'body', label: 'Body (HTML)', type: 'textarea' },
            ]}
              initial={{ name: editingTemplate.name || '', subject: editingTemplate.subject || '', body: editingTemplate.body || '' }}
              onSave={async v => { await updateEmailTemplate(editingTemplate.id, v); setTemplates(await getEmailTemplates()) }}
              onClose={() => setEditingTemplate(null)} />
          )}
          {deletingTemplate && (
            <DeleteConfirm label={deletingTemplate.name}
              onConfirm={async () => { await deleteEmailTemplate(deletingTemplate.id); setTemplates(await getEmailTemplates()) }}
              onClose={() => setDeletingTemplate(null)} />
          )}
        </>
      )}

      {/* ── HISTORY ── */}
      {subTab === 'history' && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr><th>Date</th><th>Subject</th><th>Recipients</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {logs.map(l => (
                <React.Fragment key={l.id}>
                  <tr className={expandedLog === l.id ? 'adm-row-selected' : ''}>
                    <td className="adm-td-date">{formatDate(l.sentAt)}</td>
                    <td>{l.subject || '—'}</td>
                    <td>{l.recipientCount || 0}</td>
                    <td><span className={`adm-status adm-status-${l.status || 'sent'}`}>{l.status || 'sent'}</span></td>
                    <td className="adm-td-actions">
                      <button className="adm-menu-trigger" onClick={() => setExpandedLog(expandedLog === l.id ? null : l.id)}>
                        {expandedLog === l.id ? '▲' : '▼'}
                      </button>
                    </td>
                  </tr>
                  {expandedLog === l.id && (
                    <tr className="adm-email-log-detail-row">
                      <td colSpan="5">
                        <div className="adm-email-log-detail">
                          <div className="adm-email-log-section">
                            <strong>Recipients ({l.recipientEmails?.length || 0}):</strong>
                            <div className="adm-email-log-emails">{(l.recipientEmails || []).join(', ')}</div>
                          </div>
                          {l.failedEmails?.length > 0 && (
                            <div className="adm-email-log-section adm-email-log-failed">
                              <strong>Failed ({l.failedEmails.length}):</strong>
                              <div className="adm-email-log-emails">{l.failedEmails.join(', ')}</div>
                            </div>
                          )}
                          <div className="adm-email-log-section">
                            <strong>Filters:</strong> Platform: {l.filters?.platform || 'all'}{l.filters?.search ? `, Search: "${l.filters.search}"` : ''}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {logs.length === 0 && <tr><td colSpan="5" className="adm-empty">No emails sent yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* Confirm send modal */}
      {confirmSend && (
        <div className="adm-modal-overlay" onClick={() => setConfirmSend(false)}>
          <div className="adm-modal adm-modal-sm" onClick={e => e.stopPropagation()}>
            <h2 className="adm-modal-title">Confirm Send</h2>
            <p className="adm-modal-body">
              Send <strong>"{subject}"</strong> to <strong>{selected.size} recipient{selected.size !== 1 ? 's' : ''}</strong>?
            </p>
            <div className="adm-modal-actions">
              <button className="adm-modal-cancel" onClick={() => setConfirmSend(false)}>Cancel</button>
              <button className="adm-modal-save" onClick={handleSend}>Send</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

/* ══════════════════════════════════════════════
   INBOX TAB
   ══════════════════════════════════════════════ */

function InboxTab({ onToast, onMarkRead }) {
  const [folder, setFolder] = useState('inbox') // inbox | archived | deleted
  const [allEmails, setAllEmails] = useState([])
  const [statuses, setStatuses] = useState({}) // { emailId: 'deleted' | 'archived' }
  const [loading, setLoading] = useState(true)
  const [cursors, setCursors] = useState([])
  const [hasMore, setHasMore] = useState(false)

  const [selectedId, setSelectedId] = useState(null)
  const [detail, setDetail] = useState(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [replies, setReplies] = useState([])

  const [replying, setReplying] = useState(false)
  const [replyBody, setReplyBody] = useState('')
  const [sending, setSending] = useState(false)

  const PAGE_SIZE = 50

  const fetchInbox = useCallback(async (afterCursor) => {
    setLoading(true)
    try {
      const [res, statusMap] = await Promise.all([
        fetch(`/api/list-inbox?limit=${PAGE_SIZE}${afterCursor ? `&after=${afterCursor}` : ''}`, await authInit()),
        getAllInboxStatuses()
      ])
      if (!res.ok) throw new Error('Failed to fetch inbox')
      const json = await res.json()
      setAllEmails(json.data || [])
      setStatuses(statusMap)
      setHasMore((json.data || []).length === PAGE_SIZE)
    } catch (err) {
      console.error(err)
      onToast('Failed to load inbox', 'error')
    } finally {
      setLoading(false)
    }
  }, [onToast])

  useEffect(() => { fetchInbox() }, [fetchInbox])

  // Filter emails by current folder
  const filteredEmails = useMemo(() => {
    return allEmails.filter(e => {
      const id = e.email_id || e.id
      const st = statuses[id]?.status
      if (folder === 'inbox') return !st || (st !== 'deleted' && st !== 'archived')
      if (folder === 'archived') return st === 'archived'
      if (folder === 'deleted') return st === 'deleted'
      return false
    })
  }, [allEmails, statuses, folder])

  const handleNext = () => {
    if (!allEmails.length) return
    const lastId = allEmails[allEmails.length - 1].email_id || allEmails[allEmails.length - 1].id
    setCursors(prev => [...prev, lastId])
    fetchInbox(lastId)
  }

  const handlePrev = () => {
    setCursors(prev => {
      const next = prev.slice(0, -1)
      fetchInbox(next[next.length - 1] || undefined)
      return next
    })
  }

  const fetchDetail = useCallback(async (emailId) => {
    setLoadingDetail(true)
    setDetail(null)
    setReplies([])
    try {
      const [res, savedReplies] = await Promise.all([
        fetch(`/api/get-email?id=${emailId}`, await authInit()),
        getInboxReplies(emailId).catch(err => { console.error('Failed to load replies:', err); return [] })
      ])
      if (!res.ok) throw new Error('Failed to fetch email')
      setDetail(await res.json())
      setReplies(savedReplies)
    } catch (err) {
      console.error(err)
      onToast('Failed to load email', 'error')
    } finally {
      setLoadingDetail(false)
    }
  }, [onToast])

  const handleSelect = async (email) => {
    const id = email.email_id || email.id
    setSelectedId(id)
    setReplying(false)
    setReplyBody('')
    fetchDetail(id)
    // Mark as read
    if (!statuses[id]?.read) {
      try {
        await markInboxEmailRead(id)
        setStatuses(prev => ({ ...prev, [id]: { ...prev[id], read: true } }))
        onMarkRead?.()
      } catch {}
    }
  }

  const handleReply = async () => {
    if (!replyBody.trim() || !detail) return
    setSending(true)
    try {
      const replySubject = detail.subject?.startsWith('Re:') ? detail.subject : `Re: ${detail.subject}`
      const replyHtml = replyBody.replace(/\n/g, '<br>')
      await sendResendEmail(detail.from, {
        subject: replySubject,
        html: replyHtml,
        headers: {
          'In-Reply-To': detail.message_id,
          'References': detail.message_id,
        }
      })
      const now = new Date()
      await saveInboxReply({ emailId: selectedId, to: detail.from, subject: replySubject, body: replyHtml })
      setReplies(prev => [...prev, { emailId: selectedId, to: detail.from, subject: replySubject, body: replyHtml, sentAt: now }])
      onToast('Reply sent', 'success')
      setReplying(false)
      setReplyBody('')
    } catch (err) {
      onToast('Failed to send reply: ' + err.message, 'error')
    } finally {
      setSending(false)
    }
  }

  const handleSetStatus = async (emailId, status) => {
    try {
      await setInboxEmailStatus(emailId, status)
      setStatuses(prev => ({ ...prev, [emailId]: { ...prev[emailId], status } }))
      if (selectedId === emailId) { setSelectedId(null); setDetail(null) }
      onToast(status === 'deleted' ? 'Moved to Deleted' : status === 'archived' ? 'Archived' : 'Restored to Inbox', 'success')
    } catch (err) {
      onToast('Failed to update: ' + err.message, 'error')
    }
  }

  const folderLabel = folder === 'inbox' ? 'Inbox' : folder === 'archived' ? 'Archived' : 'Deleted'

  return (
    <>
      <div className="adm-header">
        <h1 className="adm-page-title">{folderLabel}</h1>
        <div className="adm-header-right">
          <button className="adm-bulk-action" onClick={() => { setCursors([]); fetchInbox() }} disabled={loading}>
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="adm-email-subtabs">
        {[{ id: 'inbox', label: 'Inbox' }, { id: 'archived', label: 'Archived' }, { id: 'deleted', label: 'Deleted' }].map(t => (
          <button key={t.id} className={`adm-email-subtab${folder === t.id ? ' active' : ''}`} onClick={() => { setFolder(t.id); setSelectedId(null); setDetail(null) }}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="adm-inbox-split">
        <div className="adm-inbox-list">
          {loading && !allEmails.length && <div className="adm-empty" style={{ padding: 20 }}>Loading...</div>}
          {!loading && !filteredEmails.length && <div className="adm-empty" style={{ padding: 20 }}>No emails in {folderLabel.toLowerCase()}</div>}
          {filteredEmails.map(e => {
            const id = e.email_id || e.id
            return (
              <div
                key={id}
                className={`adm-inbox-item${selectedId === id ? ' active' : ''}${!statuses[id]?.read ? ' unread' : ''}`}
                onClick={() => handleSelect(e)}
              >
                <div className="adm-inbox-item-from">{e.from}</div>
                <div className="adm-inbox-item-subject">{e.subject || '(no subject)'}</div>
                <div className="adm-inbox-item-date">{formatDate(e.created_at)}</div>
              </div>
            )
          })}
          {(cursors.length > 0 || hasMore) && (
            <div className="adm-inbox-pagination">
              <button className="adm-bulk-action" disabled={cursors.length === 0} onClick={handlePrev}>Previous</button>
              <button className="adm-bulk-action" disabled={!hasMore} onClick={handleNext}>Next</button>
            </div>
          )}
        </div>

        <div className="adm-inbox-detail">
          {loadingDetail && <div className="adm-empty" style={{ padding: 40 }}>Loading email...</div>}
          {!loadingDetail && !detail && !selectedId && (
            <div className="adm-empty" style={{ padding: 40 }}>Select an email to view</div>
          )}
          {detail && (
            <>
              {/* Action buttons */}
              <div className="adm-inbox-actions">
                {folder === 'inbox' && (
                  <>
                    <button className="adm-bulk-action" onClick={() => handleSetStatus(selectedId, 'archived')}>Archive</button>
                    <button className="adm-bulk-action adm-inbox-action-delete" onClick={() => handleSetStatus(selectedId, 'deleted')}>Delete</button>
                  </>
                )}
                {folder === 'archived' && (
                  <>
                    <button className="adm-bulk-action" onClick={() => handleSetStatus(selectedId, null)}>Move to Inbox</button>
                    <button className="adm-bulk-action adm-inbox-action-delete" onClick={() => handleSetStatus(selectedId, 'deleted')}>Delete</button>
                  </>
                )}
                {folder === 'deleted' && (
                  <>
                    <button className="adm-bulk-action" onClick={() => handleSetStatus(selectedId, null)}>Restore to Inbox</button>
                    <button className="adm-bulk-action" onClick={() => handleSetStatus(selectedId, 'archived')}>Archive</button>
                  </>
                )}
              </div>

              {/* Original email */}
              <div className="adm-inbox-msg">
                <div className="adm-inbox-msg-header">
                  <div className="adm-inbox-msg-from">{detail.from}</div>
                  <div className="adm-inbox-msg-date">{formatDate(detail.created_at)}</div>
                </div>
                <div className="adm-inbox-msg-meta">
                  <span>To: {Array.isArray(detail.to) ? detail.to.join(', ') : detail.to}</span>
                  <span>Subject: {detail.subject}</span>
                </div>
                <iframe
                  className="adm-inbox-iframe"
                  sandbox=""
                  srcDoc={detail.html || `<pre style="font-family:sans-serif;padding:16px;white-space:pre-wrap">${(detail.text || '').replace(/</g, '&lt;')}</pre>`}
                  title="Email content"
                />
              </div>

              {/* Sent replies */}
              {replies.map((r, i) => (
                <div key={i} className="adm-inbox-msg adm-inbox-msg-reply">
                  <div className="adm-inbox-msg-header">
                    <div className="adm-inbox-msg-from">You (Final Table)</div>
                    <div className="adm-inbox-msg-date">{formatDate(r.sentAt)}</div>
                  </div>
                  <div className="adm-inbox-msg-body" dangerouslySetInnerHTML={{ __html: r.body }} />
                </div>
              ))}

              {/* Reply composer */}
              {!replying ? (
                <button className="adm-inbox-reply-btn" onClick={() => setReplying(true)}>Reply</button>
              ) : (
                <div className="adm-inbox-reply">
                  <textarea
                    className="adm-inbox-reply-textarea"
                    placeholder="Type your reply..."
                    value={replyBody}
                    onChange={e => setReplyBody(e.target.value)}
                    rows={5}
                    autoFocus
                  />
                  <div className="adm-inbox-reply-actions">
                    <button className="adm-modal-cancel" onClick={() => { setReplying(false); setReplyBody('') }}>Cancel</button>
                    <button className="adm-modal-save" onClick={handleReply} disabled={sending || !replyBody.trim()}>
                      {sending ? 'Sending...' : 'Send Reply'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}

/* ══════════════════════════════════════════════
   BLOG → EMAIL A POST TO SELECTED USERS
   ══════════════════════════════════════════════ */

// Branded email HTML for a blog post: excerpt + "Read the full article" CTA.
function buildBlogEmail(post, recipientName) {
  const url = `${SITE_URL}/blog/${post.slug}`
  const hi = recipientName ? `Hi ${recipientName},` : 'Hi,'
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#0c0c0c;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0c0c0c;padding:32px 0;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#121212;border:1px solid #1e1e1e;border-radius:18px;overflow:hidden;">
        <tr><td style="padding:32px 36px 8px;">
          <p style="margin:0 0 4px;color:#4cde78;font-size:12px;font-weight:600;letter-spacing:1.5px;text-transform:uppercase;">Final Table Blog</p>
          <h1 style="margin:0 0 14px;color:#ffffff;font-size:26px;line-height:1.25;">${post.title}</h1>
          <p style="margin:0 0 22px;color:#c7c7c7;font-size:16px;line-height:1.6;">${hi}</p>
          <p style="margin:0 0 26px;color:#c7c7c7;font-size:16px;line-height:1.6;">${post.description}</p>
          <a href="${url}" style="display:inline-block;background:#4cde78;color:#06120b;font-weight:700;font-size:15px;text-decoration:none;padding:13px 26px;border-radius:40px;">Read the full article →</a>
        </td></tr>
        <tr><td style="padding:28px 36px 32px;border-top:1px solid #1e1e1e;margin-top:24px;">
          <p style="margin:0;color:#7a7a7a;font-size:13px;line-height:1.5;">You're receiving this because you have a Final Table account.<br/>
          <a href="${SITE_URL}" style="color:#4cde78;text-decoration:none;">finaltable.io</a></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`
}

function BlogTab({ onToast }) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedSlug, setSelectedSlug] = useState(blogPosts[0]?.slug || '')
  const [checked, setChecked] = useState(() => new Set())
  const [search, setSearch] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    getAppUsers()
      .then(list => setUsers(list.filter(u => u.email && u.email.includes('@'))))
      .catch(() => onToast('Failed to load users', 'error'))
      .finally(() => setLoading(false))
  }, [onToast])

  const post = blogPosts.find(p => p.slug === selectedSlug) || null

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return users
    return users.filter(u =>
      (u.email || '').toLowerCase().includes(q) ||
      (u.displayName || '').toLowerCase().includes(q))
  }, [users, search])

  const toggle = (email) => {
    setChecked(prev => {
      const next = new Set(prev)
      next.has(email) ? next.delete(email) : next.add(email)
      return next
    })
  }
  const allVisibleChecked = filtered.length > 0 && filtered.every(u => checked.has(u.email))
  const toggleAllVisible = () => {
    setChecked(prev => {
      const next = new Set(prev)
      if (allVisibleChecked) filtered.forEach(u => next.delete(u.email))
      else filtered.forEach(u => next.add(u.email))
      return next
    })
  }

  const handleSend = async () => {
    if (!post) { onToast('Pick an article first', 'error'); return }
    const recipients = users.filter(u => checked.has(u.email))
    if (recipients.length === 0) { onToast('Select at least one user', 'error'); return }
    if (!window.confirm(`Send "${post.title}" to ${recipients.length} user${recipients.length > 1 ? 's' : ''}?`)) return

    setSending(true)
    let ok = 0, fail = 0
    for (const u of recipients) {
      try {
        await sendResendEmail(u.email, {
          subject: post.title,
          html: buildBlogEmail(post, (u.displayName || '').split(' ')[0]),
        })
        ok++
      } catch (_) {
        fail++
      }
    }
    setSending(false)
    onToast(`Sent to ${ok} user${ok !== 1 ? 's' : ''}${fail ? `, ${fail} failed` : ''}`, fail ? 'error' : 'success')
    if (!fail) setChecked(new Set())
  }

  return (
    <div>
      <h1 className="adm-page-title">Blog → Email a post</h1>
      <p style={{ color: '#9a9a9a', fontSize: 14, margin: '0 0 20px' }}>Pick an article, select users, and send it as an email via Resend.</p>

      {blogPosts.length === 0 ? (
        <p style={{ color: '#9a9a9a' }}>No blog posts found.</p>
      ) : (
        <>
          <label style={{ display: 'block', marginBottom: 6, color: '#c7c7c7', fontSize: 13, fontWeight: 600 }}>Article</label>
          <select
            className="adm-email-filter-select"
            value={selectedSlug}
            onChange={e => setSelectedSlug(e.target.value)}
            style={{ width: '100%', maxWidth: 560, marginBottom: 10 }}
          >
            {blogPosts.map(p => (
              <option key={p.slug} value={p.slug}>{p.title}</option>
            ))}
          </select>

          {post && (
            <div style={{ background: '#121212', border: '1px solid #1e1e1e', borderRadius: 12, padding: 16, marginBottom: 20, maxWidth: 560 }}>
              <p style={{ margin: '0 0 6px', color: '#c7c7c7', fontSize: 14, lineHeight: 1.5 }}>{post.description}</p>
              <a href={`${SITE_URL}/blog/${post.slug}`} target="_blank" rel="noopener noreferrer" style={{ color: '#4cde78', fontSize: 13, textDecoration: 'none' }}>
                /blog/{post.slug} ↗
              </a>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
            <input
              className="adm-email-filter-select"
              placeholder="Search name or email…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ flex: 1, minWidth: 220 }}
            />
            <span style={{ color: '#9a9a9a', fontSize: 13 }}>
              {checked.size} selected · {filtered.length} shown
            </span>
          </div>

          {loading ? (
            <p style={{ color: '#9a9a9a' }}>Loading users…</p>
          ) : (
            <div style={{ maxHeight: 380, overflowY: 'auto', border: '1px solid #1e1e1e', borderRadius: 12 }}>
              <table className="adm-table" style={{ margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ width: 40 }}>
                      <input type="checkbox" checked={allVisibleChecked} onChange={toggleAllVisible} aria-label="Select all visible" />
                    </th>
                    <th>Name</th>
                    <th>Email</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(u => (
                    <tr key={u.id} onClick={() => toggle(u.email)} style={{ cursor: 'pointer' }}>
                      <td onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={checked.has(u.email)} onChange={() => toggle(u.email)} />
                      </td>
                      <td>{u.displayName || '—'}</td>
                      <td>{u.email}</td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr><td colSpan={3} style={{ color: '#9a9a9a', padding: 16 }}>No matching users.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          <button
            className="adm-email-send-btn"
            style={{ marginTop: 18 }}
            disabled={sending || checked.size === 0 || !post}
            onClick={handleSend}
          >
            {sending ? 'Sending…' : `Send to ${checked.size} user${checked.size !== 1 ? 's' : ''}`}
          </button>
        </>
      )}
    </div>
  )
}

/* ══════════════════════════════════════════════
   STATISTICS TAB
   ══════════════════════════════════════════════ */

// Categorical palette stepped for the admin dark surface (#141414).
// Fixed order = the CVD-safety mechanism; never cycle or reorder per chart.
// Validated: all >= 3:1 on surface, worst adjacent CVD ΔE in the legal floor
// band — mitigated by the per-slice % labels + legend below.
const CHART_COLORS = ['#3987e5', '#199e70', '#c98500', '#008300', '#9085e9', '#e66767', '#d55181', '#d95926']

function polarToXY(cx, cy, r, angleDeg) {
  const a = (angleDeg - 90) * (Math.PI / 180)
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
}
// Arc path for a donut segment between two angles (degrees, clockwise from top).
function donutArc(cx, cy, rOuter, rInner, startAngle, endAngle) {
  const [x1, y1] = polarToXY(cx, cy, rOuter, endAngle)
  const [x2, y2] = polarToXY(cx, cy, rOuter, startAngle)
  const [x3, y3] = polarToXY(cx, cy, rInner, startAngle)
  const [x4, y4] = polarToXY(cx, cy, rInner, endAngle)
  const large = endAngle - startAngle > 180 ? 1 : 0
  return `M ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${large} 0 ${x2} ${y2} L ${x3} ${y3} A ${rInner} ${rInner} 0 ${large} 1 ${x4} ${y4} Z`
}

// A donut/pie chart. `rows` = [{ value, label, count }] (from tallySurvey).
function PieChart({ title, rows }) {
  const [hover, setHover] = useState(null)
  const total = useMemo(() => rows.reduce((s, r) => s + r.count, 0), [rows])
  const size = 200, cx = 100, cy = 100, rOuter = 92, rInner = 52

  // Precompute segment geometry.
  const segments = useMemo(() => {
    let angle = 0
    return rows.map((r, i) => {
      const frac = total > 0 ? r.count / total : 0
      const start = angle
      const end = angle + frac * 360
      angle = end
      return { ...r, i, frac, start, end, color: CHART_COLORS[i % CHART_COLORS.length] }
    })
  }, [rows, total])

  if (total === 0) {
    return (
      <div className="adm-pie-card">
        <h3 className="adm-pie-title">{title}</h3>
        <p className="adm-pie-empty">No answers yet</p>
      </div>
    )
  }

  const active = hover != null ? segments[hover] : null

  return (
    <div className="adm-pie-card">
      <h3 className="adm-pie-title">{title}</h3>
      <div className="adm-pie-body">
        <div className="adm-pie-svg-wrap">
          <svg viewBox={`0 0 ${size} ${size}`} className="adm-pie-svg" role="img" aria-label={`${title} distribution`}>
            {/* Single full-circle segment can't be drawn as an arc; use a ring. */}
            {segments.length === 1 ? (
              <circle cx={cx} cy={cy} r={(rOuter + rInner) / 2} fill="none"
                stroke={segments[0].color} strokeWidth={rOuter - rInner}
                onMouseEnter={() => setHover(0)} onMouseLeave={() => setHover(null)} />
            ) : segments.map(s => (
              <path key={s.value} d={donutArc(cx, cy, rOuter, rInner, s.start, s.end)}
                fill={s.color} stroke="#141414" strokeWidth="2"
                opacity={hover != null && hover !== s.i ? 0.35 : 1}
                style={{ transition: 'opacity 0.15s', cursor: 'default' }}
                onMouseEnter={() => setHover(s.i)} onMouseLeave={() => setHover(null)} />
            ))}
            {/* Per-slice % labels for slices big enough to hold text. */}
            {segments.filter(s => s.frac >= 0.08).map(s => {
              const mid = (s.start + s.end) / 2
              const [lx, ly] = polarToXY(cx, cy, (rOuter + rInner) / 2, mid)
              return (
                <text key={`lbl-${s.value}`} x={lx} y={ly} className="adm-pie-slice-label"
                  textAnchor="middle" dominantBaseline="central">{Math.round(s.frac * 100)}%</text>
              )
            })}
            {/* Center readout: total, or the hovered slice. */}
            <text x={cx} y={cy - 6} className="adm-pie-center-value" textAnchor="middle">
              {active ? active.count : total}
            </text>
            <text x={cx} y={cy + 14} className="adm-pie-center-label" textAnchor="middle">
              {active ? `${Math.round(active.frac * 100)}%` : 'total'}
            </text>
          </svg>
        </div>
        <ul className="adm-pie-legend">
          {segments.map(s => (
            <li key={s.value} className={`adm-pie-legend-item${hover === s.i ? ' active' : ''}`}
              onMouseEnter={() => setHover(s.i)} onMouseLeave={() => setHover(null)}>
              <span className="adm-pie-legend-swatch" style={{ background: s.color }} />
              <span className="adm-pie-legend-label">{s.label}</span>
              <span className="adm-pie-legend-count">{s.count} · {Math.round(s.frac * 100)}%</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

// Horizontal bars for a multi-select dimension (purposes) where each user can
// pick several — percentages are "share of users who picked this", so they sum
// past 100% and a pie would misrepresent them.
function BarChart({ title, subtitle, rows, denom }) {
  const [hover, setHover] = useState(null)
  const max = Math.max(1, ...rows.map(r => r.count))
  return (
    <div className="adm-pie-card">
      <h3 className="adm-pie-title">{title}</h3>
      {subtitle && <p className="adm-bar-subtitle">{subtitle}</p>}
      {rows.length === 0 ? <p className="adm-pie-empty">No answers yet</p> : (
        <div className="adm-bars">
          {rows.map((r, i) => {
            const pct = denom > 0 ? Math.round((r.count / denom) * 100) : 0
            return (
              <div key={r.value} className={`adm-bar-row${hover === i ? ' active' : ''}`}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <span className="adm-bar-label">{r.label}</span>
                <div className="adm-bar-track">
                  <div className="adm-bar-fill" style={{ width: `${(r.count / max) * 100}%`, background: CHART_COLORS[i % CHART_COLORS.length] }} />
                </div>
                <span className="adm-bar-value">{r.count} · {pct}%</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function StatisticsTab() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try { setData(await getAppUsers()) } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { fetchData() }, [fetchData])

  const answered = useMemo(() => data.filter(u => u.onboardingData), [data])
  const completed = useMemo(() => data.filter(u => u.hasCompletedOnboarding), [data])

  const journey = useMemo(() => tallySurvey(answered, 'pokerJourney'), [answered])
  const gameType = useMemo(() => tallySurvey(answered, 'gameType'), [answered])
  const sessions = useMemo(() => tallySessions(answered), [answered])
  const purposes = useMemo(() => tallySurvey(answered, 'purposes', { multi: true }), [answered])

  const completionRate = data.length > 0 ? Math.round((completed.length / data.length) * 100) : 0

  return (
    <>
      <div className="adm-header">
        <h1 className="adm-page-title">Statistics</h1>
        <div className="adm-header-right">
          <button className="adm-refresh-btn" onClick={fetchData} disabled={loading}>{loading ? 'Loading...' : 'Refresh'}</button>
        </div>
      </div>
      <p className="adm-stats-intro">Who our customers are, from the in-app onboarding survey.</p>

      <div className="adm-stats-grid" style={{ marginBottom: 28 }}>
        <div className="adm-stat-card"><div className="adm-stat-value">{data.length}</div><div className="adm-stat-label">Total users</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{answered.length}</div><div className="adm-stat-label">Answered survey</div></div>
        <div className="adm-stat-card adm-stat-highlight"><div className="adm-stat-value">{completionRate}%</div><div className="adm-stat-label">Completion rate</div></div>
      </div>

      {loading ? (
        <div className="adm-loading">Loading statistics...</div>
      ) : answered.length === 0 ? (
        <div className="adm-empty" style={{ padding: 40 }}>No onboarding survey responses yet.</div>
      ) : (
        <>
          <div className="adm-pie-grid">
            <PieChart title="Poker journey" rows={journey} />
            <PieChart title="Game type" rows={gameType} />
            <PieChart title="Sessions per month" rows={sessions} />
          </div>
          <div style={{ marginTop: 18 }}>
            <BarChart title="Why they use Final Table"
              subtitle="Multi-select — % of the people who answered who picked each reason"
              rows={purposes} denom={answered.length} />
          </div>
        </>
      )}
    </>
  )
}

/* ══════════════════════════════════════════════
   NOTIFICATIONS TAB — engagement push pipeline
   ══════════════════════════════════════════════ */

const NOTIF_TYPE_LABELS = {
  dc_streak_risk: 'Streak saver',
  dc_today_ready: "Today's challenge",
  lb_overtaken: 'Overtaken',
  lb_milestone: 'Milestone',
  re_engage: 'Comeback',
}
const NOTIF_COACH_LABELS = { grinder: 'Duke', professor: 'Prof. Vega', nova: 'Nova', neutral: 'Neutral' }

function notifStatus(r, now) {
  if (r.cancelled) return { label: 'Cancelled', color: '#777' }
  if (r.sentAt && r.sentAt > now) return { label: 'Queued', color: '#c98500' }
  if (r.converted) return { label: 'Converted', color: '#A2F69A' }
  if (r.playedAt) return { label: 'Played late', color: '#199e70' }
  if (r.openedAt) return { label: 'Opened', color: '#3987e5' }
  return { label: 'Sent', color: '#9085e9' }
}

function fmtDelta(fromMs, toMs) {
  if (!fromMs || !toMs) return '—'
  const mins = Math.max(0, Math.round((toMs - fromMs) / 60000))
  if (mins < 60) return `+${mins}m`
  return `+${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}m`
}

function fmtWhen(ms) {
  if (!ms) return '—'
  const d = new Date(ms)
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
}

function NotificationsTab() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [typeFilter, setTypeFilter] = useState('')
  const [search, setSearch] = useState('')

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/notification-events?limit=500', await authInit())
      if (!res.ok) throw new Error((await res.json()).error || `HTTP ${res.status}`)
      setRows((await res.json()).rows || [])
    } catch (err) {
      console.error(err)
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { fetchData() }, [fetchData])

  const now = Date.now()

  const filtered = useMemo(() => rows.filter(r =>
    (!typeFilter || r.type === typeFilter) &&
    (!search || (r.username || '').toLowerCase().includes(search.toLowerCase()) || (r.uid || '').includes(search))
  ), [rows, typeFilter, search])

  // Rates are over DELIVERED pushes only — queued and cancelled rows are
  // not opportunities, counting them would flatter/penalize nothing real.
  const delivered = useMemo(() => filtered.filter(r => !r.cancelled && r.sentAt && r.sentAt <= now), [filtered, now])
  const opened = delivered.filter(r => r.openedAt)
  const converted = delivered.filter(r => r.converted)
  const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0)
  const medianOpenMins = useMemo(() => {
    const deltas = opened.map(r => (r.openedAt - r.sentAt) / 60000).filter(m => m >= 0).sort((a, b) => a - b)
    return deltas.length ? Math.round(deltas[Math.floor(deltas.length / 2)]) : null
  }, [opened])

  const tallyBy = (key, labels) => {
    const counts = {}
    for (const r of delivered) counts[r[key]] = (counts[r[key]] || 0) + 1
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([value, count]) => ({ value, label: labels[value] || value, count }))
  }
  const byType = useMemo(() => tallyBy('type', NOTIF_TYPE_LABELS), [delivered])
  const byCoach = useMemo(() => tallyBy('coach', NOTIF_COACH_LABELS), [delivered])

  return (
    <>
      <div className="adm-header">
        <h1 className="adm-page-title">Notifications</h1>
        <div className="adm-header-right">
          <button className="adm-refresh-btn" onClick={fetchData} disabled={loading}>{loading ? 'Loading...' : 'Refresh'}</button>
        </div>
      </div>
      <p className="adm-stats-intro">The engagement push pipeline: every scheduled notification and what the user did after it (open → play → converted within 2h).</p>

      <div className="adm-stats-grid" style={{ marginBottom: 28 }}>
        <div className="adm-stat-card"><div className="adm-stat-value">{delivered.length}</div><div className="adm-stat-label">Delivered</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{opened.length}</div><div className="adm-stat-label">Opened</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{converted.length}</div><div className="adm-stat-label">Converted (2h)</div></div>
        <div className="adm-stat-card adm-stat-highlight"><div className="adm-stat-value">{pct(opened.length, delivered.length)}%</div><div className="adm-stat-label">Open rate</div></div>
        <div className="adm-stat-card adm-stat-highlight"><div className="adm-stat-value">{pct(converted.length, delivered.length)}%</div><div className="adm-stat-label">Convert rate</div></div>
        <div className="adm-stat-card"><div className="adm-stat-value">{medianOpenMins ?? '—'}{medianOpenMins != null ? 'm' : ''}</div><div className="adm-stat-label">Median time to open</div></div>
      </div>

      {error && <div className="adm-empty" style={{ padding: 20, color: '#e66767' }}>Failed to load: {error}</div>}

      {loading ? (
        <div className="adm-loading">Loading notification events...</div>
      ) : rows.length === 0 ? (
        <div className="adm-empty" style={{ padding: 40 }}>No notification events yet. They appear once users with the engagement flag complete a Daily Challenge and a streak-saver gets scheduled.</div>
      ) : (
        <>
          {delivered.length > 0 && (
            <div className="adm-pie-grid" style={{ marginBottom: 18 }}>
              <PieChart title="Delivered by type" rows={byType} />
              <PieChart title="Delivered by coach" rows={byCoach} />
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, marginBottom: 12, alignItems: 'center' }}>
            <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
              style={{ background: '#141414', color: '#fff', border: '1px solid #1e1e1e', borderRadius: 8, padding: '8px 10px' }}>
              <option value="">All types</option>
              {Object.entries(NOTIF_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input placeholder="Search username / uid" value={search} onChange={e => setSearch(e.target.value)}
              style={{ background: '#141414', color: '#fff', border: '1px solid #1e1e1e', borderRadius: 8, padding: '8px 10px', flex: 1, maxWidth: 280 }} />
            <span style={{ color: '#777', fontSize: 13 }}>{filtered.length} events</span>
          </div>

          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Sent</th><th>User</th><th>Type</th><th>Coach</th>
                  <th>Opened</th><th>Played</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => {
                  const s = notifStatus(r, now)
                  return (
                    <tr key={r.id}>
                      <td>{fmtWhen(r.sentAt)}</td>
                      <td>{r.username || (r.uid ? `${r.uid.slice(0, 8)}…` : '—')}</td>
                      <td>{NOTIF_TYPE_LABELS[r.type] || r.type}</td>
                      <td>{NOTIF_COACH_LABELS[r.coach] || r.coach}</td>
                      <td>{r.openedAt ? `${fmtWhen(r.openedAt)} (${fmtDelta(r.sentAt, r.openedAt)})` : '—'}</td>
                      <td>{r.playedAt ? `${fmtWhen(r.playedAt)} (${fmtDelta(r.sentAt, r.playedAt)})` : '—'}</td>
                      <td><span style={{ color: s.color, border: `1px solid ${s.color}44`, borderRadius: 6, padding: '2px 8px', fontSize: 12 }}>{s.label}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}

/* ══════════════════════════════════════════════
   SEND PUSH TAB
   ══════════════════════════════════════════════ */

const PUSH_TITLE_MAX = 65
const PUSH_BODY_MAX = 240
// Only actions already-released app builds handle (see api/_push_campaign.js).
const PUSH_TAP_ACTIONS = [
  { value: 'open_app', label: 'Open the app (open/convert not tracked)' },
  { value: 'daily_challenge', label: 'Open the Daily Challenge (open tracked)' },
]
const PUSH_AUDIENCES = [
  { value: 'all', label: 'All users' },
  { value: 'selected', label: 'Specific users' },
  { value: 'active7', label: 'Active in the last 7 days' },
  { value: 'active30', label: 'Active in the last 30 days' },
  { value: 'lapsed14', label: 'Lapsed 14+ days' },
]
const PUSH_LOCALES = ['en', 'de', 'es', 'fr', 'it', 'pt', 'ro', 'ru', 'pl', 'sk', 'uk']
const PUSH_EXCLUDE_LABELS = {
  master_off: 'Notifications switched off',
  no_offers_opt_in: 'No offers opt-in',
  no_locale: 'No language recorded',
  locale_mismatch: 'Other language',
  no_fcm_token: 'No push token',
}
const PUSH_MAX_PICKED = 100
const PUSH_EMPTY = { title: '', body: '', category: 'service', audience: 'all', tapAction: 'daily_challenge', imageUrl: '', locale: '' }

function pushImageOk(url) {
  try { return new URL(url).protocol === 'https:' } catch { return false }
}

async function pushApi(payload) {
  const res = await fetch('/api/admin-push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await authInit()).headers },
    body: JSON.stringify(payload),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(json.error || `HTTP ${res.status}`), { status: res.status, body: json })
  return json
}

function PushPhonePreview({ form }) {
  return (
    <div style={{ background: '#0f0f0f', border: '1px solid #262626', borderRadius: 24, padding: 16, maxWidth: 340, width: '100%' }}>
      <div style={{ color: '#666', fontSize: 11, textAlign: 'center', marginBottom: 10 }}>Lock screen preview</div>
      <div style={{ background: '#222', borderRadius: 14, padding: 12, display: 'flex', gap: 10 }}>
        <div style={{ width: 36, height: 36, borderRadius: 8, background: '#A2F69A', color: '#0a0a0a', fontWeight: 700, display: 'grid', placeItems: 'center', flexShrink: 0 }}>FT</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ color: '#fff', fontWeight: 600, fontSize: 14, overflowWrap: 'anywhere' }}>{form.title || 'Title'}</div>
          <div style={{ color: '#bbb', fontSize: 13, marginTop: 2, overflowWrap: 'anywhere' }}>{form.body || 'Message body'}</div>
          {pushImageOk(form.imageUrl) && <img src={form.imageUrl} alt="" style={{ width: '100%', borderRadius: 8, marginTop: 8, maxHeight: 140, objectFit: 'cover' }} />}
        </div>
      </div>
    </div>
  )
}

const pushUserName = (u) => u.displayName || u.email || u.uid

// Why this user would not get THIS push (null = reachable).
function pushUserStatus(u, category) {
  if (!u.hasToken) return 'No push token'
  if (!u.master) return 'Notifications off'
  if (category === 'promotional' && !u.offers) return 'No offers opt-in'
  return null
}

function PushUserPicker({ picked, setPicked, category, onToast }) {
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState([])
  const [searching, setSearching] = useState(false)
  const q = query.trim()
  const full = picked.length >= PUSH_MAX_PICKED

  useEffect(() => {
    if (q.length < 2) { setRows([]); setSearching(false); return undefined }
    let stale = false
    setSearching(true)
    const t = setTimeout(async () => {
      try {
        const r = await pushApi({ action: 'search', query: q })
        if (!stale) setRows(r.rows || [])
      } catch (err) {
        if (!stale) onToast(err.message, 'error')
      } finally {
        if (!stale) setSearching(false)
      }
    }, 250)
    return () => { stale = true; clearTimeout(t) }
  }, [q, onToast])

  const add = (u) => {
    if (full || picked.some(p => p.uid === u.uid)) return
    setPicked([...picked, u])
    setQuery('')
  }
  const remove = (uid) => setPicked(picked.filter(p => p.uid !== uid))
  const shown = rows.filter(r => !picked.some(p => p.uid === r.uid))
  const label = { fontSize: 12, color: '#888', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 500 }

  return (
    <div className="adm-push-picker" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <label style={{ ...label, display: 'flex', flexDirection: 'column', gap: 6 }}>Search users by name
        <input className="adm-modal-input" value={query} onChange={e => setQuery(e.target.value)} placeholder="Name, @username or email" disabled={full} />
      </label>
      {searching && <div className="adm-push-note">Searching...</div>}
      {!searching && q.length >= 2 && shown.length === 0 && rows.length === 0 && <div className="adm-push-note">No users found</div>}
      {shown.length > 0 && (
        <div className="adm-push-results">
          {shown.map(u => {
            const st = pushUserStatus(u, category)
            return (
              <button type="button" key={u.uid} className="adm-push-result" onClick={() => add(u)}>
                <span style={{ color: '#fff' }}>{pushUserName(u)}</span>
                <span className="adm-push-muted">{[u.username && `@${u.username}`, u.email].filter(Boolean).join(' · ')}</span>
                {st && <span className="adm-push-warn">{st}</span>}
              </button>
            )
          })}
        </div>
      )}
      <div style={label}>Selected ({picked.length}/{PUSH_MAX_PICKED})</div>
      {full && <div className="adm-push-note">Limit of {PUSH_MAX_PICKED} users reached.</div>}
      {picked.length > 0 && (
        <div className="adm-push-chips">
          {picked.map(u => {
            const st = pushUserStatus(u, category)
            return (
              <span key={u.uid} className="adm-push-chip">
                {pushUserName(u)}
                {st && <span className="adm-push-warn">{st}</span>}
                <button type="button" aria-label={`Remove ${pushUserName(u)}`} onClick={() => remove(u.uid)}>×</button>
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

function PushTab({ onToast }) {
  const [form, setForm] = useState(PUSH_EMPTY)
  const [testedSig, setTestedSig] = useState(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null) // { preview, key }
  const [preview, setPreview] = useState(null)
  const [picked, setPicked] = useState([])
  const [history, setHistory] = useState([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const sig = JSON.stringify(form)
  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setConfirm(null); setPreview(null) }
  // Who receives it is not part of the message, so it stays out of `sig`.
  const changePicked = (next) => { setPicked(next); setConfirm(null); setPreview(null) }
  const isSel = form.audience === 'selected'

  const valid = form.title.trim() && form.title.length <= PUSH_TITLE_MAX &&
    form.body.trim() && form.body.length <= PUSH_BODY_MAX &&
    (!form.imageUrl || pushImageOk(form.imageUrl)) &&
    (!isSel || picked.length > 0)
  const payload = () => ({
    ...form,
    imageUrl: form.imageUrl.trim() || undefined,
    locale: isSel ? undefined : (form.locale || undefined),
    ...(isSel ? { uids: picked.map(u => u.uid) } : {}),
  })

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true)
    try { setHistory((await pushApi({ action: 'history' })).rows || []) }
    catch (err) { console.error(err) }
    finally { setHistoryLoading(false) }
  }, [])
  useEffect(() => { loadHistory() }, [loadHistory])

  const run = async (fn) => {
    setBusy(true)
    try { await fn() } catch (err) { onToast(err.message, 'error') } finally { setBusy(false) }
  }

  const checkRecipients = () => run(async () => {
    setPreview(await pushApi({ action: 'preview', ...payload() }))
  })
  const sendTest = () => run(async () => {
    await pushApi({ action: 'test', ...payload() })
    setTestedSig(sig)
    onToast('Test push sent to you', 'success')
  })
  const review = () => run(async () => {
    const p = await pushApi({ action: 'preview', ...payload() })
    setPreview(p)
    setConfirm({ preview: p, key: crypto.randomUUID() })
  })
  const sendNow = () => run(async () => {
    try {
      const r = await pushApi({ action: 'send', ...payload(), confirmCount: confirm.preview.recipients, idempotencyKey: confirm.key })
      onToast(r.duplicate ? 'Already sent (duplicate ignored)' : `Sent to ${r.sent} ${r.sent === 1 ? 'user' : 'users'}`, 'success')
      setConfirm(null)
      setForm(PUSH_EMPTY)
      setPicked([])
      setTestedSig(null)
      setPreview(null)
      loadHistory()
    } catch (err) {
      if (err.status === 409) { setConfirm(null); onToast(`Recipient count changed to ${err.body.recipients}. Review again.`, 'error'); return }
      throw err
    }
  })

  const resumeCampaign = (id) => run(async () => {
    const r = await pushApi({ action: 'resume', idempotencyKey: id })
    onToast(r.duplicate ? 'Nothing to resume' : `Resumed: ${r.sent} recipients complete`, 'success')
    loadHistory()
  })

  const tested = testedSig === sig
  const field = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#888', textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 500 }

  return (
    <>
      <div className="adm-header"><h1 className="adm-page-title">Send push</h1></div>
      <p className="adm-stats-intro">Compose a push, send a test to yourself, then review the exact recipient count before sending. Works with the app builds already released.</p>

      <div className="adm-push-grid">
        <div className="adm-push-form">
          <label style={field}>Title ({form.title.length}/{PUSH_TITLE_MAX})
            <input className="adm-modal-input" maxLength={PUSH_TITLE_MAX} value={form.title} onChange={e => set('title', e.target.value)} />
          </label>
          <label style={field}>Message ({form.body.length}/{PUSH_BODY_MAX})
            <textarea className="adm-modal-input adm-modal-textarea" maxLength={PUSH_BODY_MAX} value={form.body} onChange={e => set('body', e.target.value)} />
          </label>
          <label style={field}>Category
            <select className="adm-modal-input" value={form.category} onChange={e => set('category', e.target.value)}>
              <option value="service">Service (respects notifications switch)</option>
              <option value="promotional">Promotional (offers opt-in only)</option>
            </select>
          </label>
          {form.category === 'promotional' && (
            <div className="adm-push-note">Promotional pushes reach only users who explicitly opted in to offers (<code>notif.offers</code>). Reach is limited until the app records that choice; the recipient count below is exact.</div>
          )}
          <label style={field}>Audience
            <select className="adm-modal-input" value={form.audience} onChange={e => set('audience', e.target.value)}>
              {PUSH_AUDIENCES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
          {isSel ? (
            <PushUserPicker picked={picked} setPicked={changePicked} category={form.category} onToast={onToast} />
          ) : (
            <>
              <label style={field}>Language (optional)
                <select className="adm-modal-input" value={form.locale} onChange={e => set('locale', e.target.value)}>
                  <option value="">Any language</option>
                  {PUSH_LOCALES.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
              <div className="adm-push-note">Subscription tier filtering is not offered: <code>subscriptionTier</code> is empty on all users. Language only matches users whose app has recorded <code>notif.locale</code>.</div>
            </>
          )}
          <label style={field}>When tapped
            <select className="adm-modal-input" value={form.tapAction} onChange={e => set('tapAction', e.target.value)}>
              {PUSH_TAP_ACTIONS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
          <label style={field}>Image URL (optional, https)
            <input className="adm-modal-input" value={form.imageUrl} onChange={e => set('imageUrl', e.target.value)} placeholder="https://finaltable.io/email/coach-duke.png" />
          </label>
          {form.imageUrl && !pushImageOk(form.imageUrl) && <div className="adm-push-note" style={{ color: '#e66767' }}>Image must be a valid https URL.</div>}

          <div className="adm-push-actions">
            <button className="adm-refresh-btn" disabled={!valid || busy} onClick={checkRecipients}>Check recipients</button>
            <button className="adm-refresh-btn" disabled={!valid || busy} onClick={sendTest}>Send test to me</button>
            <button className="adm-email-send-btn" disabled={!valid || busy || !tested} onClick={review}>Review &amp; send</button>
          </div>
          {isSel && picked.length === 0 && <div className="adm-push-note">Pick at least one user.</div>}
          {!tested && valid && <div className="adm-push-note">Send a test to yourself first. Any edit requires a new test.</div>}
        </div>

        <div className="adm-push-side">
          <PushPhonePreview form={form} />
          {preview && (
            <div className="adm-push-note" style={{ maxWidth: 340, width: '100%' }}>
              {isSel ? (
                <><strong style={{ color: '#fff' }}>{preview.recipients}</strong> of {picked.length} selected {picked.length === 1 ? 'user' : 'users'} will receive this.</>
              ) : (
                <><strong style={{ color: '#fff' }}>{preview.recipients}</strong> will receive this ({preview.audienceMatched} match the audience of {preview.totalUsers} users).</>
              )}
              {Object.entries(preview.excluded).filter(([, n]) => n > 0).map(([k, n]) => (
                <div key={k}>{n} excluded: {PUSH_EXCLUDE_LABELS[k] || k}</div>
              ))}
              {preview.recipients > preview.maxRecipients && <div style={{ color: '#e66767' }}>Over the {preview.maxRecipients} per-send limit. Narrow the audience.</div>}
            </div>
          )}
        </div>
      </div>

      {confirm && (
        <div className="adm-push-confirm">
          <div style={{ color: '#fff', fontSize: 16, fontWeight: 600 }}>Send to {confirm.preview.recipients} {confirm.preview.recipients === 1 ? 'user' : 'users'}?</div>
          <div style={{ color: '#aaa', fontSize: 13 }}>
            “{form.title}” · {PUSH_AUDIENCES.find(a => a.value === form.audience).label}{!isSel && form.locale ? ` · ${form.locale}` : ''} · {form.category}. This cannot be undone.
          </div>
          {isSel && (() => {
            const ok = picked.filter(u => (confirm.preview.recipientUids || []).includes(u.uid))
            const skipped = picked.length - confirm.preview.recipients
            const ex = Object.entries(confirm.preview.excluded).filter(([, n]) => n > 0)
            return (
              <>
                <div style={{ color: '#ddd', fontSize: 13, overflowWrap: 'anywhere' }}>
                  To: {ok.slice(0, 10).map(pushUserName).join(', ')}{ok.length > 10 ? ` and ${ok.length - 10} more` : ''}
                </div>
                {skipped > 0 && (
                  <div className="adm-push-warn">
                    {skipped} picked {skipped === 1 ? 'user' : 'users'} cannot receive it: {ex.map(([k, n]) => `${n} ${(PUSH_EXCLUDE_LABELS[k] || k).toLowerCase()}`).join(', ')}.
                  </div>
                )}
              </>
            )
          })()}
          <div className="adm-push-actions">
            <button className="adm-refresh-btn" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
            <button className="adm-email-send-btn" disabled={busy || confirm.preview.recipients < 1 || confirm.preview.recipients > confirm.preview.maxRecipients} onClick={sendNow}>
              {busy ? 'Sending...' : `Send to ${confirm.preview.recipients} ${confirm.preview.recipients === 1 ? 'user' : 'users'}`}
            </button>
          </div>
        </div>
      )}

      <h2 style={{ color: '#fff', fontSize: 16, margin: '32px 0 12px' }}>Campaign history</h2>
      {historyLoading ? <div className="adm-loading">Loading...</div> : history.length === 0 ? (
        <div className="adm-empty" style={{ padding: 20 }}>No campaigns yet.</div>
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead><tr><th>Sent</th><th>Title</th><th>Audience</th><th>Delivered</th><th>Opened</th><th>Converted</th><th>Status</th></tr></thead>
            <tbody>
              {history.map(c => (
                <tr key={c.id}>
                  <td>{fmtWhen(c.createdAt)}</td>
                  <td>{c.title}</td>
                  <td>{(PUSH_AUDIENCES.find(a => a.value === c.audience) || {}).label || c.audience}{c.locale ? ` · ${c.locale}` : ''} · {c.category}</td>
                  <td>{c.sent}/{c.recipients}</td>
                  <td>{c.tapAction === 'daily_challenge' ? c.opened : '—'}</td>
                  <td>{c.tapAction === 'daily_challenge' ? c.converted : '—'}</td>
                  <td>{c.status}{c.canResume && (
                    <button className="adm-refresh-btn" style={{ marginLeft: 8 }} disabled={busy} onClick={() => resumeCampaign(c.id)}>Resume</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button className="adm-refresh-btn" style={{ marginTop: 12 }} onClick={loadHistory}>Refresh history</button>
    </>
  )
}

/* ══════════════════════════════════════════════
   DASHBOARD SHELL
   ══════════════════════════════════════════════ */

function Dashboard() {
  const [activeTab, setActiveTab] = useState('overview')
  const [toast, setToast] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [inboxCount, setInboxCount] = useState(0)

  const handleLogout = async () => { await signOutAdmin() }
  const showToast = useCallback((message, type) => setToast({ message, type, key: Date.now() }), [])

  // Poll inbox count
  const fetchInboxCount = useCallback(async () => {
    try {
      const [res, statusMap] = await Promise.all([
        fetch('/api/list-inbox?limit=50', await authInit()),
        getAllInboxStatuses()
      ])
      if (!res.ok) return
      const json = await res.json()
      const count = (json.data || []).filter(e => {
        const id = e.email_id || e.id
        const st = statusMap[id]
        const status = st?.status
        if (status === 'deleted' || status === 'archived') return false
        return !st?.read
      }).length
      setInboxCount(prev => {
        if (count > prev && prev > 0) {
          // New email arrived — flash title
          let flash = true
          const flashInterval = setInterval(() => {
            document.title = flash ? `(${count}) New email — FT Admin` : 'FT Admin'
            flash = !flash
          }, 1000)
          setTimeout(() => { clearInterval(flashInterval); document.title = count > 0 ? `(${count}) FT Admin` : 'FT Admin' }, 8000)
        }
        document.title = count > 0 ? `(${count}) FT Admin` : 'FT Admin'
        return count
      })
    } catch {}
  }, [])

  useEffect(() => {
    fetchInboxCount()
    const interval = setInterval(fetchInboxCount, 15000) // poll every 15s
    return () => { clearInterval(interval); document.title = 'FT Admin' }
  }, [fetchInboxCount])

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'users', label: 'Users' },
    { id: 'statistics', label: 'Statistics' },
    { id: 'notifications', label: 'Notifications' },
    { id: 'push', label: 'Send push' },
    { id: 'hands', label: 'Shared Hands' },
    { id: 'inbox', label: 'Inbox', badge: inboxCount || null },
    { id: 'email', label: 'Email' },
    { id: 'blog', label: 'Blog' },
  ]

  const selectTab = (id) => { setActiveTab(id); setMenuOpen(false) }

  return (
    <div className="adm-shell">
      {/* Mobile top bar */}
      <div className="adm-mobile-bar">
        <span className="adm-mobile-bar-title">FT Admin</span>
        <button className="adm-hamburger" onClick={() => setMenuOpen(o => !o)}>
          {menuOpen ? '✕' : '☰'}
        </button>
      </div>
      {menuOpen && <div className="adm-mobile-overlay" onClick={() => setMenuOpen(false)} />}
      <aside className={`adm-sidebar${menuOpen ? ' adm-sidebar-open' : ''}`}>
        <div className="adm-sidebar-logo">FT Admin</div>
        <nav className="adm-sidebar-nav">
          {tabs.map(t => (
            <button key={t.id} className={`adm-sidebar-item${activeTab === t.id ? ' active' : ''}`} onClick={() => selectTab(t.id)}>
              {t.label}
              {t.badge > 0 && <span className="adm-sidebar-badge">{t.badge}</span>}
            </button>
          ))}
        </nav>
        <button className="adm-sidebar-logout" onClick={handleLogout}>Log out</button>
      </aside>
      <main className="adm-main">
        {activeTab === 'overview' && <OverviewTab />}
        {activeTab === 'users' && <AppUsersTab onToast={showToast} />}
        {activeTab === 'statistics' && <StatisticsTab />}
        {activeTab === 'notifications' && <NotificationsTab />}
        {activeTab === 'push' && <PushTab onToast={showToast} />}
        {activeTab === 'hands' && <SharedHandsTab />}
        {activeTab === 'inbox' && <InboxTab onToast={showToast} onMarkRead={() => setInboxCount(prev => Math.max(0, prev - 1))} />}
        {activeTab === 'email' && <EmailTab onToast={showToast} />}
        {activeTab === 'blog' && <BlogTab onToast={showToast} />}
      </main>
      {toast && <Toast message={toast.message} type={toast.type} onDone={() => setToast(null)} key={toast.key} />}
    </div>
  )
}

export default function AdminPage() {
  const [authState, setAuthState] = useState('loading')

  useEffect(() => {
    return onAuthChange(user => {
      if (user && ADMIN_EMAILS.includes(user.email)) setAuthState('authenticated')
      else setAuthState('unauthenticated')
    })
  }, [])

  if (authState === 'loading') return (
    <div className="adm-login-wrap">
      <div className="adm-login-card" style={{ textAlign: 'center' }}>
        <p style={{ color: '#888' }}>Checking authentication…</p>
      </div>
    </div>
  )

  if (authState === 'unauthenticated') return <LoginScreen onLogin={() => setAuthState('authenticated')} />
  return <Dashboard />
}
