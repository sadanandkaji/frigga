import { useState, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getMonitor, getStats, getChecks, getIncidents } from '../api/monitors'
import { getErrorMessage } from '../api/client'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
} from 'recharts'

const formatDateTime = (isoString) => {
  try {
    const date = new Date(isoString)
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return isoString
  }
}

const formatDuration = (durationMs) => {
  if (!durationMs) return '—'
  const minutes = Math.floor(durationMs / 60000)
  if (minutes === 0) return `${Math.round(durationMs / 1000)}s`
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}

const statusColor = (status, isActive) => {
  if (!isActive) return '#6b7280'
  switch (status) {
    case 'up': return '#16a34a'
    case 'down': return '#dc2626'
    default: return '#6b7280'
  }
}

export default function MonitorDetail() {
  const { id } = useParams()
  const [monitor, setMonitor] = useState(null)
  const [stats, setStats] = useState(null)
  const [checks, setChecks] = useState([])
  const [incidents, setIncidents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [bannerError, setBannerError] = useState(null)
  const [loaded, setLoaded] = useState(false)

  const fetchData = async () => {
    try {
      setLoading(true)
      if (loaded) {
        setBannerError(null)
      } else {
        setError(null)
      }

      const [monitorRes, statsRes, checksRes, incidentsRes] = await Promise.all([
        getMonitor(id),
        getStats(id),
        getChecks(id, 100),
        getIncidents(id),
      ])

      setMonitor(monitorRes.monitor)
      setStats(statsRes)
      setChecks(checksRes.checks)
      setIncidents(incidentsRes.incidents)
      setLoaded(true)
      setLoading(false)
    } catch (err) {
      const errMsg = getErrorMessage(err)
      if (errMsg === 'Monitor not found') {
        setError('Monitor not found')
      } else if (!loaded) {
        setError(errMsg)
      } else {
        setBannerError(errMsg)
      }
      setLoading(false)
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchData()
    const timer = setInterval(fetchData, 30000)
    return () => clearInterval(timer)
  }, [])

  if (loading && !loaded) {
    return (
      <div className="dashboard">
        <h1>Monitor Detail</h1>
        <p>Loading…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="dashboard">
        <h1>Monitor Detail</h1>
        <div className="error-box">{error}</div>
        <Link to="/dashboard" className="btn btn-primary">
          ← Back to dashboard
        </Link>
      </div>
    )
  }

  if (!monitor) {
    return null
  }

  const isActive = !!monitor.isActive
  const lastStatus = monitor.lastStatus || 'pending'
  const badgeLabel = isActive ? lastStatus : 'Paused'
  const badgeColor = statusColor(lastStatus, isActive)

  const uptime24h = stats?.uptime24h ?? null
  const uptime7d = stats?.uptime7d ?? null
  const avgResponseTime24h = stats?.avgResponseTime24h ?? null
  const checks24h = stats?.checks24h ?? 0

  // Last 100 checks, reversed to oldest -> newest (oldest first)
  const chartData = [...checks]
    .slice(0, 100)
    .reverse()
    .map((c) => ({
      time: new Date(c.timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
      responseTimeMs: c.responseTimeMs,
      isUp: c.isUp,
    }))
  const failedChecks = chartData.filter((c) => !c.isUp)

  return (
    <div className="dashboard">
      <div className="dashboard-header">
        <Link to="/dashboard" className="btn btn-ghost">
          ← Back to dashboard
        </Link>
        <h1>Monitor Detail</h1>
      </div>

      <div className="monitor-info">
        <div className="monitor-name">{monitor.name}</div>
        <div className="monitor-url">{monitor.url}</div>
        <span
          className="status-badge"
          style={{ background: badgeColor }}
        >
          {badgeLabel}
        </span>
      </div>

      {bannerError && (
        <div className="error-box dashboard-error">
          <span>{bannerError}</span>
          <button className="btn btn-ghost" onClick={() => setBannerError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {stats?.openIncident && (
        <div
          className="error-box"
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#dc2626',
            padding: '0.75rem',
            borderRadius: '6px',
            marginBottom: '1rem',
          }}
        >
          Down since {formatDateTime(stats.openIncident.startedAt)} —{' '}
          {stats.openIncident.reason || 'No reason'}
        </div>
      )}

      <div className="stats-cards">
        <div className="stat-card">
          <div className="stat-label">Uptime 24h</div>
          <div className="stat-value">
            {uptime24h === null ? 'No data yet' : `${uptime24h}%`}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Uptime 7d</div>
          <div className="stat-value">
            {uptime7d === null ? 'No data yet' : `${uptime7d}%`}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Avg response 24h (ms)</div>
          <div className="stat-value">
            {avgResponseTime24h === null ? 'No data yet' : `${avgResponseTime24h} ms`}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Checks 24h</div>
          <div className="stat-value">
            {checks24h === 0 ? '0' : `${checks24h}`}
          </div>
        </div>
      </div>

      <div className="response-time-chart">
        <h2>Response Time</h2>
        {checks.length === 0 ? (
          <p>No checks yet</p>
        ) : (
          <ResponsiveContainer>
            <LineChart width="100%" height="300">
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="time" />
              <YAxis domain={[0, 'dataMax']} />
              <Tooltip />
              <Line type="monotone" dataKey="responseTimeMs" stroke="#16a34a" dot={false} />
              {failedChecks.length > 0 && (
                <Scatter data={failedChecks} x="time" y="responseTimeMs" fill="#dc2626" stroke="#dc2626" />
              )}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="incidents-table">
        <h2>Incidents</h2>
        {incidents.length === 0 ? (
          <p>No incidents</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Started</th>
                <th>Resolved</th>
                <th>Duration</th>
                <th>Reason</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((incident, index) => (
                <tr key={index}>
                  <td>{formatDateTime(incident.startedAt)}</td>
                  <td>{incident.status === 'open' ? 'Ongoing' : 'Resolved'}</td>
                  <td>{formatDuration(incident.durationMs)}</td>
                  <td>{incident.reason || 'No reason'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
