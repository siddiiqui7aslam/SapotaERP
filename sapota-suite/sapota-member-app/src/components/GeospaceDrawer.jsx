import { useState } from 'react'
import { Compass, MapPin, Radio, RotateCcw, X, Navigation } from 'lucide-react'
import { sapotaApi } from '../api/sapotaApi'

export default function GeospaceDrawer({
  open,
  onClose,
  zones,
  activeMember,
  onArrivalResult
}) {
  const [busyZoneId, setBusyZoneId] = useState(null)
  const [gpsBusy, setGpsBusy] = useState(false)
  const [statusNote, setStatusNote] = useState('')

  if (!open) return null

  async function triggerSimulatedZone(zone) {
    if (!activeMember) return
    setBusyZoneId(zone.ZoneId)
    setStatusNote('')
    try {
      const res = await sapotaApi.sendGeoPing({
        memberId: activeMember.MemberId,
        latitude: zone.Latitude,
        longitude: zone.Longitude
      })
      if (res?.Triggered) {
        setStatusNote(`Entered ${zone.ZoneName} (${res.DistanceMeters}m). Staff alerted live.`)
      } else {
        setStatusNote(`${res?.Reason || 'No trigger'} — ${res?.NearestZoneName || zone.ZoneName} (${res?.DistanceMeters ?? 0}m).`)
      }
      onArrivalResult?.(res)
    } catch (err) {
      setStatusNote(err.message)
    } finally {
      setBusyZoneId(null)
    }
  }

  async function triggerLiveGps() {
    if (!activeMember || !navigator.geolocation) {
      setStatusNote('Browser geolocation is unavailable.')
      return
    }
    setGpsBusy(true)
    setStatusNote('Acquiring live GPS fix...')
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await sapotaApi.sendGeoPing({
            memberId: activeMember.MemberId,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude
          })
          setStatusNote(
            res?.Triggered
              ? `Live GPS matched ${res.ZoneName} (${res.DistanceMeters}m).`
              : `${res?.Reason}: nearest is ${res?.NearestZoneName || 'None'} (${res?.DistanceMeters ?? 0}m).`
          )
          onArrivalResult?.(res)
        } catch (err) {
          setStatusNote(err.message)
        } finally {
          setGpsBusy(false)
        }
      },
      (err) => {
        setStatusNote(`GPS error: ${err.message}`)
        setGpsBusy(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  async function handleResetCooldown() {
    if (!activeMember) return
    try {
      const res = await sapotaApi.resetGeoCooldown({
        memberId: activeMember.MemberId,
        zoneId: null
      })
      setStatusNote(`Cooldown cleared (${res?.ClearedRows ?? 0} recent arrivals reset).`)
    } catch (err) {
      setStatusNote(err.message)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="glass-panel flex h-full w-full max-w-md flex-col border-l border-[#d4af37]/25 p-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                Apogee Geospace
              </h3>
              <p className="text-xs text-stone-400">
                Spatial Arrival Engine · {activeMember?.FullName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-stone-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            onClick={triggerLiveGps}
            disabled={gpsBusy}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500/20 px-4 py-2.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/35 transition hover:bg-emerald-500/30 disabled:opacity-50"
          >
            <Navigation className="h-4 w-4" />
            {gpsBusy ? 'Locating...' : 'Ping Live GPS'}
          </button>
          <button
            onClick={handleResetCooldown}
            className="flex items-center justify-center gap-2 rounded-xl bg-white/5 px-4 py-2.5 text-xs font-medium text-stone-300 ring-1 ring-white/10 transition hover:bg-white/10"
          >
            <RotateCcw className="h-4 w-4" />
            Reset Cooldown
          </button>
        </div>

        {statusNote && (
          <div className="mt-4 rounded-xl border border-[#d4af37]/30 bg-[#d4af37]/10 px-4 py-3 text-xs text-[#f5e3a3]">
            {statusNote}
          </div>
        )}

        <div className="mt-5 flex-1 space-y-3 overflow-y-auto pr-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-stone-400">
            Simulate Zone Entry
          </p>
          {zones.map((zone) => (
            <div
              key={zone.ZoneId}
              className="rounded-2xl border border-white/10 bg-black/35 p-4 transition hover:border-[#d4af37]/35"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-[#d4af37]" />
                    <span className="text-sm font-semibold text-white">{zone.ZoneName}</span>
                  </div>
                  <p className="mt-1 text-xs text-stone-400">
                    Module: <span className="text-emerald-300">{zone.LinkedModule}</span> · Radius {zone.RadiusMeters}m
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-stone-500">
                    {Number(zone.Latitude).toFixed(4)}, {Number(zone.Longitude).toFixed(4)}
                  </p>
                </div>
                <button
                  onClick={() => triggerSimulatedZone(zone)}
                  disabled={busyZoneId === zone.ZoneId}
                  className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#d4af37] px-3 py-2 text-xs font-semibold text-black transition hover:bg-[#e5c458] disabled:opacity-50"
                >
                  <Radio className="h-3.5 w-3.5" />
                  {busyZoneId === zone.ZoneId ? 'Pinging...' : 'Enter'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}