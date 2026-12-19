import client from './client'

export const getDashboard = async () => {
  const res = await client.get('/dashboard')
  return res.data
}

export const createMonitor = async (monitor) => {
  const res = await client.post('/monitors', monitor)
  return res.data
}

export const updateMonitor = async (id, monitor) => {
  const res = await client.put(`/monitors/${id}`, monitor)
  return res.data
}

export const setMonitorActive = async (id, isActive) => {
  const res = await client.patch(`/monitors/${id}/active`, { isActive })
  return res.data
}

export const deleteMonitor = async (id) => {
  await client.delete(`/monitors/${id}`)
}