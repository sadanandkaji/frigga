import { useState } from 'react'
import { createMonitor, updateMonitor } from '../api/monitors'
import { getErrorMessage } from '../api/client'

const MonitorForm = ({ initialData, onClose, onSuccess }) => {
  const isEditing = !!initialData

  const [name, setName] = useState(initialData ? (initialData.name || '') : '')
  const [url, setUrl] = useState(initialData ? (initialData.url || '') : '')
  const [intervalSeconds, setIntervalSeconds] = useState(initialData ? (initialData.interval || 300) : 300)
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')

  const validate = () => {
    const newErrors = {}
    const trimmedName = name.trim()
    if (trimmedName.length < 1 || trimmedName.length > 100) {
      newErrors.name = 'Name must be between 1 and 100 characters'
    }
    if (!/^https?:\/\//i.test(url)) {
      newErrors.url = 'URL must start with http:// or https://'
    }
    const intervalNum = parseInt(intervalSeconds, 10)
    if (isNaN(intervalNum) || !Number.isInteger(intervalNum) || intervalNum < 60 || intervalNum > 86400) {
      newErrors.interval = 'Interval must be an integer between 60 and 86400 seconds'
    }
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSubmitError('')
    if (!validate()) return

    setSubmitting(true)
    try {
      const payload = { name: name.trim(), url: url.trim(), interval: parseInt(intervalSeconds, 10) }
      if (isEditing) {
        await updateMonitor(initialData._id, payload)
      } else {
        await createMonitor(payload)
      }
      onSuccess()
      onClose()
    } catch (err) {
      setSubmitError(getErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>{isEditing ? 'Edit monitor' : 'Add monitor'}</h2>
        <form onSubmit={handleSubmit} className="form">
          <div className="form-group">
            <label htmlFor="name">Name</label>
            <input
              id="name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={submitting}
              maxLength={100}
              placeholder="My website"
            />
            {errors.name && <span className="field-error">{errors.name}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="url">URL</label>
            <input
              id="url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={submitting}
              placeholder="https://example.com"
            />
            {errors.url && <span className="field-error">{errors.url}</span>}
          </div>
          <div className="form-group">
            <label htmlFor="interval">Check interval (seconds)</label>
            <input
              id="interval"
              type="number"
              value={intervalSeconds}
              onChange={(e) => setIntervalSeconds(e.target.value)}
              disabled={submitting}
              min={60}
              max={86400}
            />
            {errors.interval && <span className="field-error">{errors.interval}</span>}
            <p className="field-hint">Between 60 and 86400 seconds (1 min – 24 h)</p>
          </div>
          {submitError && <div className="error-box">{submitError}</div>}
          <div className="form-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : isEditing ? 'Save changes' : 'Add monitor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default MonitorForm