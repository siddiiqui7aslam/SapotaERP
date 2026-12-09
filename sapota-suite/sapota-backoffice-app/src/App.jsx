import { useCallback, useEffect, useMemo, useState } from 'react'
import * as signalR from '@microsoft/signalr'
import {
  AlertCircle,
  BedDouble,
  BellRing,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Flag,
  Landmark,
  LayoutDashboard,
  PartyPopper,
  Radio,
  ShoppingBag,
  Store,
  Users,
  UtensilsCrossed
} from 'lucide-react'
import { API_BASE, backofficeApi } from './api/backofficeApi'
import BackofficeJarvis from './components/BackofficeJarvis'
import {
  AdminModule,
  BanquetsModule,
  BmsModule,
  GolfBackofficeModule,
  MembershipModule,
  RoomsModule
} from './components/OperationsModules'
import {
  AccountingModule,
  FnbBackofficeModule,
  FnbPosServerModule,
  UnifiedPosAndRposModule
} from './components/PosAndAccountingModules'

const ROLES = [
  'Admin',
  'Accountant',
  'F&B Server',
  'F&B Manager',
  'Golf Starter',
  'Pro Shop Cashier',
  'Rooms & B&E Manager',
  'Membership Manager'
]

const NAV_ITEMS = [
  { id: 'overview', label: 'Command Center', icon: LayoutDashboard, badge: null },
  { id: 'admin', label: '1. Admin & Geospace', icon: Building2, badge: null },
  { id: 'membership', label: '2. Membership', icon: Users, badge: null },
  { id: 'bms', label: '3. BMS Calendar', icon: CalendarDays, badge: null },
  { id: 'golf', label: '4. Golf Backoffice', icon: Flag, badge: null },
  { id: 'fnb-pos', label: '5. F&B POS (Server)', icon: UtensilsCrossed, badge: null },
  { id: 'fnb-backoffice', label: '6. F&B Backoffice', icon: ClipboardList, badge: null },
  { id: 'banquets', label: '7. Banquets & Events', icon: PartyPopper, badge: null },
  { id: 'pos', label: '8. Unified POS', icon: Store, badge: null },
  { id: 'rooms', label: '9. Rooms & Villas', icon: BedDouble, badge: null },
  { id: 'rpos', label: '10. Retail POS (RPOS)', icon: ShoppingBag, badge: null },
  { id: 'accounting', label: 'AR · AP · General Ledger', icon: Landmark, badge: 'pendingPayments' }
]

const money = (v) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(v || 0))

export default function App() {
  const [activeNav, setActiveNav] = useState('overview')
  const [activeRole, setActiveRole] = useState('Admin')
  const [voiceEnabled, setVoiceEnabled] = useState(true)

  const [club, setClub] = useState(null)
  const [profitCenters, setProfitCenters] = useState([])
  const [staff, setStaff] = useState([])
  const [members, setMembers] = useState([])
  const [teeTimes, setTeeTimes] = useState([])
  const [rooms, setRooms] = useState([])
  const [roomReservations, setRoomReservations] = useState([])
  const [venues, setVenues] = useState([])
  const [foodPackages, setFoodPackages] = useState([])
  const [banquetBookings, setBanquetBookings] = useState([])
  const [catalog, setCatalog] = useState([])
  const [tables, setTables] = useState([])
  const [orders, setOrders] = useState([])
  const [payments, setPayments] = useState([])
  const [apInvoices, setApInvoices] = useState([])
  const [glSummary, setGlSummary] = useState(null)
  const [zones, setZones] = useState([])
  const [arrivals, setArrivals] = useState([])

  const [vipAlert, setVipAlert] = useState(null)
  const [toast, setToast] = useState(null)

  const speakBritish = useCallback(
    (text) => {
      if (!voiceEnabled || !window.speechSynthesis || !text) return
      window.speechSynthesis.cancel()
      const utter = new SpeechSynthesisUtterance(text)
      const voices = window.speechSynthesis.getVoices()
      const uk =
        voices.find((v) => v.lang === 'en-GB' && /male|daniel|george|arthur/i.test(v.name)) ||
        voices.find((v) => v.lang === 'en-GB')
      if (uk) utter.voice = uk
      utter.rate = 1.03
      window.speechSynthesis.speak(utter)
    },
    [voiceEnabled]
  )

  const notify = useCallback((text, tone = 'success') => {
    setToast({ text, tone })
    setTimeout(() => setToast(null), 5000)
  }, [])

  const loadAllData = useCallback(async () => {
    const [
      cl,
      pc,
      st,
      mb,
      tt,
      rm,
      rr,
      vn,
      fp,
      bb,
      cat,
      tb,
      ord,
      pay,
      ap,
      gl,
      gz,
      arr
    ] = await Promise.all([
      backofficeApi.getClub(),
      backofficeApi.getProfitCenters(),
      backofficeApi.getStaff(),
      backofficeApi.getMembers(),
      backofficeApi.getTeeTimes(),
      backofficeApi.getRooms(),
      backofficeApi.getRoomReservations(),
      backofficeApi.getBanquetVenues(),
      backofficeApi.getFoodPackages(),
      backofficeApi.getBanquetBookings(),
      backofficeApi.getCatalog(),
      backofficeApi.getTables(),
      backofficeApi.getOrders(),
      backofficeApi.getPayments(),
      backofficeApi.getApInvoices(),
      backofficeApi.getGlSummary(),
      backofficeApi.getGeoZones(),
      backofficeApi.getTodaysArrivals()
    ])

    setClub(cl?.[0] || null)
    setProfitCenters(pc || [])
    setStaff(st || [])
    setMembers(mb || [])
    setTeeTimes(tt || [])
    setRooms(rm || [])
    setRoomReservations(rr || [])
    setVenues(vn || [])
    setFoodPackages(fp || [])
    setBanquetBookings(bb || [])
    setCatalog(cat || [])
    setTables(tb || [])
    setOrders(ord || [])
    setPayments(pay || [])
    setApInvoices(ap || [])
    setGlSummary(gl || null)
    setZones(gz || [])
    setArrivals(arr || [])
  }, [])

  useEffect(() => {
    loadAllData().catch((err) => notify(err.message, 'error'))
  }, [loadAllData, notify])

  useEffect(() => {
    const conn = new signalR.HubConnectionBuilder()
      .withUrl(`${API_BASE}/hubs/sapota`)
      .withAutomaticReconnect()
      .build()

    conn.on('BookingUpdated', () => loadAllData())
    conn.on('OrderPlaced', () => loadAllData())
    conn.on('PaymentSubmitted', (payload) => {
      loadAllData()
      notify(
        `New payment verification request: ${payload?.FullName || 'Member'} submitted ${money(
          payload?.Amount
        )}.`
      )
    })
    conn.on('PaymentReviewed', () => loadAllData())
    conn.on('MemberArrived', (payload) => {
      loadAllData()
      setVipAlert(payload)
      const briefing = `VIP Arrival alert. ${payload.MembershipTier} member ${payload.FullName} has arrived at ${payload.ZoneName}. Current dues ${money(payload.ArBalance)}.`
      speakBritish(briefing)
    })

    conn.start().catch(() => {})
    return () => {
      conn.stop().catch(() => {})
    }
  }, [loadAllData, notify, speakBritish])

  const kpis = useMemo(() => {
    const totalAr = members.reduce((s, m) => s + Number(m.ArBalance || 0), 0)
    const pendingCount = payments.filter((p) => p.Status === 'Pending Verification').length
    const totalSales = (glSummary?.revenueByProfitCenter || []).reduce(
      (s, r) => s + Number(r.GrossBilled || 0),
      0
    )
    return {
      totalAr,
      pendingCount,
      totalSales,
      arrivalsToday: arrivals.length
    }
  }, [members, payments, glSummary, arrivals])

  const fnbItems = useMemo(() => catalog.filter((c) => c.ProfitCenterCode === 'FNB'), [catalog])
  const fnbOrders = useMemo(() => orders.filter((o) => o.ProfitCenterCode === 'FNB'), [orders])

  return (
    <div className="flex min-h-screen bg-[#070b10] text-slate-100">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-800/90 bg-slate-950/90 lg:flex">
        <div className="border-b border-slate-800/90 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-emerald-400 font-bold text-slate-950">
              S
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-wide text-white">SAPOTA ERP</h1>
              <p className="text-[11px] text-cyan-400">Apogee Club Backoffice</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = activeNav === item.id
            const badgeVal = item.badge === 'pendingPayments' ? kpis.pendingCount : 0
            return (
              <button
                key={item.id}
                onClick={() => setActiveNav(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/35'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {badgeVal > 0 && (
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-slate-950">
                    {badgeVal}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="border-t border-slate-800/90 p-4 text-[11px] text-slate-500">
          <p>DB: Training_SiddiquiAslam</p>
          <p className="text-emerald-400">Schema: sapota · Live SignalR</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-24">
        <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070b10]/90 px-5 py-3.5 backdrop-blur-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <select
                value={activeNav}
                onChange={(e) => setActiveNav(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white lg:hidden"
              >
                {NAV_ITEMS.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
              <div>
                <p className="text-xs font-semibold text-white">
                  {NAV_ITEMS.find((n) => n.id === activeNav)?.label}
                </p>
                <p className="text-[11px] text-slate-400">
                  Apogee Golf & Country Club · Real-Time Operations & Accounting
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] text-slate-400">Staff Role:</span>
              <select
                value={activeRole}
                onChange={(e) => setActiveRole(e.target.value)}
                className="rounded-xl border border-cyan-500/35 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-cyan-300 outline-none"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </header>

        {toast && (
          <div className="fixed left-1/2 top-20 z-50 -translate-x-1/2">
            <div
              className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-2xl ${
                toast.tone === 'error'
                  ? 'border-rose-500/40 bg-rose-950 text-rose-200'
                  : 'border-emerald-500/40 bg-emerald-950 text-emerald-200'
              }`}
            >
              {toast.tone === 'error' ? (
                <AlertCircle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {toast.text}
            </div>
          </div>
        )}

        {vipAlert && (
          <div className="mx-5 mt-4 rounded-2xl border border-cyan-400/45 bg-gradient-to-r from-cyan-950/90 via-slate-900 to-emerald-950/80 p-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/20 text-cyan-300">
                  <BellRing className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">
                    [VIP ARRIVAL] · {vipAlert.ZoneName} ({vipAlert.DistanceMeters}m)
                  </p>
                  <p className="text-sm font-semibold text-white">
                    {vipAlert.FullName} ({vipAlert.MemberNo} · {vipAlert.MembershipTier})
                  </p>
                  <p className="text-xs text-slate-300">
                    AR Dues: <span className="font-semibold text-amber-300">{money(vipAlert.ArBalance)}</span> ·
                    Pending Pay: {money(vipAlert.PendingPayments)} · Dietary:{' '}
                    <span className="text-emerald-300">{vipAlert.DietaryNotes || 'None'}</span>
                    {vipAlert.NextTeeTime ? ` · Next Tee Time: ${vipAlert.NextTeeTime}` : ''}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setVipAlert(null)}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
              >
                Acknowledge
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-5">
          {activeNav === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="erp-card rounded-2xl p-5">
                  <p className="text-xs text-slate-400">Total Member AR Dues</p>
                  <p className="mt-2 text-2xl font-bold text-amber-300">{money(kpis.totalAr)}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{members.length} Apogee members</p>
                </div>
                <div
                  onClick={() => setActiveNav('accounting')}
                  className="erp-card cursor-pointer rounded-2xl p-5 transition hover:border-amber-400/40"
                >
                  <p className="text-xs text-slate-400">Payments Awaiting Review</p>
                  <p className="mt-2 text-2xl font-bold text-cyan-300">{kpis.pendingCount}</p>
                  <p className="mt-1 text-[11px] text-cyan-400">Click to verify & post GL →</p>
                </div>
                <div className="erp-card rounded-2xl p-5">
                  <p className="text-xs text-slate-400">Gross Club Billing (Cycle)</p>
                  <p className="mt-2 text-2xl font-bold text-emerald-300">
                    {money(kpis.totalSales)}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">Across 5 Profit Centers</p>
                </div>
                <div className="erp-card rounded-2xl p-5">
                  <p className="text-xs text-slate-400">VIP Geospace Arrivals Today</p>
                  <p className="mt-2 text-2xl font-bold text-white">{kpis.arrivalsToday}</p>
                  <p className="mt-1 text-[11px] text-slate-500">{zones.length} active club zones</p>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="erp-card rounded-2xl p-6 lg:col-span-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Radio className="h-5 w-5 text-emerald-400" />
                      <h2 className="text-base font-semibold text-white">
                        Live Spatial Arrival Briefing Feed
                      </h2>
                    </div>
                    <button
                      onClick={() => setActiveNav('admin')}
                      className="text-xs text-cyan-400 hover:underline"
                    >
                      Simulator
                    </button>
                  </div>

                  <div className="mt-4 space-y-2.5 text-xs">
                    {arrivals.map((a) => (
                      <div
                        key={a.ArrivalId}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
                      >
                        <div>
                          <p className="font-semibold text-white">
                            {a.FullName}{' '}
                            <span className="text-[11px] font-normal text-cyan-300">
                              ({a.MembershipTier})
                            </span>
                          </p>
                          <p className="mt-0.5 text-slate-400">
                            {a.ZoneName} · {a.DistanceMeters}m · Dietary: {a.DietaryNotes || 'None'}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-amber-300">{money(a.ArBalance)}</p>
                          <p className="font-mono-code text-[10px] text-slate-500">
                            {String(a.ArrivedAt).slice(11, 16)} UTC
                          </p>
                        </div>
                      </div>
                    ))}
                    {!arrivals.length && (
                      <p className="text-slate-500">
                        No arrivals logged today yet. Trigger a zone ping in Member App or Admin Geospace.
                      </p>
                    )}
                  </div>
                </div>

                <div className="erp-card rounded-2xl p-6 lg:col-span-6">
                  <h2 className="text-base font-semibold text-white">
                    Profit Center Performance
                  </h2>
                  <div className="mt-4 space-y-2.5 text-xs">
                    {(glSummary?.revenueByProfitCenter || []).map((pc) => (
                      <div
                        key={pc.Code}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
                      >
                        <div>
                          <p className="font-semibold text-white">
                            {pc.Name}{' '}
                            <span className="font-mono-code text-[11px] text-cyan-300">
                              ({pc.Code})
                            </span>
                          </p>
                          <p className="mt-0.5 text-slate-400">
                            {pc.ChargeCount} chits · Svc {money(pc.TotalServiceCharge)} · Tip{' '}
                            {money(pc.TotalGratuity)}
                          </p>
                        </div>
                        <span className="text-sm font-bold text-emerald-300">
                          {money(pc.GrossBilled)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeNav === 'admin' && (
            <AdminModule
              club={club}
              profitCenters={profitCenters}
              staff={staff}
              zones={zones}
              members={members}
              onRefresh={loadAllData}
              notify={notify}
            />
          )}

          {activeNav === 'membership' && (
            <MembershipModule members={members} onRefresh={loadAllData} notify={notify} />
          )}

          {activeNav === 'bms' && (
            <BmsModule
              teeTimes={teeTimes}
              roomReservations={roomReservations}
              banquetBookings={banquetBookings}
            />
          )}

          {activeNav === 'golf' && (
            <GolfBackofficeModule
              teeTimes={teeTimes}
              members={members}
              activeRole={activeRole}
              onRefresh={loadAllData}
              notify={notify}
            />
          )}

          {activeNav === 'fnb-pos' && (
            <FnbPosServerModule
              tables={tables}
              fnbItems={fnbItems}
              orders={fnbOrders}
              members={members}
              activeRole={activeRole}
              onRefresh={loadAllData}
              notify={notify}
            />
          )}

          {activeNav === 'fnb-backoffice' && (
            <FnbBackofficeModule
              fnbItems={fnbItems}
              orders={fnbOrders}
              onRefresh={loadAllData}
              notify={notify}
            />
          )}

          {activeNav === 'banquets' && (
            <BanquetsModule
              venues={venues}
              foodPackages={foodPackages}
              bookings={banquetBookings}
              members={members}
              activeRole={activeRole}
              onRefresh={loadAllData}
              notify={notify}
            />
          )}

          {activeNav === 'pos' && (
            <UnifiedPosAndRposModule
              defaultProfitCenter="FNB"
              catalog={catalog}
              members={members}
              activeRole={activeRole}
              onRefresh={loadAllData}
              notify={notify}
            />
          )}

          {activeNav === 'rooms' && (
            <RoomsModule
              rooms={rooms}
              reservations={roomReservations}
              members={members}
              activeRole={activeRole}
              onRefresh={loadAllData}
              notify={notify}
            />
          )}

          {activeNav === 'rpos' && (
            <UnifiedPosAndRposModule
              defaultProfitCenter="RPOS"
              catalog={catalog}
              members={members}
              activeRole={activeRole}
              onRefresh={loadAllData}
              notify={notify}
            />
          )}

          {activeNav === 'accounting' && (
            <AccountingModule
              payments={payments}
              apInvoices={apInvoices}
              glSummary={glSummary}
              activeRole={activeRole}
              onRefresh={loadAllData}
              notify={notify}
            />
          )}
        </main>
      </div>

      <BackofficeJarvis
        activeRole={activeRole}
        activeScreen={activeNav}
        selectedMemberId={null}
        voiceEnabled={voiceEnabled}
        onToggleVoice={() => {
          if (voiceEnabled) window.speechSynthesis?.cancel()
          setVoiceEnabled((v) => !v)
        }}
        speakText={speakBritish}
        onDataMutated={loadAllData}
      />
    </div>
  )
}