import { useCallback, useEffect, useMemo, useState } from 'react'
import * as signalR from '@microsoft/signalr'
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  BedDouble,
  Bell,
  CheckCircle2,
  Compass,
  CreditCard,
  Flag,
  LayoutGrid,
  Minus,
  PartyPopper,
  Plus,
  Receipt,
  ShoppingBag,
  Smartphone,
  UtensilsCrossed
} from 'lucide-react'
import { API_BASE, sapotaApi } from './api/sapotaApi'
import GeospaceDrawer from './components/GeospaceDrawer'
import JarvisDeck from './components/JarvisDeck'
import LiveGpsTracker from './components/LiveGpsTracker'

const TABS = [
  { id: 'hub', label: 'Club Hub', icon: LayoutGrid },
  { id: 'golf', label: 'Golf', icon: Flag },
  { id: 'dining', label: 'Dining', icon: UtensilsCrossed },
  { id: 'villas', label: 'Villas', icon: BedDouble },
  { id: 'proshop', label: 'Pro Shop', icon: ShoppingBag },
  { id: 'events', label: 'Events', icon: PartyPopper },
  { id: 'folio', label: 'Folio & Pay', icon: Receipt }
]

const TEE_SLOTS = [
  '06:30',
  '07:00',
  '07:30',
  '08:00',
  '08:30',
  '09:00',
  '10:00',
  '11:30',
  '13:30',
  '15:00'
]

const money = (v) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(v || 0))

const todayIso = (offsetDays = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return d.toISOString().slice(0, 10)
}

export default function App() {
  const [members, setMembers] = useState([])
  const [selectedMemberId, setSelectedMemberId] = useState(1)
  const [dashboard, setDashboard] = useState(null)
  const [fnbItems, setFnbItems] = useState([])
  const [rposItems, setRposItems] = useState([])
  const [rooms, setRooms] = useState([])
  const [venues, setVenues] = useState([])
  const [foodPackages, setFoodPackages] = useState([])
  const [zones, setZones] = useState([])

  const [activeTab, setActiveTab] = useState('hub')
  const [geoOpen, setGeoOpen] = useState(false)
  const [mobileMode, setMobileMode] = useState(
    () => new URLSearchParams(window.location.search).get('mobile') === '1'
  )
  const [arrivalBanner, setArrivalBanner] = useState(null)
  const [toast, setToast] = useState(null)
  const [busy, setBusy] = useState(false)

  const [golfForm, setGolfForm] = useState({
    playDate: todayIso(1),
    slotTime: '07:30',
    playersCount: 2,
    cartRequested: true,
    rentalGear: ''
  })

  const [fnbCart, setFnbCart] = useState({})
  const [fnbTip, setFnbTip] = useState(10)
  const [fnbNotes, setFnbNotes] = useState('')
  const [fnbCategory, setFnbCategory] = useState('All')

  const [rposCart, setRposCart] = useState({})
  const [rposCategory, setRposCategory] = useState('All')

  const [roomForm, setRoomForm] = useState({
    roomId: 1,
    checkInDate: todayIso(2),
    checkOutDate: todayIso(4),
    guestsCount: 2
  })

  const [eventForm, setEventForm] = useState({
    venueId: 1,
    foodPackageId: 3,
    eventTitle: 'Founders Private Celebration',
    eventDate: todayIso(7),
    startTime: '18:00',
    endTime: '22:00',
    guestCount: 40,
    gratuity: 150
  })
  const [eventQuote, setEventQuote] = useState(null)

  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    paymentMethod: 'ACH',
    transactionRef: '',
    notes: ''
  })

  const showToast = useCallback((text, tone = 'success') => {
    setToast({ text, tone })
    setTimeout(() => setToast(null), 5000)
  }, [])

  const loadStaticData = useCallback(async () => {
    const [mList, fnb, rpos, rm, vn, fp, gz] = await Promise.all([
      sapotaApi.getMembers(),
      sapotaApi.getCatalog('FNB'),
      sapotaApi.getCatalog('RPOS'),
      sapotaApi.getRooms(),
      sapotaApi.getBanquetVenues(),
      sapotaApi.getFoodPackages(),
      sapotaApi.getGeoZones()
    ])
    setMembers(mList || [])
    setFnbItems(fnb || [])
    setRposItems(rpos || [])
    setRooms(rm || [])
    setVenues(vn || [])
    setFoodPackages(fp || [])
    setZones(gz || [])
  }, [])

  const loadDashboard = useCallback(async (memberId) => {
    if (!memberId) return
    const [dash, mList] = await Promise.all([
      sapotaApi.getMemberDashboard(memberId),
      sapotaApi.getMembers()
    ])
    setDashboard(dash)
    setMembers(mList || [])
  }, [])

  useEffect(() => {
    loadStaticData().catch((err) => showToast(err.message, 'error'))
  }, [loadStaticData, showToast])

  useEffect(() => {
    loadDashboard(selectedMemberId).catch((err) => showToast(err.message, 'error'))
  }, [selectedMemberId, loadDashboard, showToast])

  useEffect(() => {
    if (!venues.length) return
    sapotaApi
      .getBanquetQuote({
        venueId: Number(eventForm.venueId),
        foodPackageId: eventForm.foodPackageId ? Number(eventForm.foodPackageId) : null,
        startTime: eventForm.startTime,
        endTime: eventForm.endTime,
        guestCount: Number(eventForm.guestCount),
        gratuity: Number(eventForm.gratuity || 0)
      })
      .then(setEventQuote)
      .catch(() => setEventQuote(null))
  }, [
    venues.length,
    eventForm.venueId,
    eventForm.foodPackageId,
    eventForm.startTime,
    eventForm.endTime,
    eventForm.guestCount,
    eventForm.gratuity
  ])

  useEffect(() => {
    const conn = new signalR.HubConnectionBuilder()
      .withUrl('/hubs/sapota')
      .withAutomaticReconnect()
      .build()

    conn.on('BookingUpdated', () => loadDashboard(selectedMemberId))
    conn.on('OrderPlaced', () => {
      loadDashboard(selectedMemberId)
      sapotaApi.getCatalog('RPOS').then(setRposItems).catch(() => {})
    })
    conn.on('PaymentSubmitted', () => loadDashboard(selectedMemberId))
    conn.on('PaymentReviewed', (payload) => {
      loadDashboard(selectedMemberId)
      if (payload?.MemberId === selectedMemberId) {
        showToast(
          payload.Status === 'Approved'
            ? `Payment #${payload.PaymentId} (${money(payload.Amount)}) approved by Backoffice!`
            : `Payment #${payload.PaymentId} rejected: ${payload.RejectionReason || 'See folio'}`,
          payload.Status === 'Approved' ? 'success' : 'error'
        )
      }
    })
    conn.on('MemberArrived', (payload) => {
      if (payload?.MemberId === selectedMemberId) {
        setArrivalBanner(payload)
      }
    })

    conn.start().catch(() => {})
    return () => {
      conn.stop().catch(() => {})
    }
  }, [selectedMemberId, loadDashboard, showToast])

  const member = dashboard?.member || members.find((m) => m.MemberId === selectedMemberId)

  const creditPct = useMemo(() => {
    if (!member?.CreditLimit) return 0
    return Math.min(100, Math.round((Number(member.ArBalance) / Number(member.CreditLimit)) * 100))
  }, [member])

  const fnbSubtotal = useMemo(
    () =>
      Object.entries(fnbCart).reduce((sum, [id, qty]) => {
        const item = fnbItems.find((i) => i.ItemId === Number(id))
        return sum + (item ? Number(item.UnitPrice) * qty : 0)
      }, 0),
    [fnbCart, fnbItems]
  )

  const rposSubtotal = useMemo(
    () =>
      Object.entries(rposCart).reduce((sum, [id, qty]) => {
        const item = rposItems.find((i) => i.ItemId === Number(id))
        return sum + (item ? Number(item.UnitPrice) * qty : 0)
      }, 0),
    [rposCart, rposItems]
  )

  const golfEstimate = useMemo(() => {
    const green = 165 * Number(golfForm.playersCount)
    const cart = golfForm.cartRequested ? 45 : 0
    const rental = golfForm.rentalGear ? 75 : 0
    const sub = green + cart + rental
    const tax = +(sub * 0.065).toFixed(2)
    return { sub, tax, total: +(sub + tax).toFixed(2) }
  }, [golfForm])

  const roomNights = useMemo(() => {
    const d1 = new Date(roomForm.checkInDate)
    const d2 = new Date(roomForm.checkOutDate)
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24))
    return diff > 0 ? diff : 0
  }, [roomForm.checkInDate, roomForm.checkOutDate])

  async function handleBookGolf(e) {
    e.preventDefault()
    if (!member) return
    setBusy(true)
    try {
      await sapotaApi.bookTeeTime({
        memberId: member.MemberId,
        playDate: golfForm.playDate,
        slotTime: golfForm.slotTime,
        playersCount: Number(golfForm.playersCount),
        cartRequested: golfForm.cartRequested,
        rentalGear: golfForm.rentalGear || null,
        postedBy: 'MemberApp'
      })
      showToast(`Tee time confirmed for ${golfForm.playDate} at ${golfForm.slotTime}. Posted to your folio.`)
      await loadDashboard(member.MemberId)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handlePlaceFnbOrder() {
    const items = Object.entries(fnbCart)
      .filter(([, q]) => q > 0)
      .map(([id, quantity]) => ({ itemId: Number(id), quantity, modifiers: fnbNotes || null }))
    if (!items.length || !member) return
    setBusy(true)
    try {
      await sapotaApi.placeOrder({
        memberId: member.MemberId,
        profitCenterCode: 'FNB',
        tableId: null,
        orderChannel: 'MemberApp',
        servedBy: null,
        gratuity: Number(fnbTip || 0),
        notes: fnbNotes || null,
        items,
        closeToFolio: true
      })
      setFnbCart({})
      setFnbNotes('')
      showToast('Dining order sent to 19th Hole Grill & posted to your dues.')
      await loadDashboard(member.MemberId)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handlePlaceRposOrder() {
    const items = Object.entries(rposCart)
      .filter(([, q]) => q > 0)
      .map(([id, quantity]) => ({ itemId: Number(id), quantity, modifiers: null }))
    if (!items.length || !member) return
    setBusy(true)
    try {
      await sapotaApi.placeOrder({
        memberId: member.MemberId,
        profitCenterCode: 'RPOS',
        tableId: null,
        orderChannel: 'MemberApp',
        servedBy: null,
        gratuity: 0,
        notes: 'Pro Shop pickup',
        items,
        closeToFolio: true
      })
      setRposCart({})
      showToast('Pro Shop order confirmed & billed to your member account.')
      await Promise.all([loadDashboard(member.MemberId), sapotaApi.getCatalog('RPOS').then(setRposItems)])
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleBookRoom(roomId) {
    if (!member) return
    setBusy(true)
    try {
      await sapotaApi.bookRoom({
        memberId: member.MemberId,
        roomId,
        checkInDate: roomForm.checkInDate,
        checkOutDate: roomForm.checkOutDate,
        guestsCount: Number(roomForm.guestsCount),
        postedBy: 'MemberApp'
      })
      showToast('Villa reservation confirmed & added to your folio.')
      await loadDashboard(member.MemberId)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleBookEvent(e) {
    e.preventDefault()
    if (!member) return
    setBusy(true)
    try {
      await sapotaApi.bookBanquet({
        memberId: member.MemberId,
        venueId: Number(eventForm.venueId),
        foodPackageId: eventForm.foodPackageId ? Number(eventForm.foodPackageId) : null,
        eventTitle: eventForm.eventTitle,
        eventDate: eventForm.eventDate,
        startTime: eventForm.startTime,
        endTime: eventForm.endTime,
        guestCount: Number(eventForm.guestCount),
        gratuity: Number(eventForm.gratuity || 0),
        postedBy: 'MemberApp'
      })
      showToast(`Event "${eventForm.eventTitle}" booked immediately. Unpaid balance added to dues.`)
      await loadDashboard(member.MemberId)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmitPayment(e) {
    e.preventDefault()
    if (!member) return
    setBusy(true)
    try {
      await sapotaApi.submitPayment({
        memberId: member.MemberId,
        amount: Number(paymentForm.amount),
        paymentMethod: paymentForm.paymentMethod,
        transactionRef: paymentForm.transactionRef,
        notes: paymentForm.notes || null
      })
      setPaymentForm({ amount: '', paymentMethod: 'ACH', transactionRef: '', notes: '' })
      showToast('Payment submitted for Backoffice verification. Dues update once approved.')
      await loadDashboard(member.MemberId)
    } catch (err) {
      showToast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const fnbCategories = ['All', ...new Set(fnbItems.map((i) => i.Category))]
  const rposCategories = ['All', ...new Set(rposItems.map((i) => i.Category))]

  if (mobileMode) {
    return (
      <LiveGpsTracker
        members={members}
        selectedMemberId={selectedMemberId}
        onSelectMember={setSelectedMemberId}
        zones={zones}
        onZonesUpdated={async () => {
          const gz = await sapotaApi.getGeoZones()
          setZones(gz || [])
        }}
        onExitMobileMode={() => setMobileMode(false)}
      />
    )
  }

  return (
    <div className="min-h-screen pb-28 text-stone-100">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#060908]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f5e3a3] via-[#d4af37] to-[#7c6117] font-display text-2xl font-bold text-black shadow-lg shadow-[#d4af37]/20">
              A
            </div>
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-wide text-[#f5e3a3]">
                APOGEE CLUB
              </h1>
              <p className="text-[11px] uppercase tracking-[0.24em] text-emerald-400/80">
                Sapota Member Concierge · Scottsdale
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(Number(e.target.value))}
              className="rounded-xl border border-[#d4af37]/30 bg-[#0d1612] px-3.5 py-2 text-xs font-medium text-[#f5e3a3] outline-none focus:border-[#d4af37]"
            >
              {members.map((m) => (
                <option key={m.MemberId} value={m.MemberId} className="bg-[#0b120f] text-stone-100">
                  {m.MemberNo} · {m.FullName} ({m.MembershipTier})
                </option>
              ))}
            </select>

            <button
              onClick={() => setGeoOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <Compass className="h-4 w-4" />
              Geospace
            </button>

            <button
              onClick={() => setMobileMode(true)}
              className="flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3.5 py-2 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
            >
              <Smartphone className="h-4 w-4" />
              Live GPS
            </button>

            <button
              onClick={() => setActiveTab('folio')}
              className="flex items-center gap-2.5 rounded-xl border border-[#d4af37]/30 bg-[#d4af37]/10 px-3.5 py-2 text-xs transition hover:bg-[#d4af37]/20"
            >
              <span className="text-stone-300">Dues</span>
              <span className="font-semibold text-[#f5e3a3]">{money(member?.ArBalance)}</span>
              {Number(member?.PendingPayments || 0) > 0 && (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                  {money(member.PendingPayments)} pending
                </span>
              )}
            </button>
          </div>
        </div>

        <nav className="mx-auto flex max-w-7xl gap-1.5 overflow-x-auto px-5 pb-3">
          {TABS.map((t) => {
            const Icon = t.icon
            const active = activeTab === t.id
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-[#d4af37] text-black shadow-lg shadow-[#d4af37]/25'
                    : 'bg-white/[0.04] text-stone-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            )
          })}
        </nav>
      </header>

      {toast && (
        <div className="fixed left-1/2 top-24 z-50 -translate-x-1/2">
          <div
            className={`flex items-center gap-2.5 rounded-2xl border px-5 py-3 text-xs font-medium shadow-2xl backdrop-blur-xl ${
              toast.tone === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-200'
                : 'border-emerald-500/40 bg-emerald-950/90 text-emerald-200'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            {toast.text}
          </div>
        </div>
      )}

      {arrivalBanner && (
        <div className="mx-auto mt-5 max-w-7xl px-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-400/40 bg-gradient-to-r from-emerald-950/90 via-[#0e1e18] to-[#231d0e]/80 px-5 py-4 shadow-xl">
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/20 text-emerald-300">
                <Bell className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-300">
                  Apogee Spatial Welcome · {arrivalBanner.ZoneName}
                </p>
                <p className="text-sm text-white">
                  Welcome back, <span className="font-semibold text-[#f5e3a3]">{arrivalBanner.FullName}</span>.
                  Our {arrivalBanner.LinkedModule} team has been notified of your arrival ({arrivalBanner.DistanceMeters}m).
                  {arrivalBanner.NextTeeTime ? ` Next Tee Time: ${arrivalBanner.NextTeeTime}.` : ''}
                </p>
              </div>
            </div>
            <button
              onClick={() => setArrivalBanner(null)}
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs text-stone-200 hover:bg-white/20"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-5 pt-6">
        {activeTab === 'hub' && member && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="glass-panel relative overflow-hidden rounded-3xl p-7 lg:col-span-7">
                <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-[#d4af37]/10 blur-3xl" />
                <p className="text-xs uppercase tracking-[0.24em] text-emerald-400">
                  Private Member Concierge
                </p>
                <h2 className="mt-2 font-display text-5xl font-semibold leading-tight text-white">
                  Good evening, <span className="text-[#f5e3a3]">{member.FullName}</span>
                </h2>
                <p className="mt-3 max-w-xl text-sm text-stone-400">
                  Championship Course is clear at 72°F · Stimp 11.4 · Dietary preference on file:{' '}
                  <span className="text-stone-200">{member.DietaryNotes || 'None'}</span>.
                </p>

                <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    { id: 'golf', label: 'Tee Time', sub: 'Book 18 Holes', icon: Flag },
                    { id: 'dining', label: '19th Hole', sub: 'Order Dining', icon: UtensilsCrossed },
                    { id: 'villas', label: 'Villas', sub: 'Book Suite', icon: BedDouble },
                    { id: 'events', label: 'Events', sub: 'Book Venue', icon: PartyPopper }
                  ].map((card) => {
                    const Icon = card.icon
                    return (
                      <button
                        key={card.id}
                        onClick={() => setActiveTab(card.id)}
                        className="group rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-[#d4af37]/45 hover:bg-white/[0.06]"
                      >
                        <div className="flex items-center justify-between">
                          <Icon className="h-5 w-5 text-[#d4af37]" />
                          <ArrowUpRight className="h-4 w-4 text-stone-500 transition group-hover:text-[#f5e3a3]" />
                        </div>
                        <p className="mt-3 text-sm font-semibold text-white">{card.label}</p>
                        <p className="text-[11px] text-stone-400">{card.sub}</p>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="gold-card flex flex-col justify-between rounded-3xl p-7 lg:col-span-5">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#d4af37]/20 px-3 py-1 text-[11px] font-semibold text-[#f5e3a3]">
                      <Award className="h-3.5 w-3.5" />
                      {member.MembershipTier}
                    </span>
                    <p className="mt-3 font-mono text-sm tracking-widest text-stone-300">
                      {member.MemberNo}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                      member.MembershipStatus === 'Active'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {member.MembershipStatus}
                  </span>
                </div>

                <div className="my-6 grid grid-cols-3 gap-3 border-y border-white/10 py-4">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-stone-400">AR Dues</p>
                    <p className="mt-1 font-display text-2xl font-bold text-[#f5e3a3]">
                      {money(member.ArBalance)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-stone-400">Pending Pay</p>
                    <p className="mt-1 font-display text-2xl font-bold text-amber-300">
                      {money(member.PendingPayments)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-stone-400">Handicap</p>
                    <p className="mt-1 font-display text-2xl font-bold text-white">
                      {member.GolfHandicap ?? '—'}
                    </p>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-stone-400">
                    <span>Club Credit Utilization</span>
                    <span>
                      {money(member.ArBalance)} / {money(member.CreditLimit)}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-[#d4af37]"
                      style={{ width: `${creditPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              <div className="glass-panel rounded-3xl p-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                    Upcoming Tee Times
                  </h3>
                  <button
                    onClick={() => setActiveTab('golf')}
                    className="text-xs text-emerald-400 hover:underline"
                  >
                    Book
                  </button>
                </div>
                <div className="mt-4 space-y-3">
                  {(dashboard?.teeTimes || []).slice(0, 4).map((t) => (
                    <div
                      key={t.TeeTimeId}
                      className="rounded-2xl border border-white/10 bg-black/30 p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">
                          {String(t.PlayDate).slice(0, 10)} · {String(t.SlotTime).slice(0, 5)}
                        </span>
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] text-emerald-300">
                          {t.Status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-stone-400">
                        {t.PlayersCount} players · {t.CartRequested ? 'GPS Cart' : 'Walking'}
                        {t.RentalGear ? ` · ${t.RentalGear}` : ''}
                      </p>
                    </div>
                  ))}
                  {!(dashboard?.teeTimes || []).length && (
                    <p className="text-xs text-stone-500">No tee times reserved yet.</p>
                  )}
                </div>
              </div>

              <div className="glass-panel rounded-3xl p-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                    Villas & Private Events
                  </h3>
                  <button
                    onClick={() => setActiveTab('events')}
                    className="text-xs text-emerald-400 hover:underline"
                  >
                    Plan
                  </button>
                </div>
                <div className="mt-4 space-y-3">
                  {(dashboard?.roomReservations || []).slice(0, 2).map((r) => (
                    <div
                      key={r.ReservationId}
                      className="rounded-2xl border border-white/10 bg-black/30 p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">{r.RoomName}</span>
                        <span className="text-xs text-[#f5e3a3]">{money(r.TotalEstimated)}</span>
                      </div>
                      <p className="mt-1 text-xs text-stone-400">
                        {String(r.CheckInDate).slice(0, 10)} → {String(r.CheckOutDate).slice(0, 10)}
                      </p>
                    </div>
                  ))}
                  {(dashboard?.banquetBookings || []).slice(0, 2).map((b) => (
                    <div
                      key={b.EventId}
                      className="rounded-2xl border border-[#d4af37]/20 bg-[#d4af37]/[0.04] p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[#f5e3a3]">{b.EventTitle}</span>
                        <span className="text-xs text-stone-200">{money(b.TotalCharged)}</span>
                      </div>
                      <p className="mt-1 text-xs text-stone-400">
                        {b.VenueName} · {String(b.EventDate).slice(0, 10)} ({b.GuestCount} guests)
                      </p>
                    </div>
                  ))}
                  {!(dashboard?.roomReservations?.length || dashboard?.banquetBookings?.length) && (
                    <p className="text-xs text-stone-500">No villa stays or private events booked.</p>
                  )}
                </div>
              </div>

              <div className="glass-panel rounded-3xl p-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                    Recent Chits
                  </h3>
                  <button
                    onClick={() => setActiveTab('folio')}
                    className="text-xs text-emerald-400 hover:underline"
                  >
                    Full Folio
                  </button>
                </div>
                <div className="mt-4 space-y-3">
                  {(dashboard?.folioCharges || []).slice(0, 4).map((c) => (
                    <div
                      key={c.ChargeId}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/30 p-3.5"
                    >
                      <div className="min-w-0 pr-3">
                        <p className="truncate text-xs font-semibold text-white">{c.Description}</p>
                        <p className="mt-0.5 text-[11px] text-stone-400">
                          {c.ProfitCenterCode} · Svc {money(c.ServiceCharge)} · Tip {money(c.Gratuity)}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-[#f5e3a3]">
                        {money(c.Total)}
                      </span>
                    </div>
                  ))}
                  {!(dashboard?.folioCharges || []).length && (
                    <p className="text-xs text-stone-500">No recent charges on this cycle.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'golf' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form onSubmit={handleBookGolf} className="glass-panel rounded-3xl p-7 lg:col-span-7">
              <p className="text-xs uppercase tracking-[0.22em] text-emerald-400">
                Apogee Championship 18
              </p>
              <h2 className="mt-1 font-display text-4xl font-semibold text-[#f5e3a3]">
                Reserve a Tee Time
              </h2>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-xs text-stone-400">Play Date</label>
                  <input
                    type="date"
                    value={golfForm.playDate}
                    onChange={(e) => setGolfForm({ ...golfForm, playDate: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-sm text-white outline-none focus:border-[#d4af37]"
                  />
                </div>
                <div>
                  <label className="text-xs text-stone-400">Players (1–4)</label>
                  <div className="mt-1.5 flex gap-2">
                    {[1, 2, 3, 4].map((n) => (
                      <button
                        type="button"
                        key={n}
                        onClick={() => setGolfForm({ ...golfForm, playersCount: n })}
                        className={`flex-1 rounded-xl py-2.5 text-sm font-semibold transition ${
                          golfForm.playersCount === n
                            ? 'bg-[#d4af37] text-black'
                            : 'border border-white/10 bg-black/40 text-stone-300 hover:border-white/25'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5">
                <label className="text-xs text-stone-400">Select Tee Slot</label>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {TEE_SLOTS.map((slot) => (
                    <button
                      type="button"
                      key={slot}
                      onClick={() => setGolfForm({ ...golfForm, slotTime: slot })}
                      className={`rounded-xl py-2 text-xs font-semibold transition ${
                        golfForm.slotTime === slot
                          ? 'bg-emerald-400 text-black'
                          : 'border border-white/10 bg-black/40 text-stone-300 hover:border-emerald-400/50'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-white/10 bg-black/35 p-4">
                  <div>
                    <p className="text-sm font-medium text-white">GPS Electric Golf Cart</p>
                    <p className="text-xs text-stone-400">+$45.00 per booking</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={golfForm.cartRequested}
                    onChange={(e) => setGolfForm({ ...golfForm, cartRequested: e.target.checked })}
                    className="h-5 w-5 accent-[#d4af37]"
                  />
                </label>

                <div>
                  <label className="text-xs text-stone-400">Club / Racket Rental (+$75)</label>
                  <select
                    value={golfForm.rentalGear}
                    onChange={(e) => setGolfForm({ ...golfForm, rentalGear: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-xs text-white outline-none focus:border-[#d4af37]"
                  >
                    <option value="">Bringing Own Equipment</option>
                    <option value="Titleist Premium Club Set">Titleist Premium Club Set</option>
                    <option value="Pro Court Racket Set">Pro Court Racket Set</option>
                  </select>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#d4af37]/30 bg-[#d4af37]/10 p-4">
                <div className="text-xs text-stone-200">
                  <p>
                    Subtotal: <span className="font-semibold">{money(golfEstimate.sub)}</span> · Tax (6.5%):{' '}
                    <span className="font-semibold">{money(golfEstimate.tax)}</span>
                  </p>
                  <p className="mt-0.5 text-lg font-bold text-[#f5e3a3]">
                    Est. Total to Dues: {money(golfEstimate.total)}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-[#d4af37] px-6 py-3 text-xs font-bold uppercase tracking-wider text-black transition hover:bg-[#ebcb62] disabled:opacity-50"
                >
                  {busy ? 'Booking...' : 'Confirm Tee Time'}
                </button>
              </div>
            </form>

            <div className="glass-panel rounded-3xl p-6 lg:col-span-5">
              <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                My Tee Sheet History
              </h3>
              <div className="mt-4 space-y-3">
                {(dashboard?.teeTimes || []).map((t) => (
                  <div key={t.TeeTimeId} className="rounded-2xl border border-white/10 bg-black/35 p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">
                        {String(t.PlayDate).slice(0, 10)} at {String(t.SlotTime).slice(0, 5)}
                      </span>
                      <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] text-emerald-300">
                        {t.Status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-400">
                      {t.CourseName} · {t.PlayersCount} players · {t.CartRequested ? 'Cart Included' : 'No Cart'}
                    </p>
                    {t.RentalGear && (
                      <p className="mt-1 text-xs text-[#f5e3a3]">Rental: {t.RentalGear}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'dining' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.22em] text-emerald-400">
                    19th Hole Grill & Fine Dining
                  </p>
                  <h2 className="font-display text-4xl font-semibold text-[#f5e3a3]">
                    Mobile Clubhouse Menu
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {fnbCategories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setFnbCategory(cat)}
                      className={`rounded-full px-3.5 py-1.5 text-xs transition ${
                        fnbCategory === cat
                          ? 'bg-[#d4af37] font-semibold text-black'
                          : 'bg-white/5 text-stone-300 hover:bg-white/10'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {fnbItems
                  .filter((i) => i.IsAvailable && (fnbCategory === 'All' || i.Category === fnbCategory))
                  .map((item) => {
                    const qty = fnbCart[item.ItemId] || 0
                    return (
                      <div
                        key={item.ItemId}
                        className="glass-panel flex flex-col justify-between rounded-2xl p-5"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
                              {item.Category}
                            </span>
                            <span className="font-display text-2xl font-bold text-[#f5e3a3]">
                              {money(item.UnitPrice)}
                            </span>
                          </div>
                          <h4 className="mt-3 text-base font-semibold text-white">{item.Name}</h4>
                          <p className="mt-1 font-mono text-[11px] text-stone-500">{item.Sku}</p>
                        </div>

                        <div className="mt-4 flex items-center justify-end gap-2">
                          {qty > 0 ? (
                            <div className="flex items-center gap-2 rounded-xl border border-[#d4af37]/40 bg-black/50 p-1">
                              <button
                                onClick={() =>
                                  setFnbCart((c) => ({ ...c, [item.ItemId]: Math.max(0, qty - 1) }))
                                }
                                className="rounded-lg p-1.5 text-stone-200 hover:bg-white/10"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-6 text-center text-xs font-bold text-[#f5e3a3]">
                                {qty}
                              </span>
                              <button
                                onClick={() => setFnbCart((c) => ({ ...c, [item.ItemId]: qty + 1 }))}
                                className="rounded-lg p-1.5 text-stone-200 hover:bg-white/10"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setFnbCart((c) => ({ ...c, [item.ItemId]: 1 }))}
                              className="flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#d4af37] hover:text-black"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Add
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
              </div>
            </div>

            <div className="glass-panel h-fit rounded-3xl p-6 lg:col-span-4">
              <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">Dining Tray</h3>
              <p className="text-xs text-stone-400">
                18% club service charge & 8.25% tax auto-calculated
              </p>

              <div className="mt-4 space-y-2.5 border-b border-white/10 pb-4">
                {Object.entries(fnbCart)
                  .filter(([, q]) => q > 0)
                  .map(([id, qty]) => {
                    const item = fnbItems.find((i) => i.ItemId === Number(id))
                    if (!item) return null
                    return (
                      <div key={id} className="flex justify-between text-xs">
                        <span className="text-stone-200">
                          {qty}× {item.Name}
                        </span>
                        <span className="font-medium text-[#f5e3a3]">
                          {money(Number(item.UnitPrice) * qty)}
                        </span>
                      </div>
                    )
                  })}
                {fnbSubtotal === 0 && (
                  <p className="text-xs text-stone-500">Select items from the menu to start an order.</p>
                )}
              </div>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="text-xs text-stone-400">Additional Staff Gratuity</label>
                  <div className="mt-1.5 flex gap-2">
                    {[0, 5, 10, 15].map((tip) => (
                      <button
                        key={tip}
                        type="button"
                        onClick={() => setFnbTip(tip)}
                        className={`flex-1 rounded-xl py-1.5 text-xs font-semibold ${
                          fnbTip === tip
                            ? 'bg-[#d4af37] text-black'
                            : 'border border-white/10 bg-black/40 text-stone-300'
                        }`}
                      >
                        ${tip}
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  value={fnbNotes}
                  onChange={(e) => setFnbNotes(e.target.value)}
                  placeholder="Delivery spot or kitchen note (e.g. Hole 9, medium rare)"
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs text-white placeholder-stone-500 outline-none focus:border-[#d4af37]"
                />

                {fnbSubtotal > 0 && (
                  <div className="space-y-1.5 rounded-2xl bg-black/40 p-4 text-xs">
                    <div className="flex justify-between text-stone-400">
                      <span>Subtotal</span>
                      <span>{money(fnbSubtotal)}</span>
                    </div>
                    <div className="flex justify-between text-stone-400">
                      <span>Service Charge (18%)</span>
                      <span>{money(fnbSubtotal * 0.18)}</span>
                    </div>
                    <div className="flex justify-between text-stone-400">
                      <span>Tax (8.25%)</span>
                      <span>{money(fnbSubtotal * 1.18 * 0.0825)}</span>
                    </div>
                    <div className="flex justify-between text-stone-400">
                      <span>Gratuity</span>
                      <span>{money(fnbTip)}</span>
                    </div>
                    <div className="flex justify-between border-t border-white/10 pt-2 text-sm font-bold text-[#f5e3a3]">
                      <span>Total to Member Dues</span>
                      <span>{money(fnbSubtotal * 1.18 * 1.0825 + Number(fnbTip))}</span>
                    </div>
                  </div>
                )}

                <button
                  onClick={handlePlaceFnbOrder}
                  disabled={busy || fnbSubtotal === 0}
                  className="w-full rounded-xl bg-[#d4af37] py-3 text-xs font-bold uppercase tracking-wider text-black transition hover:bg-[#e8c658] disabled:opacity-40"
                >
                  {busy ? 'Submitting...' : 'Place Dining Order'}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'villas' && (
          <div className="space-y-6">
            <div className="glass-panel flex flex-wrap items-end justify-between gap-4 rounded-3xl p-6">
              <div>
                <p className="text-xs uppercase tracking-[0.22em] text-emerald-400">
                  Apogee Luxury Villas & Suites
                </p>
                <h2 className="font-display text-4xl font-semibold text-[#f5e3a3]">
                  Overnight Residences
                </h2>
              </div>
              <div className="flex flex-wrap gap-3">
                <div>
                  <label className="block text-[11px] text-stone-400">Check-In</label>
                  <input
                    type="date"
                    value={roomForm.checkInDate}
                    onChange={(e) => setRoomForm({ ...roomForm, checkInDate: e.target.value })}
                    className="mt-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Check-Out</label>
                  <input
                    type="date"
                    value={roomForm.checkOutDate}
                    onChange={(e) => setRoomForm({ ...roomForm, checkOutDate: e.target.value })}
                    className="mt-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Guests</label>
                  <input
                    type="number"
                    min="1"
                    max="6"
                    value={roomForm.guestsCount}
                    onChange={(e) => setRoomForm({ ...roomForm, guestsCount: e.target.value })}
                    className="mt-1 w-20 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {rooms.map((rm) => {
                const sub = Number(rm.NightlyRate) * roomNights
                return (
                  <div key={rm.RoomId} className="glass-panel flex flex-col justify-between rounded-3xl p-6">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="rounded-full bg-[#d4af37]/15 px-3 py-1 text-[11px] font-semibold text-[#f5e3a3]">
                          {rm.RoomNumber} · {rm.RoomType}
                        </span>
                        <span className="text-xs text-stone-400">Up to {rm.MaxGuests} guests</span>
                      </div>
                      <h3 className="mt-3 font-display text-3xl font-semibold text-white">
                        {rm.RoomName}
                      </h3>
                      <p className="mt-1 text-sm text-stone-400">
                        {money(rm.NightlyRate)} / night · 10% service charge · 12% occupancy tax
                      </p>
                    </div>

                    <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4">
                      <div>
                        <p className="text-[11px] text-stone-400">{roomNights} nights base</p>
                        <p className="text-lg font-bold text-[#f5e3a3]">{money(sub)}</p>
                      </div>
                      <button
                        onClick={() => handleBookRoom(rm.RoomId)}
                        disabled={busy || roomNights <= 0}
                        className="rounded-xl bg-[#d4af37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-black transition hover:bg-[#ebcb62] disabled:opacity-40"
                      >
                        Reserve Villa
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {activeTab === 'proshop' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.22em] text-emerald-400">
                    Apogee Pro Shop Retail (RPOS)
                  </p>
                  <h2 className="font-display text-4xl font-semibold text-[#f5e3a3]">
                    Equipment, Rackets & Footwear
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {rposCategories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setRposCategory(cat)}
                      className={`rounded-full px-3.5 py-1.5 text-xs transition ${
                        rposCategory === cat
                          ? 'bg-[#d4af37] font-semibold text-black'
                          : 'bg-white/5 text-stone-300 hover:bg-white/10'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {rposItems
                  .filter((i) => i.IsAvailable && (rposCategory === 'All' || i.Category === rposCategory))
                  .map((item) => {
                    const qty = rposCart[item.ItemId] || 0
                    return (
                      <div key={item.ItemId} className="glass-panel flex flex-col justify-between rounded-2xl p-5">
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] text-stone-300">
                              {item.Category}
                            </span>
                            <span className="text-[11px] text-emerald-300">
                              {item.StockQty} in stock
                            </span>
                          </div>
                          <h4 className="mt-3 text-base font-semibold text-white">{item.Name}</h4>
                          <p className="mt-1 font-display text-2xl font-bold text-[#f5e3a3]">
                            {money(item.UnitPrice)}
                          </p>
                        </div>

                        <div className="mt-4 flex justify-end">
                          {qty > 0 ? (
                            <div className="flex items-center gap-2 rounded-xl border border-[#d4af37]/40 bg-black/50 p-1">
                              <button
                                onClick={() =>
                                  setRposCart((c) => ({ ...c, [item.ItemId]: Math.max(0, qty - 1) }))
                                }
                                className="rounded-lg p-1.5 text-stone-200 hover:bg-white/10"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-6 text-center text-xs font-bold text-[#f5e3a3]">
                                {qty}
                              </span>
                              <button
                                onClick={() =>
                                  setRposCart((c) => ({
                                    ...c,
                                    [item.ItemId]: Math.min(item.StockQty || 10, qty + 1)
                                  }))
                                }
                                className="rounded-lg p-1.5 text-stone-200 hover:bg-white/10"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setRposCart((c) => ({ ...c, [item.ItemId]: 1 }))}
                              disabled={item.StockQty === 0}
                              className="rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#d4af37] hover:text-black disabled:opacity-30"
                            >
                              Add to Bag
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
              </div>
            </div>

            <div className="glass-panel h-fit rounded-3xl p-6 lg:col-span-4">
              <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">Pro Shop Bag</h3>
              <div className="mt-4 space-y-2.5 border-b border-white/10 pb-4">
                {Object.entries(rposCart)
                  .filter(([, q]) => q > 0)
                  .map(([id, qty]) => {
                    const item = rposItems.find((i) => i.ItemId === Number(id))
                    if (!item) return null
                    return (
                      <div key={id} className="flex justify-between text-xs">
                        <span className="text-stone-200">
                          {qty}× {item.Name}
                        </span>
                        <span className="text-[#f5e3a3]">{money(Number(item.UnitPrice) * qty)}</span>
                      </div>
                    )
                  })}
                {rposSubtotal === 0 && (
                  <p className="text-xs text-stone-500">Your Pro Shop bag is empty.</p>
                )}
              </div>

              {rposSubtotal > 0 && (
                <div className="mt-4 space-y-1.5 rounded-2xl bg-black/40 p-4 text-xs">
                  <div className="flex justify-between text-stone-400">
                    <span>Subtotal</span>
                    <span>{money(rposSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-stone-400">
                    <span>Sales Tax (8.25%)</span>
                    <span>{money(rposSubtotal * 0.0825)}</span>
                  </div>
                  <div className="flex justify-between border-t border-white/10 pt-2 text-sm font-bold text-[#f5e3a3]">
                    <span>Total to Member Account</span>
                    <span>{money(rposSubtotal * 1.0825)}</span>
                  </div>
                </div>
              )}

              <button
                onClick={handlePlaceRposOrder}
                disabled={busy || rposSubtotal === 0}
                className="mt-4 w-full rounded-xl bg-[#d4af37] py-3 text-xs font-bold uppercase tracking-wider text-black transition hover:bg-[#ebcb62] disabled:opacity-40"
              >
                {busy ? 'Processing...' : 'Checkout to Member Dues'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'events' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form onSubmit={handleBookEvent} className="glass-panel rounded-3xl p-7 lg:col-span-7">
              <p className="text-xs uppercase tracking-[0.22em] text-emerald-400">
                Instant Banquets & Private Events (B&E)
              </p>
              <h2 className="mt-1 font-display text-4xl font-semibold text-[#f5e3a3]">
                Book a Private Hall or Terrace
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                Real-time slot verification · Instant confirmation · Unpaid balance posts directly to dues
              </p>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="text-xs text-stone-400">Event Title</label>
                  <input
                    required
                    value={eventForm.eventTitle}
                    onChange={(e) => setEventForm({ ...eventForm, eventTitle: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-sm text-white outline-none focus:border-[#d4af37]"
                  />
                </div>

                <div>
                  <label className="text-xs text-stone-400">Venue</label>
                  <select
                    value={eventForm.venueId}
                    onChange={(e) => setEventForm({ ...eventForm, venueId: Number(e.target.value) })}
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs text-white"
                  >
                    {venues.map((v) => (
                      <option key={v.VenueId} value={v.VenueId} className="bg-[#0b120f]">
                        {v.VenueName} ({money(v.HourlyRate)}/hr · max {v.MaxCapacity})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-stone-400">Catering / Food Package</label>
                  <select
                    value={eventForm.foodPackageId}
                    onChange={(e) =>
                      setEventForm({ ...eventForm, foodPackageId: Number(e.target.value) })
                    }
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs text-white"
                  >
                    {foodPackages.map((fp) => (
                      <option key={fp.FoodPackageId} value={fp.FoodPackageId} className="bg-[#0b120f]">
                        {fp.PackageName} ({money(fp.PricePerGuest)}/guest)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-stone-400">Event Date</label>
                  <input
                    type="date"
                    value={eventForm.eventDate}
                    onChange={(e) => setEventForm({ ...eventForm, eventDate: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-stone-400">Start</label>
                    <input
                      type="time"
                      value={eventForm.startTime}
                      onChange={(e) => setEventForm({ ...eventForm, startTime: e.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-stone-400">End</label>
                    <input
                      type="time"
                      value={eventForm.endTime}
                      onChange={(e) => setEventForm({ ...eventForm, endTime: e.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-xs text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs text-stone-400">Guest Count</label>
                  <input
                    type="number"
                    min="5"
                    max="180"
                    value={eventForm.guestCount}
                    onChange={(e) => setEventForm({ ...eventForm, guestCount: Number(e.target.value) })}
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="text-xs text-stone-400">Event Staff Gratuity ($)</label>
                  <input
                    type="number"
                    min="0"
                    value={eventForm.gratuity}
                    onChange={(e) => setEventForm({ ...eventForm, gratuity: Number(e.target.value) })}
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="mt-6 w-full rounded-xl bg-[#d4af37] py-3 text-xs font-bold uppercase tracking-wider text-black transition hover:bg-[#ebcb62] disabled:opacity-40"
              >
                {busy ? 'Locking Venue...' : 'Confirm Event Booking Instantly'}
              </button>
            </form>

            <div className="space-y-6 lg:col-span-5">
              <div className="gold-card rounded-3xl p-6">
                <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                  Live Dynamic Quote
                </h3>
                {eventQuote ? (
                  <div className="mt-4 space-y-2.5 text-xs">
                    <div className="flex justify-between text-stone-300">
                      <span>Venue Time Charge</span>
                      <span>{money(eventQuote.VenueCharge)}</span>
                    </div>
                    <div className="flex justify-between text-stone-300">
                      <span>Food & Catering ({eventForm.guestCount} guests)</span>
                      <span>{money(eventQuote.FoodCharge)}</span>
                    </div>
                    <div className="flex justify-between text-stone-300">
                      <span>B&E Service Charge (20%)</span>
                      <span>{money(eventQuote.ServiceCharge)}</span>
                    </div>
                    <div className="flex justify-between text-stone-300">
                      <span>Gratuity</span>
                      <span>{money(eventQuote.Gratuity)}</span>
                    </div>
                    <div className="flex justify-between text-stone-300">
                      <span>Sales Tax (8.25%)</span>
                      <span>{money(eventQuote.Tax)}</span>
                    </div>
                    <div className="flex justify-between border-t border-white/15 pt-3 text-lg font-bold text-[#f5e3a3]">
                      <span>Total Event Billing</span>
                      <span>{money(eventQuote.Total)}</span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-stone-400">
                    Adjust start/end times to calculate your live quote.
                  </p>
                )}
              </div>

              <div className="glass-panel rounded-3xl p-6">
                <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                  My Confirmed Events
                </h3>
                <div className="mt-3 space-y-2.5">
                  {(dashboard?.banquetBookings || []).map((b) => (
                    <div key={b.EventId} className="rounded-2xl border border-white/10 bg-black/35 p-3.5">
                      <div className="flex justify-between text-xs font-semibold text-white">
                        <span>{b.EventTitle}</span>
                        <span className="text-[#f5e3a3]">{money(b.TotalCharged)}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-stone-400">
                        {b.VenueName} · {String(b.EventDate).slice(0, 10)} · {String(b.StartTime).slice(0, 5)}–
                        {String(b.EndTime).slice(0, 5)} · {b.GuestCount} guests
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'folio' && member && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-5">
              <div className="gold-card rounded-3xl p-6">
                <p className="text-xs uppercase tracking-[0.22em] text-emerald-400">
                  Member Ledger Summary
                </p>
                <div className="mt-4 grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-stone-400">Current AR Dues</p>
                    <p className="mt-1 font-display text-4xl font-bold text-[#f5e3a3]">
                      {money(member.ArBalance)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-stone-400">Pending Backoffice Review</p>
                    <p className="mt-1 font-display text-4xl font-bold text-amber-300">
                      {money(member.PendingPayments)}
                    </p>
                  </div>
                </div>
                <p className="mt-4 rounded-xl bg-black/35 p-3 text-[11px] text-stone-300">
                  Submitted payments enter <span className="font-semibold text-amber-300">Pending Verification</span>.
                  Your AR dues decrease only after Apogee Accounting verifies your transaction reference.
                </p>
              </div>

              <form onSubmit={handleSubmitPayment} className="glass-panel rounded-3xl p-6">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-[#d4af37]" />
                  <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                    Submit Payment Details
                  </h3>
                </div>

                <div className="mt-4 space-y-3.5">
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-xs text-stone-400">Amount ($)</label>
                      {Number(member.ArBalance) > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPaymentForm((f) => ({ ...f, amount: String(member.ArBalance) }))
                          }
                          className="text-[11px] text-emerald-400 hover:underline"
                        >
                          Fill Full Dues ({money(member.ArBalance)})
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={paymentForm.amount}
                      onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                      placeholder="0.00"
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-sm text-white outline-none focus:border-[#d4af37]"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-stone-400">Payment Method</label>
                    <select
                      value={paymentForm.paymentMethod}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, paymentMethod: e.target.value })
                      }
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs text-white"
                    >
                      <option value="ACH">ACH / Bank Transfer</option>
                      <option value="Credit Card">Credit Card</option>
                      <option value="Wire">Bank Wire</option>
                      <option value="Check">Club Check</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs text-stone-400">Transaction Reference / Receipt ID</label>
                    <input
                      required
                      value={paymentForm.transactionRef}
                      onChange={(e) =>
                        setPaymentForm({ ...paymentForm, transactionRef: e.target.value })
                      }
                      placeholder="e.g. ACH-2026-88412"
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs text-white outline-none focus:border-[#d4af37]"
                    />
                  </div>

                  <div>
                    <label className="text-xs text-stone-400">Notes (Optional)</label>
                    <input
                      value={paymentForm.notes}
                      onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                      placeholder="Bank name or last 4 digits"
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs text-white outline-none focus:border-[#d4af37]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-[#d4af37] py-3 text-xs font-bold uppercase tracking-wider text-black transition hover:bg-[#ebcb62] disabled:opacity-40"
                  >
                    {busy ? 'Submitting...' : 'Submit Payment for Approval'}
                  </button>
                </div>
              </form>
            </div>

            <div className="space-y-6 lg:col-span-7">
              <div className="glass-panel rounded-3xl p-6">
                <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                  Payment Verification History
                </h3>
                <div className="mt-4 space-y-3">
                  {(dashboard?.payments || []).map((p) => (
                    <div
                      key={p.PaymentId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/35 p-4"
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {money(p.Amount)} · {p.PaymentMethod}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-stone-400">
                          Ref: {p.TransactionRef} · {String(p.SubmittedAt).slice(0, 16).replace('T', ' ')}
                        </p>
                        {p.RejectionReason && (
                          <p className="mt-1 text-xs text-rose-300">Reason: {p.RejectionReason}</p>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                          p.Status === 'Approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : p.Status === 'Rejected'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {p.Status}
                      </span>
                    </div>
                  ))}
                  {!(dashboard?.payments || []).length && (
                    <p className="text-xs text-stone-500">No payments submitted yet.</p>
                  )}
                </div>
              </div>

              <div className="glass-panel rounded-3xl p-6">
                <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                  Itemized Folio Chits
                </h3>
                <div className="mt-4 space-y-3">
                  {(dashboard?.folioCharges || []).map((c) => (
                    <div key={c.ChargeId} className="rounded-2xl border border-white/10 bg-black/35 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            {c.ProfitCenterCode}
                          </span>
                          <p className="mt-1.5 text-sm font-medium text-white">{c.Description}</p>
                        </div>
                        <span className="font-display text-2xl font-bold text-[#f5e3a3]">
                          {money(c.Total)}
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/5 pt-2 text-[11px] text-stone-400">
                        <span>Subtotal: {money(c.Subtotal)}</span>
                        <span>Service Chg: {money(c.ServiceCharge)}</span>
                        <span>Gratuity: {money(c.Gratuity)}</span>
                        <span>Tax: {money(c.Tax)}</span>
                        <span className="ml-auto text-stone-500">via {c.PostedBy}</span>
                      </div>
                    </div>
                  ))}
                  {!(dashboard?.folioCharges || []).length && (
                    <p className="text-xs text-stone-500">No charges posted yet.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <GeospaceDrawer
        open={geoOpen}
        onClose={() => setGeoOpen(false)}
        zones={zones}
        activeMember={member}
        onArrivalResult={(res) => {
          if (res?.Triggered) setArrivalBanner(res)
        }}
      />

      <JarvisDeck
        activeMember={member}
        activeScreen={activeTab}
        onDataMutated={() => loadDashboard(selectedMemberId)}
      />
    </div>
  )
}