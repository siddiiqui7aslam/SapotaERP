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

export const backofficeApi = {
  getClub: () => request('/api/admin/club'),
  getProfitCenters: () => request('/api/admin/profit-centers'),
  updateProfitCenter: (id, payload) =>
    request(`/api/admin/profit-centers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  getStaff: () => request('/api/admin/staff'),

  getMembers: () => request('/api/members'),
  getMemberDashboard: (id) => request(`/api/members/${id}/dashboard`),
  createMember: (payload) =>
    request('/api/members', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateMemberStatus: (id, payload) =>
    request(`/api/members/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  getBmsCalendar: () => request('/api/bms/calendar'),

  getTeeTimes: (playDate) =>
    request(`/api/golf/tee-times${playDate ? `?playDate=${encodeURIComponent(playDate)}` : ''}`),
  bookTeeTime: (payload) =>
    request('/api/golf/tee-times', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateTeeTimeStatus: (id, status) =>
    request(`/api/golf/tee-times/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  getRooms: () => request('/api/rooms'),
  getRoomReservations: () => request('/api/rooms/reservations'),
  bookRoom: (payload) =>
    request('/api/rooms/reservations', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateRoomStatus: (id, status) =>
    request(`/api/rooms/reservations/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  getBanquetVenues: () => request('/api/banquets/venues'),
  getFoodPackages: () => request('/api/banquets/food-packages'),
  getBanquetBookings: () => request('/api/banquets/bookings'),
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

  getCatalog: (profitCenterCode) =>
    request(`/api/catalog${profitCenterCode ? `?profitCenterCode=${encodeURIComponent(profitCenterCode)}` : ''}`),
  updateCatalogItem: (id, payload) =>
    request(`/api/catalog/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  getTables: () => request('/api/pos/tables'),
  getOrders: (profitCenterCode) =>
    request(`/api/pos/orders${profitCenterCode ? `?profitCenterCode=${encodeURIComponent(profitCenterCode)}` : ''}`),
  placeOrder: (payload) =>
    request('/api/pos/orders', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  closeOrder: (id, payload) =>
    request(`/api/pos/orders/${id}/close`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getPayments: (status) =>
    request(`/api/payments${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  reviewPayment: (id, payload) =>
    request(`/api/payments/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getApInvoices: () => request('/api/accounting/ap'),
  createApInvoice: (payload) =>
    request('/api/accounting/ap', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  processApInvoice: (id, payload) =>
    request(`/api/accounting/ap/${id}/process`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getGlSummary: () => request('/api/accounting/gl'),

  getGeoZones: () => request('/api/geospace/zones'),
  calibrateGeoZone: (id, payload) =>
    request(`/api/geospace/zones/${id}/calibrate`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  getTodaysArrivals: () => request('/api/geospace/arrivals/today'),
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