import { useMemo, useState } from 'react'
import { api } from '../api'
import { REQUEST_TYPES } from '../constants'
import { useNavigate } from 'react-router-dom'

function fieldsFor(type: string) {
  // Minimal MVP: we keep payload flexible; packshot only as "available" status in payload.
  switch (type) {
    case 'NIEUW_ARTIKEL':
      return ['ACG','WG','MB','Mutatie','VervangtReferentieArtikel','LivegangVanaf','PackshotsBeschikbaar','Omschrijving']
    case 'TIJDELIJK_ASSORTIMENT':
      return ['ACG','WG','MB','Mutatie','TypeTijdelijkAssortiment','LivegangVanaf','LivegangTot','PackshotsBeschikbaar','Omschrijving']
    case 'WIJZIGING_PRODUCTINFO':
      return ['TypeWijziging','Omschrijving']
    case 'LABEL_WIJZIGEN':
      return ['TypeLabel','Omschrijving']
    case 'PACKSHOT_NIEUW':
      return ['TypeWijziging','PackshotsBeschikbaar','Omschrijving']
    case 'REGIO_WIJZIGEN':
      return ['RegionaleWijziging','Omschrijving']
    case 'OFFLINE_HALEN':
      return ['Omschrijving']
    case 'ANDERE':
    default:
      return ['Omschrijving']
  }
}

export default function NewRequest() {
  const [requestType, setRequestType] = useState('NIEUW_ARTIKEL')
  const [articleNumber, setArticleNumber] = useState('')
  const [articleName, setArticleName] = useState('')
  const [category, setCategory] = useState('')
  const [priority, setPriority] = useState('NORMAL')
  const [payload, setPayload] = useState<Record<string, any>>({})
  const [err, setErr] = useState<string|null>(null)
  const nav = useNavigate()

  const fields = useMemo(()=>fieldsFor(requestType), [requestType])

  function updatePayload(k: string, v: any) {
    setPayload(p => ({...p, [k]: v}))
  }

  async function submit(e: any) {
    e.preventDefault()
    setErr(null)
    try {
      const r = await api('/tickets', {
        method: 'POST',
        body: JSON.stringify({
          requestType,
          articleNumber,
          articleName,
          category: category || null,
          priority,
          payload,
        }),
      })
      nav(`/app/tickets/${r.id}`)
    } catch (e: any) {
      setErr(e?.data?.error || e.message)
    }
  }

  return (
    <div className="container">
      <h2 style={{margin:'12px 0'}}>Nieuwe aanvraag</h2>
      <div className="card" style={{padding:16}}>
        {err && <div className="card" style={{padding:12, border:"1px solid #fecaca", background:"#fff1f2"}}>{err}</div>}

        <form onSubmit={submit} className="grid cols-2" style={{marginTop:12}}>
          <div>
            <label>Type aanvraag</label>
            <select className="input" value={requestType} onChange={e=>{ setRequestType(e.target.value); setPayload({}) }}>
              {REQUEST_TYPES.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </div>

          <div>
            <label>Prioriteit</label>
            <select className="input" value={priority} onChange={e=>setPriority(e.target.value)}>
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </select>
          </div>

          <div>
            <label>Artikelnummer</label>
            <input className="input" value={articleNumber} onChange={e=>setArticleNumber(e.target.value)} />
          </div>

          <div>
            <label>Artikelnaam</label>
            <input className="input" value={articleName} onChange={e=>setArticleName(e.target.value)} />
          </div>

          <div style={{gridColumn:'1 / -1'}}>
            <label>Categorie (optioneel)</label>
            <input className="input" value={category} onChange={e=>setCategory(e.target.value)} />
          </div>

          <div style={{gridColumn:'1 / -1'}}>
            <div className="small" style={{fontWeight:800, marginTop:6}}>Type-specifieke velden</div>
          </div>

          {fields.map((f) => (
            <div key={f} style={{gridColumn: f==='Omschrijving' ? '1 / -1' : undefined}}>
              <label>{f}</label>
              {f === 'Omschrijving' ? (
                <textarea className="input" rows={4} value={payload[f] || ''} onChange={e=>updatePayload(f, e.target.value)} />
              ) : f.toLowerCase().includes('packshotsbeschikbaar') ? (
                <select className="input" value={payload[f] || ''} onChange={e=>updatePayload(f, e.target.value)}>
                  <option value="">—</option>
                  <option value="Ja">Ja</option>
                  <option value="Nee">Nee</option>
                </select>
              ) : (
                <input className="input" value={payload[f] || ''} onChange={e=>updatePayload(f, e.target.value)} />
              )}
            </div>
          ))}

          <div style={{gridColumn:'1 / -1'}} className="row">
            <button className="btn primary" type="submit">Aanvraag indienen</button>
            <button className="btn" type="button" onClick={()=>nav('/app/board')}>Annuleer</button>
          </div>
        </form>
      </div>
    </div>
  )
}
