import { Link, Outlet } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

export const Layout = () => {
  const { user, logout } = useAuth()

  return (
    <div className="app-shell">
      <header className="top-bar">
        <Link to="/" className="brand">PulseWatch</Link>
        <div className="user-info">
          {user && <span className="username">{user.username}</span>}
          <button className="btn btn-ghost" onClick={logout}>Log out</button>
        </div>
      </header>
      <Outlet />
    </div>
  )
}
