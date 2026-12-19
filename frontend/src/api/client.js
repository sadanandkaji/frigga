import axios from 'axios'

const TOKEN_KEY = 'pulsewatch_token'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

const client = axios.create({
  baseURL: '/api',
})

client.interceptors.request.use((config) => {
  const token = tokenStore.get()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let unauthorizedHandler = () => {}

client.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      unauthorizedHandler()
    }
    return Promise.reject(error)
  }
)

export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = handler
}

export const getErrorMessage = (error) => {
  if (error.response) {
    const data = error.response.data || {}
    if (Array.isArray(data.details)) {
      return data.details.map((d) => d.message).filter(Boolean).join('. ')
    }
    if (data.error) {
      return data.error
    }
    // No error field and no details array (e.g., Vite proxy answering when backend is down)
    return 'Cannot reach the server. Is the backend running?'
  }
  return 'Cannot reach the server. Is the backend running?'
}

export default client
