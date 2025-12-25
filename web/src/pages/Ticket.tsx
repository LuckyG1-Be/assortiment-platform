import { useEffect, useState } from 'react'
import { api } from '../api'
import { SUBSTEP_OPTIONS, STATUS_COLUMNS } from '../constants'
import { useParams } from 'react-router-dom'

type Ticket = any
type Substep = any

export default function TicketPage() {
  const { id } = useParams()
  const [data, setData] = useState<any>(null)
  const [err, setErr] = useState<string|null>(null)
  const [users, setUsers] = useState<Array<{id:string, username:string}>>([])

  async function load() {
    setErr(null)
    const d = await api(`/tickets/${id}`)
    setData(d)
    const u = await api('/users')
    setUsers(u.users || [])
  }

  useEffect(() => { load().catch(e=>setErr(e?.data?.error || e.message)) }, [id])

  async function start() {
    await api(`/tickets/${id}`, { method:'PATCH', body: JSON.stringify({ start: true }) })
    await load()
  }

  async function setOwners(ownerIds: string[]) {
    await api(`/tickets/${id}`, { method:'PATCH', body: JSON.stringify({ ownerIds }) })
    await load()
  }

  async function updateSubstep(substepId: string, kind: string, detailState: string) {
    await api(`/substeps/${substepId}`, { method:'PATCH', body: JSON.stringify({ detailState }) })
    await load()
  }

  if (err) return <div className="container"><div className="card" style={{padding:16}}>Error: {err}</div></div>
  if (!data) return <div className="container"><div className="card" style={{padding:16}}>Loading…</div></div>

  const t: Ticket = data.ticket
  const subs: Substep[] = data.substeps || []
  const owners: Array<{id:string, username:string}> = data.owners || []
  const audit = data.audit || []

  const allOwnerIds = owners.map(o=>o.id)

  return (
    <div className="container">
      <div className="row" style={{justifyContent:'space-between', marginTop:12}}>
        <div>
          <h2 style={{margin:'0 0 6px 0'}}>{t.article_number} — {t.article_name}</h2>
          <div className="row" style={{flexWrap:'wrap'}}>
            <span className="badge">{t.request_type}</span>
            <span className="badge status">{STATUS_COLUMNS.find(s=>s.key===t.status)?.label || t.status}</span>
          </div>
        </div>
        <div className="row">
          {t.status === 'NIEUWE_AANVRAAG' && <button className="btn primary" onClick={start}>Start (→ Informatie)</button>}
        </div>
      </div>

      <div className="grid cols-3" style={{marginTop:12}}>
        {/* Left: details */}
        <div className="card" style={{padding:12}}>
          <div style={{fontWeight:800, marginBottom:8}}>Aanvraagdetails</div>
          <div className="small"><b>Type:</b> {t.request_type}</div>
          <div className="small"><b>Status:</b> {t.status}</div>
          <div className="small"><b>Categorie:</b> {t.category || '—'}</div>
          <div className="small"><b>Prioriteit:</b> {t.priority}</div>
          <div className="small"><b>Created:</b> {t.created_at}</div>
          <div className="small" style={{marginTop:10}}><b>Payload</b></div>
          <pre style={{whiteSpace:'pre-wrap', fontSize:12, background:'#f9fafb', padding:10, borderRadius:10, border:'1px solid #eef2f7'}}>{t.payload ? JSON.stringify(JSON.parse(t.payload), null, 2) : '{}'}</pre>

          <div style={{fontWeight:800, margin:'12px 0 8px'}}>Owners</div>
          <OwnerPicker users={users} selectedIds={allOwnerIds} onChange={setOwners} />
        </div>

        {/* Middle: substeps */}
        <div className="card" style={{padding:12}}>
          <div style={{fontWeight:800, marginBottom:8}}>Substappen (parallel)</div>
          <div className="grid">
            {subs.map(s => (
              <div key={s.id} className="card" style={{padding:10, border:'1px solid #e5e7eb'}}>
                <div className="row" style={{justifyContent:'space-between'}}>
                  <div style={{fontWeight:800}}>{s.kind}</div>
                  <span className={"badge " + (s.state === 'WAITING_EXTERNAL' ? 'blocked' : '')}>{s.state}</span>
                </div>
                <div style={{marginTop:8}}>
                  <label>Detailstatus</label>
                  <select className="input" value={s.detail_state} onChange={e=>updateSubstep(s.id, s.kind, e.target.value)}>
                    {(SUBSTEP_OPTIONS[s.kind] || ['TO DO','OK']).map(opt => <option key={opt} value={opt}>{opt}</option>)}
                  </select>
                </div>
                <div className="row" style={{marginTop:8}}>
                  <button className="btn" type="button" onClick={()=>updateSubstep(s.id, s.kind, 'OK')}>Zet OK</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: audit */}
        <div className="card" style={{padding:12}}>
          <div style={{fontWeight:800, marginBottom:8}}>Logboek</div>
          <div className="grid">
            {audit.length === 0 && <div className="small">—</div>}
            {audit.map((a: any) => (
              <div key={a.id} className="card" style={{padding:10, border:'1px solid #eef2f7', background:'#f9fafb'}}>
                <div className="small"><b>{a.action_type}</b> · {a.created_at}</div>
                <div className="small">actor: {a.actor_user_id}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function OwnerPicker({ users, selectedIds, onChange }:{ users:any[], selectedIds:string[], onChange:(ids:string[])=>void }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <div className="row" style={{flexWrap:'wrap', marginBottom:8}}>
        {selectedIds.length === 0 && <span className="small">—</span>}
        {selectedIds.map(id => {
          const u = users.find(x=>x.id===id)
          return <span key={id} className="badge">{u?.username || id}</span>
        })}
      </div>
      <button className="btn" type="button" onClick={()=>setOpen(o=>!o)}>{open ? 'Sluit' : 'Wijzig owners'}</button>
      {open && (
        <div style={{marginTop:8}} className="grid">
          {users.map(u => {
            const checked = selectedIds.includes(u.id)
            return (
              <label key={u.id} style={{display:'flex', gap:8, alignItems:'center'}}>
                <input type="checkbox" checked={checked} onChange={(e)=>{
                  const next = e.target.checked ? [...selectedIds, u.id] : selectedIds.filter(x=>x!==u.id)
                  onChange(next)
                }} />
                <span className="small">{u.username}</span>
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}
