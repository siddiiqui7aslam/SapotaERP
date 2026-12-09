import { useEffect, useState } from 'react'
import {
  BedDouble,
  Building2,
  CalendarDays,
  CheckCircle2,
  Flag,
  MapPin,
  PartyPopper,
  Radio,
  RotateCcw,
  UserPlus,
  Users,
  Crosshair
} from 'lucide-react'
import { backofficeApi } from '../api/backofficeApi'

const money = (v) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(v || 0))

const todayIso = (offset = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return d.toISOString().slice(0, 10)
}
export function AdminModule({
  club,
  profitCenters,
  staff,
  zones,
  members,
  onRefresh,
  notify
}) {
  const [pcDrafts, setPcDrafts] = useState({})
  const [simMemberId, setSimMemberId] = useState(1)
  const [calibratingId, setCalibratingId] = useState(null)

  useEffect(() => {
    const map = {}
    profitCenters.forEach((p) => {
      map[p.ProfitCenterId] = {
        serviceChargePct: p.ServiceChargePct,
        taxPct: p.TaxPct
      }
    })
    setPcDrafts(map)
  }, [profitCenters])

  async function saveProfitCenter(id) {
    const d = pcDrafts[id]
    if (!d) return
    try {
      await backofficeApi.updateProfitCenter(id, {
        serviceChargePct: Number(d.serviceChargePct),
        taxPct: Number(d.taxPct)
      })
      notify('Profit center rates updated.')
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  async function simulateArrival(zone) {
    try {
      const res = await backofficeApi.sendGeoPing({
        memberId: Number(simMemberId),
        latitude: zone.Latitude,
        longitude: zone.Longitude
      })
      notify(
        res?.Triggered
          ? `Triggered arrival for ${res.FullName} at ${zone.ZoneName}.`
          : `${res?.Reason}: ${res?.NearestZoneName || zone.ZoneName}`
      )
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  function calibrateToMyGps(zone) {
    if (!navigator.geolocation) {
      notify('Browser geolocation is unavailable on this device.', 'error')
      return
    }
    setCalibratingId(zone.ZoneId)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await backofficeApi.calibrateGeoZone(zone.ZoneId, {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            radiusMeters: 25
          })
          await backofficeApi.resetGeoCooldown({ memberId: null, zoneId: zone.ZoneId })
          notify(
            `${zone.ZoneName} calibrated to ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (25m radius). Cooldown reset.`
          )
          onRefresh()
        } catch (err) {
          notify(err.message, 'error')
        } finally {
          setCalibratingId(null)
        }
      },
      (err) => {
        notify(`GPS lock failed: ${err.message}`, 'error')
        setCalibratingId(null)
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    )
  }

  async function resetCooldown() {
    try {
      const res = await backofficeApi.resetGeoCooldown({ memberId: null, zoneId: null })
      notify(`Reset ${res?.ClearedRows ?? 0} recent geospace arrival records.`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="erp-card rounded-2xl p-6 lg:col-span-5">
          <div className="flex items-center gap-2 text-cyan-400">
            <Building2 className="h-5 w-5" />
            <h2 className="text-lg font-semibold text-white">Club Configuration</h2>
          </div>
          {club && (
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between border-b border-slate-800 py-2">
                <span className="text-slate-400">Club Name</span>
                <span className="font-semibold text-white">{club.ClubName}</span>
              </div>
              <div className="flex justify-between border-b border-slate-800 py-2">
                <span className="text-slate-400">Club Code</span>
                <span className="font-mono-code text-cyan-300">{club.ClubCode}</span>
              </div>
              <div className="flex justify-between border-b border-slate-800 py-2">
                <span className="text-slate-400">Location</span>
                <span className="text-slate-200">{club.Location}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-400">Base Currency</span>
                <span className="text-emerald-300">{club.CurrencyCode}</span>
              </div>
            </div>
          )}

          <h3 className="mt-6 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Active Staff & Permissions
          </h3>
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
            {staff.map((s) => (
              <div
                key={s.StaffId}
                className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2 text-xs"
              >
                <div>
                  <p className="font-medium text-white">{s.FullName}</p>
                  <p className="text-[11px] text-slate-400">
                    {s.RoleName} · {s.Department}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {s.CanApprovePayments && (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                      AR/AP Auth
                    </span>
                  )}
                  {s.CanOverridePos && (
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-300">
                      POS Override
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="erp-card rounded-2xl p-6 lg:col-span-7">
          <h2 className="text-lg font-semibold text-white">
            Profit Centers, Service Charge & Tax Rules
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2.5">Code</th>
                  <th className="pb-2.5">Profit Center</th>
                  <th className="pb-2.5">GL Rev</th>
                  <th className="pb-2.5">Service Chg %</th>
                  <th className="pb-2.5">Tax %</th>
                  <th className="pb-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {profitCenters.map((pc) => {
                  const d = pcDrafts[pc.ProfitCenterId] || {
                    serviceChargePct: pc.ServiceChargePct,
                    taxPct: pc.TaxPct
                  }
                  return (
                    <tr key={pc.ProfitCenterId}>
                      <td className="py-3 font-mono-code font-semibold text-cyan-300">{pc.Code}</td>
                      <td className="py-3 text-white">{pc.Name}</td>
                      <td className="py-3 font-mono-code text-slate-400">{pc.RevenueGlCode}</td>
                      <td className="py-3">
                        <input
                          type="number"
                          step="0.25"
                          value={d.serviceChargePct}
                          onChange={(e) =>
                            setPcDrafts((prev) => ({
                              ...prev,
                              [pc.ProfitCenterId]: { ...d, serviceChargePct: e.target.value }
                            }))
                          }
                          className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                        />
                      </td>
                      <td className="py-3">
                        <input
                          type="number"
                          step="0.25"
                          value={d.taxPct}
                          onChange={(e) =>
                            setPcDrafts((prev) => ({
                              ...prev,
                              [pc.ProfitCenterId]: { ...d, taxPct: e.target.value }
                            }))
                          }
                          className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white"
                        />
                      </td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => saveProfitCenter(pc.ProfitCenterId)}
                          className="rounded-lg bg-cyan-500/20 px-3 py-1.5 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/30"
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="erp-card rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-lg font-semibold text-white">Geospace Command & Field Calibration</h2>
              <p className="text-xs text-slate-400">
                SQL Server GEOGRAPHY engine · Calibrate any zone to your live GPS (25m test radius)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={simMemberId}
              onChange={(e) => setSimMemberId(Number(e.target.value))}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              {members.map((m) => (
                <option key={m.MemberId} value={m.MemberId}>
                  {m.MemberNo} · {m.FullName}
                </option>
              ))}
            </select>
            <button
              onClick={resetCooldown}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset All Cooldowns
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3 lg:grid-cols-5">
          {zones.map((z) => (
            <div
              key={z.ZoneId}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/65 p-4"
            >
              <div>
                <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {z.LinkedModule}
                </span>
                <h4 className="mt-2 text-sm font-semibold text-white">{z.ZoneName}</h4>
                <p className="mt-1 font-mono-code text-[11px] text-slate-400">
                  {Number(z.Latitude).toFixed(5)}, {Number(z.Longitude).toFixed(5)}
                </p>
                <p className="text-[11px] text-slate-500">Radius: {z.RadiusMeters}m</p>
              </div>
              <div className="mt-4 space-y-2">
                <button
                  onClick={() => calibrateToMyGps(z)}
                  disabled={calibratingId === z.ZoneId}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-cyan-500/20 py-2 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-500/35 hover:bg-cyan-500/30 disabled:opacity-50"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  {calibratingId === z.ZoneId ? 'Locking GPS...' : 'Calibrate to My GPS (25m)'}
                </button>
                <button
                  onClick={() => simulateArrival(z)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <Radio className="h-3.5 w-3.5" />
                  Simulate Entry
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
export function MembershipModule({ members, onRefresh, notify }) {
  const [search, setSearch] = useState('')
  const [inspectData, setInspectData] = useState(null)
  const [form, setForm] = useState({
    memberNo: `APG-${1011 + members.length}`,
    fullName: '',
    email: '',
    phone: '+1-480-555-0199',
    membershipTier: 'Championship Golf',
    golfHandicap: 10.5,
    creditLimit: 7500,
    dietaryNotes: '',
    preferredTeeWindow: '08:00 AM'
  })

  async function handleOnboard(e) {
    e.preventDefault()
    try {
      await backofficeApi.createMember({
        ...form,
        golfHandicap: form.golfHandicap ? Number(form.golfHandicap) : null,
        creditLimit: Number(form.creditLimit)
      })
      notify(`Member ${form.fullName} onboarded to Apogee Club.`)
      setForm((f) => ({
        ...f,
        memberNo: `APG-${Math.floor(1020 + Math.random() * 8900)}`,
        fullName: '',
        email: ''
      }))
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  async function toggleStatus(m) {
    const next = m.MembershipStatus === 'Active' ? 'Suspended' : 'Active'
    try {
      await backofficeApi.updateMemberStatus(m.MemberId, {
        membershipStatus: next,
        creditLimit: null
      })
      notify(`${m.FullName} status set to ${next}.`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  async function openMember360(memberId) {
    try {
      const data = await backofficeApi.getMemberDashboard(memberId)
      setInspectData(data)
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  const filtered = members.filter(
    (m) =>
      m.FullName.toLowerCase().includes(search.toLowerCase()) ||
      m.MemberNo.toLowerCase().includes(search.toLowerCase()) ||
      m.MembershipTier.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="erp-card rounded-2xl p-6 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-semibold text-white">
              Apogee Member Directory ({members.length})
            </h2>
          </div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, ID, or tier..."
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white outline-none focus:border-cyan-500"
          />
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="pb-2.5">Member</th>
                <th className="pb-2.5">Tier</th>
                <th className="pb-2.5">Dietary</th>
                <th className="pb-2.5">AR Dues</th>
                <th className="pb-2.5">Status</th>
                <th className="pb-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((m) => (
                <tr key={m.MemberId} className="hover:bg-slate-900/50">
                  <td className="py-3">
                    <p className="font-semibold text-white">{m.FullName}</p>
                    <p className="font-mono-code text-[11px] text-slate-400">{m.MemberNo}</p>
                  </td>
                  <td className="py-3 text-slate-300">{m.MembershipTier}</td>
                  <td className="py-3 text-slate-400">{m.DietaryNotes || '—'}</td>
                  <td className="py-3">
                    <span className="font-semibold text-amber-300">{money(m.ArBalance)}</span>
                    {Number(m.PendingPayments || 0) > 0 && (
                      <span className="block text-[10px] text-cyan-300">
                        {money(m.PendingPayments)} pending
                      </span>
                    )}
                  </td>
                  <td className="py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        m.MembershipStatus === 'Active'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {m.MembershipStatus}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() => openMember360(m.MemberId)}
                        className="rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/30"
                      >
                        360°
                      </button>
                      <button
                        onClick={() => toggleStatus(m)}
                        className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                      >
                        {m.MembershipStatus === 'Active' ? 'Suspend' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {inspectData?.member && (
          <div className="mt-6 rounded-xl border border-cyan-500/35 bg-slate-950/90 p-5">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-cyan-300">
                  Member 360° · {inspectData.member.FullName} ({inspectData.member.MemberNo})
                </h4>
                <p className="text-xs text-slate-400">
                  Handicap: {inspectData.member.GolfHandicap ?? 'N/A'} · Credit Limit:{' '}
                  {money(inspectData.member.CreditLimit)} · Dues:{' '}
                  {money(inspectData.member.ArBalance)}
                </p>
              </div>
              <button
                onClick={() => setInspectData(null)}
                className="rounded-lg bg-slate-800 px-3 py-1 text-xs text-slate-300"
              >
                Close
              </button>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-lg bg-slate-900 p-3">
                <p className="text-slate-400">Tee Times</p>
                <p className="mt-1 text-lg font-bold text-white">
                  {inspectData.teeTimes?.length || 0}
                </p>
              </div>
              <div className="rounded-lg bg-slate-900 p-3">
                <p className="text-slate-400">Villas & Events</p>
                <p className="mt-1 text-lg font-bold text-white">
                  {(inspectData.roomReservations?.length || 0) +
                    (inspectData.banquetBookings?.length || 0)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-900 p-3">
                <p className="text-slate-400">Open Folio Chits</p>
                <p className="mt-1 text-lg font-bold text-amber-300">
                  {inspectData.folioCharges?.length || 0}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleOnboard} className="erp-card h-fit rounded-2xl p-6 lg:col-span-4">
        <div className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-emerald-400" />
          <h2 className="text-lg font-semibold text-white">Onboard New Member</h2>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div>
            <label className="text-slate-400">Member Number</label>
            <input
              required
              value={form.memberNo}
              onChange={(e) => setForm({ ...form, memberNo: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="text-slate-400">Full Name</label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              placeholder="e.g. Daniel Park"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-400">Email</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="d.park@club.com"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400">Phone</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
          </div>
          <div>
            <label className="text-slate-400">Membership Tier</label>
            <select
              value={form.membershipTier}
              onChange={(e) => setForm({ ...form, membershipTier: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            >
              <option value="Founding Platinum">Founding Platinum</option>
              <option value="Championship Golf">Championship Golf</option>
              <option value="Executive Villa">Executive Villa</option>
              <option value="Social & Dining">Social & Dining</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-400">Handicap</label>
              <input
                type="number"
                step="0.1"
                value={form.golfHandicap}
                onChange={(e) => setForm({ ...form, golfHandicap: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400">Credit Limit ($)</label>
              <input
                type="number"
                value={form.creditLimit}
                onChange={(e) => setForm({ ...form, creditLimit: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
          </div>
          <div>
            <label className="text-slate-400">Dietary Notes</label>
            <input
              value={form.dietaryNotes}
              onChange={(e) => setForm({ ...form, dietaryNotes: e.target.value })}
              placeholder="e.g. No shellfish"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            />
          </div>
          <button
            type="submit"
            className="mt-2 w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            Create Member Account
          </button>
        </div>
      </form>
    </div>
  )
}

export function BmsModule({ teeTimes, roomReservations, banquetBookings }) {
  return (
    <div className="space-y-6">
      <div className="erp-card rounded-2xl p-6">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-cyan-400" />
          <div>
            <h2 className="text-lg font-semibold text-white">
              Booking Management System (BMS Master Schedule)
            </h2>
            <p className="text-xs text-slate-400">
              Unified cross-facility view across Golf, Luxury Villas, and Banquets & Events
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Golf Tee Times ({teeTimes.length})
            </h3>
            <div className="mt-3 space-y-2.5">
              {teeTimes.map((t) => (
                <div key={t.TeeTimeId} className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-xs">
                  <div className="flex justify-between font-semibold text-white">
                    <span>
                      {String(t.PlayDate).slice(0, 10)} · {String(t.SlotTime).slice(0, 5)}
                    </span>
                    <span className="text-emerald-300">{t.Status}</span>
                  </div>
                  <p className="mt-1 text-slate-300">
                    {t.FullName} ({t.PlayersCount}p)
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
              Villa Stays ({roomReservations.length})
            </h3>
            <div className="mt-3 space-y-2.5">
              {roomReservations.map((r) => (
                <div key={r.ReservationId} className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-xs">
                  <div className="flex justify-between font-semibold text-white">
                    <span>{r.RoomName}</span>
                    <span className="text-cyan-300">{r.Status}</span>
                  </div>
                  <p className="mt-1 text-slate-300">
                    {r.FullName} · {String(r.CheckInDate).slice(0, 10)} → {String(r.CheckOutDate).slice(0, 10)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-400">
              Banquets & Halls ({banquetBookings.length})
            </h3>
            <div className="mt-3 space-y-2.5">
              {banquetBookings.map((b) => (
                <div key={b.EventId} className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 text-xs">
                  <div className="flex justify-between font-semibold text-white">
                    <span>{b.EventTitle}</span>
                    <span className="text-amber-300">{money(b.TotalCharged)}</span>
                  </div>
                  <p className="mt-1 text-slate-300">
                    {b.VenueName} · {String(b.EventDate).slice(0, 10)} ({b.GuestCount} guests)
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function GolfBackofficeModule({ teeTimes, members, activeRole, onRefresh, notify }) {
  const [form, setForm] = useState({
    memberId: 1,
    playDate: todayIso(1),
    slotTime: '08:00',
    playersCount: 2,
    cartRequested: true,
    rentalGear: ''
  })

  async function handleBook(e) {
    e.preventDefault()
    try {
      await backofficeApi.bookTeeTime({
        ...form,
        memberId: Number(form.memberId),
        playersCount: Number(form.playersCount),
        rentalGear: form.rentalGear || null,
        postedBy: `Starter-${activeRole}`
      })
      notify('Tee time booked on starter sheet & billed to member.')
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  async function setStatus(id, status) {
    try {
      await backofficeApi.updateTeeTimeStatus(id, status)
      notify(`Tee time #${id} marked ${status}.`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="erp-card rounded-2xl p-6 lg:col-span-8">
        <div className="flex items-center gap-2">
          <Flag className="h-5 w-5 text-emerald-400" />
          <h2 className="text-lg font-semibold text-white">Golf Backoffice & Starter Tee Sheet</h2>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="pb-2.5">Date & Slot</th>
                <th className="pb-2.5">Member</th>
                <th className="pb-2.5">Players & Gear</th>
                <th className="pb-2.5">Status</th>
                <th className="pb-2.5 text-right">Starter Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {teeTimes.map((t) => (
                <tr key={t.TeeTimeId}>
                  <td className="py-3 font-mono-code text-white">
                    {String(t.PlayDate).slice(0, 10)} · {String(t.SlotTime).slice(0, 5)}
                  </td>
                  <td className="py-3">
                    <p className="font-semibold text-white">{t.FullName}</p>
                    <p className="text-[11px] text-slate-400">
                      {t.MemberNo} · HCP {t.GolfHandicap ?? '—'}
                    </p>
                  </td>
                  <td className="py-3 text-slate-300">
                    {t.PlayersCount} players · {t.CartRequested ? 'GPS Cart' : 'Walk'}
                    {t.RentalGear ? ` · ${t.RentalGear}` : ''}
                  </td>
                  <td className="py-3">
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      {t.Status}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    <div className="flex justify-end gap-1.5">
                      {['CheckedIn', 'OnCourse', 'Completed'].map((st) => (
                        <button
                          key={st}
                          onClick={() => setStatus(t.TeeTimeId, st)}
                          className="rounded-lg bg-slate-800 px-2.5 py-1 text-[10px] text-slate-200 hover:bg-emerald-500/25 hover:text-emerald-200"
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={handleBook} className="erp-card h-fit rounded-2xl p-6 lg:col-span-4">
        <h3 className="text-base font-semibold text-white">Book Member Tee Time</h3>
        <div className="mt-4 space-y-3 text-xs">
          <div>
            <label className="text-slate-400">Member</label>
            <select
              value={form.memberId}
              onChange={(e) => setForm({ ...form, memberId: Number(e.target.value) })}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            >
              {members.map((m) => (
                <option key={m.MemberId} value={m.MemberId}>
                  {m.MemberNo} · {m.FullName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-400">Date</label>
              <input
                type="date"
                value={form.playDate}
                onChange={(e) => setForm({ ...form, playDate: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400">Slot</label>
              <input
                type="time"
                value={form.slotTime}
                onChange={(e) => setForm({ ...form, slotTime: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-400">Players</label>
              <input
                type="number"
                min="1"
                max="4"
                value={form.playersCount}
                onChange={(e) => setForm({ ...form, playersCount: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400">Rental Gear</label>
              <select
                value={form.rentalGear}
                onChange={(e) => setForm({ ...form, rentalGear: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              >
                <option value="">None</option>
                <option value="Titleist Club Set">Titleist Clubs</option>
                <option value="Pro Court Racket">Court Racket</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 pt-1 text-slate-300">
            <input
              type="checkbox"
              checked={form.cartRequested}
              onChange={(e) => setForm({ ...form, cartRequested: e.target.checked })}
            />
            Include GPS Electric Cart ($45)
          </label>
          <button
            type="submit"
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            Confirm & Bill Member
          </button>
        </div>
      </form>
    </div>
  )
}

export function RoomsModule({ rooms, reservations, members, activeRole, onRefresh, notify }) {
  const [form, setForm] = useState({
    memberId: 1,
    roomId: 1,
    checkInDate: todayIso(1),
    checkOutDate: todayIso(3),
    guestsCount: 2
  })

  async function handleBook(e) {
    e.preventDefault()
    try {
      await backofficeApi.bookRoom({
        ...form,
        memberId: Number(form.memberId),
        roomId: Number(form.roomId),
        guestsCount: Number(form.guestsCount),
        postedBy: `FrontDesk-${activeRole}`
      })
      notify('Villa reservation confirmed & posted to member folio.')
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  async function updateStatus(id, status) {
    try {
      await backofficeApi.updateRoomStatus(id, status)
      notify(`Reservation #${id} set to ${status}.`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {rooms.map((r) => (
          <div key={r.RoomId} className="erp-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono-code text-xs font-semibold text-cyan-300">
                {r.RoomNumber}
              </span>
              <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] text-emerald-300">
                {r.Status}
              </span>
            </div>
            <h3 className="mt-2 text-sm font-semibold text-white">{r.RoomName}</h3>
            <p className="mt-1 text-xs text-slate-400">
              {r.RoomType} · Max {r.MaxGuests} guests · {money(r.NightlyRate)}/night
            </p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="erp-card rounded-2xl p-6 lg:col-span-8">
          <div className="flex items-center gap-2">
            <BedDouble className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-semibold text-white">Villa Reservations</h2>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2.5">Villa</th>
                  <th className="pb-2.5">Member</th>
                  <th className="pb-2.5">Stay Dates</th>
                  <th className="pb-2.5">Base</th>
                  <th className="pb-2.5">Status</th>
                  <th className="pb-2.5 text-right">Desk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {reservations.map((res) => (
                  <tr key={res.ReservationId}>
                    <td className="py-3 font-medium text-white">
                      {res.RoomNumber} · {res.RoomName}
                    </td>
                    <td className="py-3 text-slate-300">{res.FullName}</td>
                    <td className="py-3 font-mono-code text-slate-400">
                      {String(res.CheckInDate).slice(0, 10)} → {String(res.CheckOutDate).slice(0, 10)}
                    </td>
                    <td className="py-3 text-amber-300">{money(res.TotalEstimated)}</td>
                    <td className="py-3">
                      <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-[10px] text-cyan-300">
                        {res.Status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => updateStatus(res.ReservationId, 'CheckedIn')}
                          className="rounded bg-slate-800 px-2 py-1 text-[10px] text-emerald-300 hover:bg-slate-700"
                        >
                          Check-In
                        </button>
                        <button
                          onClick={() => updateStatus(res.ReservationId, 'CheckedOut')}
                          className="rounded bg-slate-800 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-700"
                        >
                          Check-Out
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <form onSubmit={handleBook} className="erp-card h-fit rounded-2xl p-6 lg:col-span-4">
          <h3 className="text-base font-semibold text-white">Reserve Villa for Member</h3>
          <div className="mt-4 space-y-3 text-xs">
            <div>
              <label className="text-slate-400">Member</label>
              <select
                value={form.memberId}
                onChange={(e) => setForm({ ...form, memberId: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              >
                {members.map((m) => (
                  <option key={m.MemberId} value={m.MemberId}>
                    {m.MemberNo} · {m.FullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-slate-400">Villa / Suite</label>
              <select
                value={form.roomId}
                onChange={(e) => setForm({ ...form, roomId: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              >
                {rooms.map((r) => (
                  <option key={r.RoomId} value={r.RoomId}>
                    {r.RoomNumber} · {r.RoomName} ({money(r.NightlyRate)}/nt)
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-400">Check-In</label>
                <input
                  type="date"
                  value={form.checkInDate}
                  onChange={(e) => setForm({ ...form, checkInDate: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="text-slate-400">Check-Out</label>
                <input
                  type="date"
                  value={form.checkOutDate}
                  onChange={(e) => setForm({ ...form, checkOutDate: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-cyan-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-cyan-400"
            >
              Confirm Villa Stay
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function BanquetsModule({
  venues,
  foodPackages,
  bookings,
  members,
  activeRole,
  onRefresh,
  notify
}) {
  const [form, setForm] = useState({
    memberId: 1,
    venueId: 1,
    foodPackageId: 3,
    eventTitle: 'Corporate Golf Invitational Dinner',
    eventDate: todayIso(5),
    startTime: '18:00',
    endTime: '22:00',
    guestCount: 45,
    gratuity: 200
  })

  async function handleBook(e) {
    e.preventDefault()
    try {
      await backofficeApi.bookBanquet({
        ...form,
        memberId: Number(form.memberId),
        venueId: Number(form.venueId),
        foodPackageId: form.foodPackageId ? Number(form.foodPackageId) : null,
        guestCount: Number(form.guestCount),
        gratuity: Number(form.gratuity || 0),
        postedBy: `B&E-${activeRole}`
      })
      notify('Banquet event confirmed & charged to member AR dues.')
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="erp-card rounded-2xl p-6 lg:col-span-8">
        <div className="flex items-center gap-2">
          <PartyPopper className="h-5 w-5 text-amber-400" />
          <h2 className="text-lg font-semibold text-white">Banquets & Events (B&E)</h2>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="pb-2.5">Event</th>
                <th className="pb-2.5">Member</th>
                <th className="pb-2.5">Venue & Time</th>
                <th className="pb-2.5">Guests</th>
                <th className="pb-2.5">Total Billed</th>
                <th className="pb-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {bookings.map((b) => (
                <tr key={b.EventId}>
                  <td className="py-3">
                    <p className="font-semibold text-white">{b.EventTitle}</p>
                    <p className="text-[11px] text-slate-400">{b.PackageName || 'Venue Only'}</p>
                  </td>
                  <td className="py-3 text-slate-300">{b.FullName}</td>
                  <td className="py-3 text-slate-300">
                    {b.VenueName}
                    <span className="block font-mono-code text-[11px] text-slate-400">
                      {String(b.EventDate).slice(0, 10)} · {String(b.StartTime).slice(0, 5)}–
                      {String(b.EndTime).slice(0, 5)}
                    </span>
                  </td>
                  <td className="py-3 text-slate-300">{b.GuestCount}</td>
                  <td className="py-3 font-semibold text-amber-300">{money(b.TotalCharged)}</td>
                  <td className="py-3">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      {b.Status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <form onSubmit={handleBook} className="erp-card h-fit rounded-2xl p-6 lg:col-span-4">
        <h3 className="text-base font-semibold text-white">Book Hall / Event</h3>
        <div className="mt-4 space-y-3 text-xs">
          <div>
            <label className="text-slate-400">Member</label>
            <select
              value={form.memberId}
              onChange={(e) => setForm({ ...form, memberId: Number(e.target.value) })}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            >
              {members.map((m) => (
                <option key={m.MemberId} value={m.MemberId}>
                  {m.MemberNo} · {m.FullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-slate-400">Event Title</label>
            <input
              required
              value={form.eventTitle}
              onChange={(e) => setForm({ ...form, eventTitle: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="text-slate-400">Venue</label>
            <select
              value={form.venueId}
              onChange={(e) => setForm({ ...form, venueId: Number(e.target.value) })}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            >
              {venues.map((v) => (
                <option key={v.VenueId} value={v.VenueId}>
                  {v.VenueName} ({money(v.HourlyRate)}/hr)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-slate-400">Food Package</label>
            <select
              value={form.foodPackageId}
              onChange={(e) => setForm({ ...form, foodPackageId: Number(e.target.value) })}
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            >
              {foodPackages.map((fp) => (
                <option key={fp.FoodPackageId} value={fp.FoodPackageId}>
                  {fp.PackageName} ({money(fp.PricePerGuest)}/guest)
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-slate-400">Date</label>
              <input
                type="date"
                value={form.eventDate}
                onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-2 py-2 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400">Start</label>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-2 py-2 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400">End</label>
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-2 py-2 text-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-slate-400">Guests</label>
              <input
                type="number"
                value={form.guestCount}
                onChange={(e) => setForm({ ...form, guestCount: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="text-slate-400">Gratuity ($)</label>
              <input
                type="number"
                value={form.gratuity}
                onChange={(e) => setForm({ ...form, gratuity: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            Confirm & Post to Dues
          </button>
        </div>
      </form>
    </div>
  )
}