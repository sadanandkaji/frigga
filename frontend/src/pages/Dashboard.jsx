import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getDashboard, setMonitorActive, deleteMonitor } from '../api/monitors'
import { getErrorMessage } from '../api/client'
import MonitorForm from '../components/MonitorForm'

const formatInterval = (seconds) => {
  if (seconds % 3600 === 0) return `every ${seconds / 3600} h`
  if (seconds % 60 === 0) return `every ${seconds / 60} min`
  return `every ${seconds} s`
}

const formatLastChecked = (iso) => {
  if (!iso) return 'Never'
  const date = new Date(iso)
  if (isNaN(date.getTime())) return 'Never'
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000)
  if (diffMin < 1) return 'Just now'
  return `${diffMin} min ago`
}

const statusColor = (status) => {
  switch (status) {
    case 'up': return '#16a34a'
    case 'down': return '#dc2626'
    default: return '#6b7280'
  }
}

const Dashboard = () => {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [openForm, setOpenForm] = useState(false)
  const [editing, setEditing] = useState(null)

  const fetchDashboard = async () => {
    try {
      const res = await getDashboard()
      setData(res)
      setError(null)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchDashboard()
    const timer = setInterval(fetchDashboard, 30000)
    return () => clearInterval(timer)
  }, [])

  const handleCreate = () => {
    setEditing(null)
    setOpenForm(true)
  }

  const handleEdit = (monitor) => {
    setEditing(monitor)
    setOpenForm(true)
  }

  const handleClose = () => {
    setOpenForm(false)
    setEditing(null)
  }

  const handleSuccess = () => {
    fetchDashboard()
  }

  const handleToggle = async (id, isActive) => {
    try {
      await setMonitorActive(id, !isActive)
      fetchDashboard()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this monitor?')) return
    try {
      await deleteMonitor(id)
      fetchDashboard()
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const handleRetry = () => {
    fetchDashboard()
  }

  if (loading) {
    return (
      <div className="dashboard">
        <h1>Dashboard</h1>
        <p>Loading…</p>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="dashboard">
        <h1>Dashboard</h1>
        <div className="error-box">{error}</div>
        <button className="btn btn-primary" onClick={handleRetry}>Retry</button>
      </div>
    )
  }

  const { summary, monitors } = data

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <h1>Dashboard</h1>
        <button className="btn btn-primary" onClick={handleCreate}>Add monitor</button>
      </div>

      {error && (
        <div className="error-box dashboard-error">
          <span>{error}</span>
          <button className="btn btn-ghost" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}

      <div className="summary-row">
        <div className="summary-card">
          <div className="summary-value">{summary.total}</div>
          <div className="summary-label">Total</div>
        </div>
        <div className="summary-card">
          <div className="summary-value" style={{ color: '#16a34a' }}>{summary.up}</div>
          <div className="summary-label">Up</div>
        </div>
        <div className="summary-card">
          <div className="summary-value" style={{ color: '#dc2626' }}>{summary.down}</div>
          <div className="summary-label">Down</div>
        </div>
        <div className="summary-card">
          <div className="summary-value">{summary.paused}</div>
          <div className="summary-label">Paused</div>
        </div>
        <div className="summary-card">
          <div className="summary-value">{summary.pending}</div>
          <div className="summary-label">Pending</div>
        </div>
      </div>

      {monitors.length === 0 ? (
        <div className="empty-state">
          <p>No monitors yet — add your first one</p>
          <button className="btn btn-primary" onClick={handleCreate}>Add monitor</button>
        </div>
      ) : (
        <div className="monitors-list">
          {monitors.map((monitor) => {
            const isPaused = !monitor.isActive
            const badgeLabel = isPaused ? 'Paused' : monitor.lastStatus
            const badgeColor = statusColor(isPaused ? 'paused' : monitor.lastStatus)
            const uptimeText = monitor.uptime24h === null
              ? 'No data yet'
              : `${monitor.uptime24h}%`
            return (
              <div className="monitor-card" key={monitor._id}>
                <div className="card-header">
                  <Link to={`/monitors/${monitor._id}`} className="card-name">
                    {monitor.name}
                  </Link>
                  <span className="status-badge" style={{ background: badgeColor }}>
                    {badgeLabel}
                  </span>
                </div>
                <div className="card-body">
                  <div className="card-row">
                    <span className="card-label">URL</span>
                    <span className="card-value">{monitor.url}</span>
                  </div>
                  <div className="card-row">
                    <span className="card-label">Interval</span>
                    <span className="card-value">{formatInterval(monitor.interval)}</span>
                  </div>
                  <div className="card-row">
                    <span className="card-label">Uptime 24h:</span>
                    <span className="card-value">{uptimeText}</span>
                  </div>
                  <div className="card-row">
                    <span className="card-label">Last checked:</span>
                    <span className="card-value">{formatLastChecked(monitor.lastCheckedAt)}</span>
                  </div>
                </div>
                <div className="card-actions">
                  <button className="btn btn-ghost" onClick={() => handleEdit(monitor)}>
                    Edit
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() => handleToggle(monitor._id, monitor.isActive)}
                  >
                    {monitor.isActive ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    className="btn btn-ghost"
                    style={{ color: '#dc2626' }}
                    onClick={() => handleDelete(monitor._id)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {openForm && (
        <MonitorForm
          initialData={editing}
          onClose={handleClose}
          onSuccess={handleSuccess}
        />
      )}
    </div>
  )
}

export default Dashboard
