import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { REQUEST_TYPES, STATUS_COLUMNS } from '../constants'
import { Link } from 'react-router-dom'

type Card = {
  id: string
  request_type: string
  status: string
  article_number: string
  article_name: string
  category?: string
  priority: string
  created_at: string
  progress: { ok: number, total: number }
  blocker: null | { kind: string, detail_state: string }
  owners: Array<{ id: string, username: string }>
}

function typeLabel(key: string) {
  return REQUEST_TYPES.find(t=>t.key===key)?.label || key
}

export default function Board() {
  const [tickets, setTickets] = useState<Card[]>([])
  const [err, setErr] = useState<string|null>(null)

  const [filterType, setFilterType] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [onlyBlocked, setOnlyBlocked] = useState(false)

  async function load() {
    setErr(null)
    const params = new URLSearchParams()
    if (filterType) params.set('requestType', filterType)
    if (filterStatus) params.set('status', filterStatus)
    if (onlyBlocked) params.set('blocked', 'true')
    const q = params.toString() ? `?${params.toString()}` : ''
    const r = await api('/tickets' + q)
    setTickets(r.tickets || [])
  }

  useEffect(() => { load().catch(e=>setErr(e?.data?.error||e.message)) }, [filterType, filterStatus, onlyBlocked])

  const grouped = useMemo(() => {
    const byType: Record<string, Card[]> = {}
    for (const t of tickets) (byType[t.request_type] ||= []).push(t)
    return byType
  }, [tickets])

  return (
    <div className="container">
      <div className="row" style={{justifyContent:'space-between'}}>
        <div>
          <h2 style={{margin:'12px 0'}}>Board</h2>
          <div className="small">Kolommen = processtap, swimlanes = type aanvraag</div>
        </div>
        <Link to="/app/new" className="btn primary">Nieuwe aanvraag</Link>
      </div>

      <div className="card" style={{padding:12, marginTop:12}}>
        <div className="grid cols-3">
          <div>
            <label>Type aanvraag</label>
            <select className="input" value={filterType} onChange={e=>setFilterType(e.target.value)}>
              <option value="">Alle types</option>
              {REQUEST_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label>Status</label>
            <select className="input" value={filterStatus} onChange={e=>setFilterStatus(e.target.value)}>
              <option value="">Alle statussen</option>
              {STATUS_COLUMNS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label>&nbsp;</label>
            <button className="btn" onClick={()=>setOnlyBlocked(v=>!v)}>{onlyBlocked ? 'Toon alles' : 'Toon enkel blocked'}</button>
          </div>
        </div>
        {err && <div style={{marginTop:10}} className="small">Error: {err}</div>}
      </div>

      {/* Swimlanes */}
      <div style={{marginTop:12}} className="grid" >
        {REQUEST_TYPES.map(rt => {
          const lane = grouped[rt.key] || []
          // create columns map
          const cols: Record<string, Card[]> = {}
          for (const s of STATUS_COLUMNS) cols[s.key] = []
          for (const t of lane) (cols[t.status] ||= []).push(t)

          return (
            <div key={rt.key} className="card" style={{padding:12}}>
              <div className="row" style={{justifyContent:'space-between'}}>
                <div className="row">
                  <span className="badge">{rt.label}</span>
                  <span className="small">{lane.length} tickets</span>
                </div>
              </div>

              <div className="grid cols-3" style={{marginTop:12}}>
                {STATUS_COLUMNS.map(col => (
                  <div key={col.key} className="card" style={{padding:10, background:'#f9fafb', border:'1px solid #eef2f7'}}>
                    <div className="small" style={{fontWeight:700, marginBottom:8}}>{col.label}</div>
                    <div className="grid">
                      {(cols[col.key] || []).map(t => <TicketCard key={t.id} t={t} />)}
                      {(cols[col.key] || []).length === 0 && <div className="small">—</div>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function TicketCard({ t }: { t: Card }) {
  const pct = t.progress.total ? Math.round((t.progress.ok / t.progress.total) * 100) : 0
  return (
    <Link to={`/app/tickets/${t.id}`} style={{textDecoration:'none'}}>
      <div className="card" style={{padding:10, border:'1px solid #e5e7eb'}}>
        <div className="row" style={{justifyContent:'space-between'}}>
          <div style={{fontWeight:800}}>{t.article_number}</div>
          <span className="badge status">{t.status.replace('_',' ')}</span>
        </div>
        <div className="small" style={{marginTop:4}}>{t.article_name}</div>

        <div className="row" style={{marginTop:8, justifyContent:'space-between'}}>
          <div className="small">Progress: {t.progress.ok}/{t.progress.total} ({pct}%)</div>
          {t.blocker && <span className="badge blocked">Wacht op {t.blocker.kind}: {t.blocker.detail_state}</span>}
        </div>

        <div className="row" style={{marginTop:8, flexWrap:'wrap'}}>
          {t.owners.slice(0,3).map(o => <span key={o.id} className="badge">{o.username}</span>)}
          {t.owners.length > 3 && <span className="badge">+{t.owners.length-3}</span>}
        </div>
      </div>
    </Link>
  )
}
