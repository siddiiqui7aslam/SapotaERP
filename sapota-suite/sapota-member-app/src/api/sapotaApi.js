export const API_BASE = ''

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {})
    },
    ...options
  })

  const text = await res.text()
  const data = text ? JSON.parse(text) : null

  if (!res.ok) {
    throw new Error(data?.error || data?.message || `Request failed (${res.status})`)
  }

  return data
}

export const sapotaApi = {

  getMembers: () => request('/api/members'),
  calibrateGeoZone: (zoneId, payload) =>
    request(`/api/geospace/zones/${zoneId}/calibrate`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  getMemberDashboard: (memberId) => request(`/api/members/${memberId}/dashboard`),
  getCatalog: (profitCenterCode) =>
    request(`/api/catalog${profitCenterCode ? `?profitCenterCode=${encodeURIComponent(profitCenterCode)}` : ''}`),
  getRooms: () => request('/api/rooms'),
  getBanquetVenues: () => request('/api/banquets/venues'),
  getFoodPackages: () => request('/api/banquets/food-packages'),
  getGeoZones: () => request('/api/geospace/zones'),

  bookTeeTime: (payload) =>
    request('/api/golf/tee-times', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  bookRoom: (payload) =>
    request('/api/rooms/reservations', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getBanquetQuote: (payload) =>
    request('/api/banquets/quote', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  bookBanquet: (payload) =>
    request('/api/banquets/bookings', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  placeOrder: (payload) =>
    request('/api/pos/orders', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  submitPayment: (payload) =>
    request('/api/payments', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  sendGeoPing: (payload) =>
    request('/api/geospace/ping', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  resetGeoCooldown: (payload) =>
    request('/api/geospace/cooldown/reset', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  jarvisChat: (payload) =>
    request('/api/jarvis/chat', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  jarvisConfirm: (payload) =>
    request('/api/jarvis/confirm', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  jarvisTranscribe: (audioBlob) => {
    const formData = new FormData()
    formData.append('file', audioBlob, 'voice.webm')
    return request('/api/jarvis/transcribe', {
      method: 'POST',
      body: formData
    })
  }
}