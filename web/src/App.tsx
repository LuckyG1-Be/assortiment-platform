import { Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { api } from './api'
import Login from './pages/Login'
import Board from './pages/Board'
import Ticket from './pages/Ticket'
import NewRequest from './pages/NewRequest'

type User = { id: string, username: string } | null

export default function App() {
  const [user, setUser] = useState<User>(null)
  const [loading, setLoading] = useState(true)
  const nav = useNavigate()

  useEffect(() => {
    api('/auth/me').then(r => setUser(r.user)).finally(() => setLoading(false))
  }, [])

  async function logout() {
    await api('/auth/logout', { method: 'POST', body: '{}' })
    setUser(null)
    nav('/login')
  }

  if (loading) return <div className="container"><div className="card" style={{padding:16}}>Loading…</div></div>

  return (
    <>
      <div className="nav">
        <div className="container">
          <div className="row" style={{gap:16}}>
            <div className="h1">Assortiment Platform</div>
            {user && (
              <>
                <Link to="/app/board" className="small">Board</Link>
                <Link to="/app/new" className="small">Nieuwe aanvraag</Link>
              </>
            )}
          </div>
          <div className="row">
            {user ? (
              <>
                <span className="small">{user.username}</span>
                <button className="btn" onClick={logout}>Logout</button>
              </>
            ) : (
              <Link to="/login" className="btn">Login</Link>
            )}
          </div>
        </div>
      </div>

      <Routes>
        <Route path="/" element={<Navigate to={user ? "/app/board" : "/login"} />} />
        <Route path="/login" element={<Login onAuthed={(u)=>setUser(u)} />} />
        <Route path="/app/board" element={user ? <Board /> : <Navigate to="/login" />} />
        <Route path="/app/new" element={user ? <NewRequest /> : <Navigate to="/login" />} />
        <Route path="/app/tickets/:id" element={user ? <Ticket /> : <Navigate to="/login" />} />
        <Route path="*" element={<div className="container"><div className="card" style={{padding:16}}>Not found</div></div>} />
      </Routes>
    </>
  )
}
