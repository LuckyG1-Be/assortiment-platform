import { useState } from 'react'
import { api } from '../api'
import { useNavigate } from 'react-router-dom'

export default function Login({ onAuthed }: { onAuthed: (u: any)=>void }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'login'|'register'>('login')
  const [err, setErr] = useState<string|null>(null)
  const nav = useNavigate()

  async function submit(e: any) {
    e.preventDefault()
    setErr(null)
    try {
      if (mode === 'register') {
        await api('/auth/register', { method: 'POST', body: JSON.stringify({ username, password }) })
      }
      const r = await api('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
      onAuthed(r.user)
      nav('/app/board')
    } catch (e: any) {
      setErr(e?.data?.error || e.message)
    }
  }

  return (
    <div className="container">
      <div className="card" style={{padding:16, maxWidth:420, margin:"24px auto"}}>
        <h2 style={{marginTop:0}}>{mode === 'login' ? 'Login' : 'Register (only if 0 users exist)'}</h2>
        <p className="small" style={{marginTop:-8}}>Publiek bereikbaar maar beveiligd. Cookies zijn HttpOnly.</p>
        {err && <div className="card" style={{padding:12, border:"1px solid #fecaca", background:"#fff1f2"}}>{err}</div>}
        <form onSubmit={submit} className="grid" style={{marginTop:12}}>
          <div>
            <label>Username</label>
            <input className="input" value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" />
          </div>
          <div>
            <label>Password (min 8)</label>
            <input className="input" type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode==='login'?'current-password':'new-password'} />
          </div>
          <button className="btn primary" type="submit">{mode==='login'?'Login':'Register + Login'}</button>
        </form>
        <div className="row" style={{justifyContent:'space-between', marginTop:12}}>
          <button className="btn" onClick={()=>setMode(mode==='login'?'register':'login')}>
            {mode==='login'?'Need first user? Register':'Back to login'}
          </button>
        </div>
      </div>
    </div>
  )
}
