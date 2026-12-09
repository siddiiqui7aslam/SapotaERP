import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  Bell,
  Crosshair,
  Navigation,
  Radio,
  RotateCcw,
  ShieldCheck,
  Smartphone
} from 'lucide-react'
import { sapotaApi } from '../api/sapotaApi'

function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export default function LiveGpsTracker({
  members,
  selectedMemberId,
  onSelectMember,
  zones,
  onZonesUpdated,
  onExitMobileMode
}) {
  const [selectedZoneId, setSelectedZoneId] = useState(zones[0]?.ZoneId || 1)
  const [tracking, setTracking] = useState(false)
  const [wakeLockActive, setWakeLockActive] = useState(false)
  const [notifPermission, setNotifPermission] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  )
  const [coords, setCoords] = useState(null)
  const [distanceMeters, setDistanceMeters] = useState(null)
  const [insideZone, setInsideZone] = useState(false)
  const [calibrating, setCalibrating] = useState(false)
  const [logs, setLogs] = useState([])

  const watchIdRef = useRef(null)
  const wakeLockRef = useRef(null)
  const wasInsideRef = useRef(null)
  const pingBusyRef = useRef(false)
  const memberIdRef = useRef(selectedMemberId)
  const activeZoneRef = useRef(null)

  const activeZone = zones.find((z) => z.ZoneId === Number(selectedZoneId)) || zones[0] || null
  const activeMember = members.find((m) => m.MemberId === Number(selectedMemberId)) || members[0]

  useEffect(() => {
    memberIdRef.current = Number(selectedMemberId)
  }, [selectedMemberId])

  useEffect(() => {
    if (zones.length && !zones.some((z) => z.ZoneId === Number(selectedZoneId))) {
      setSelectedZoneId(zones[0].ZoneId)
    }
  }, [zones, selectedZoneId])

  useEffect(() => {
    activeZoneRef.current = activeZone
  }, [activeZone])

  const appendLog = useCallback((text, tone = 'info') => {
    const time = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
    setLogs((prev) => [{ time, text, tone }, ...prev].slice(0, 20))
  }, [])

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }
  }, [])

  const notifyPhone = useCallback(async (title, body) => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready
        await reg.showNotification(title, {
          body,
          tag: `sapota-geo-${Date.now()}`,
          vibrate: [200, 100, 200]
        })
        return
      }
    } catch {
      // Fallback handled below
    }
    try {
      new Notification(title, { body })
    } catch {
      // Browser blocked direct Notification constructor
    }
  }, [])

  const acquireWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator)) return
    try {
      wakeLockRef.current = await navigator.wakeLock.request('screen')
      setWakeLockActive(true)
      wakeLockRef.current.addEventListener('release', () => setWakeLockActive(false))
    } catch {
      setWakeLockActive(false)
    }
  }, [])

  const releaseWakeLock = useCallback(async () => {
    try {
      await wakeLockRef.current?.release()
    } catch {
      // Already released
    }
    wakeLockRef.current = null
    setWakeLockActive(false)
  }, [])

  useEffect(() => {
    const handleVis = () => {
      if (document.visibilityState === 'visible' && tracking) {
        acquireWakeLock()
      }
    }
    document.addEventListener('visibilitychange', handleVis)
    return () => document.removeEventListener('visibilitychange', handleVis)
  }, [tracking, acquireWakeLock])

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current)
      }
      releaseWakeLock()
    }
  }, [releaseWakeLock])

  async function requestNotifications() {
    if (typeof Notification === 'undefined') return
    const perm = await Notification.requestPermission()
    setNotifPermission(perm)
    if (perm === 'granted') {
      await notifyPhone('Sapota Geospace Ready', 'Real-time 25m exit & re-entry alerts enabled.')
      appendLog('Phone notifications granted.', 'success')
    } else {
      appendLog(`Notification permission: ${perm}`, 'error')
    }
  }

  async function evaluateBoundary(lat, lng, accuracy) {
    const zone = activeZoneRef.current
    if (!zone) return

    const dist = haversineMeters(lat, lng, Number(zone.Latitude), Number(zone.Longitude))
    const radius = Number(zone.RadiusMeters || 25)
    const nowInside = dist <= radius

    setCoords({ lat, lng, accuracy })
    setDistanceMeters(dist)
    setInsideZone(nowInside)

    const prevInside = wasInsideRef.current

    if (prevInside === null) {
      wasInsideRef.current = nowInside
      appendLog(
        `Initial GPS lock: ${dist.toFixed(1)}m from ${zone.ZoneName} (${nowInside ? 'INSIDE' : 'OUTSIDE'}).`
      )
      if (nowInside) {
        await triggerArrivalPing(lat, lng, zone)
      }
      return
    }

    if (prevInside && !nowInside) {
      wasInsideRef.current = false
      appendLog(`EXITED ${zone.ZoneName} (${dist.toFixed(1)}m > ${radius}m). Resetting cooldown...`, 'warn')
      try {
        await sapotaApi.resetGeoCooldown({
          memberId: memberIdRef.current,
          zoneId: zone.ZoneId
        })
        await notifyPhone(
          `Exited ${zone.ZoneName}`,
          `You are ${dist.toFixed(1)}m away. Cooldown reset—walk back within ${radius}m to trigger re-entry.`
        )
        appendLog('Cooldown auto-reset complete. Ready for re-entry.', 'warn')
      } catch (err) {
        appendLog(`Cooldown reset error: ${err.message}`, 'error')
      }
      return
    }

    if (!prevInside && nowInside) {
      wasInsideRef.current = true
      appendLog(`RE-ENTERED ${zone.ZoneName} (${dist.toFixed(1)}m <= ${radius}m). Pinging server...`, 'success')
      await triggerArrivalPing(lat, lng, zone)
    }
  }

  async function triggerArrivalPing(lat, lng, zone) {
    if (pingBusyRef.current) return
    pingBusyRef.current = true
    try {
      const res = await sapotaApi.sendGeoPing({
        memberId: memberIdRef.current,
        latitude: lat,
        longitude: lng
      })
      if (res?.Triggered) {
        await notifyPhone(
          `Welcome to ${res.ZoneName}`,
          `Checked in (${res.DistanceMeters}m). Staff alerted live. Dues: $${Number(res.ArBalance || 0).toFixed(2)}`
        )
        appendLog(`VIP ARRIVAL fired at ${res.ZoneName} (${res.DistanceMeters}m).`, 'success')
      } else {
        appendLog(`Server ping: ${res?.Reason || 'Ignored'} (${res?.DistanceMeters ?? 0}m).`)
      }
    } catch (err) {
      appendLog(`Ping failed: ${err.message}`, 'error')
    } finally {
      pingBusyRef.current = false
    }
  }

  async function startTracking() {
    if (!navigator.geolocation) {
      appendLog('Geolocation is not supported on this device.', 'error')
      return
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await requestNotifications()
    }
    wasInsideRef.current = null
    setTracking(true)
    await acquireWakeLock()
    appendLog(`Started live GPS watch for ${activeZone?.ZoneName || 'selected zone'}.`, 'success')

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        evaluateBoundary(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy)
      },
      (err) => {
        appendLog(`GPS error: ${err.message}`, 'error')
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    )
  }

  async function stopTracking() {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
    setTracking(false)
    wasInsideRef.current = null
    await releaseWakeLock()
    appendLog('Stopped live GPS watch.')
  }

  function calibrateHere() {
    if (!activeZone || !navigator.geolocation) return
    setCalibrating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await sapotaApi.calibrateGeoZone(activeZone.ZoneId, {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            radiusMeters: 25
          })
          await sapotaApi.resetGeoCooldown({
            memberId: memberIdRef.current,
            zoneId: activeZone.ZoneId
          })
          await onZonesUpdated?.()
          wasInsideRef.current = true
          setCoords({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy
          })
          setDistanceMeters(0)
          setInsideZone(true)
          appendLog(
            `Calibrated ${activeZone.ZoneName} to current GPS (25m radius) & cleared cooldown.`,
            'success'
          )
        } catch (err) {
          appendLog(`Calibration failed: ${err.message}`, 'error')
        } finally {
          setCalibrating(false)
        }
      },
      (err) => {
        appendLog(`GPS calibration error: ${err.message}`, 'error')
        setCalibrating(false)
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    )
  }

  async function manualResetCooldown() {
    try {
      const res = await sapotaApi.resetGeoCooldown({
        memberId: memberIdRef.current,
        zoneId: activeZone?.ZoneId || null
      })
      appendLog(`Cooldown manually cleared (${res?.ClearedRows ?? 0} rows).`)
    } catch (err) {
      appendLog(err.message, 'error')
    }
  }

  return (
    <div className="min-h-screen bg-[#060908] px-4 py-6 text-stone-100">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#f5e3a3]">
                Live GPS Field Mode
              </h1>
              <p className="text-[11px] text-stone-400">
                25m Exit / Re-Entry · Wake Lock · Phone Alerts
              </p>
            </div>
          </div>
          <button
            onClick={onExitMobileMode}
            className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-stone-300 hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            App
          </button>
        </div>

        <div className="gold-card rounded-3xl p-6 text-center">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold ${
              insideZone
                ? 'bg-emerald-500/25 text-emerald-300'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {distanceMeters === null
              ? 'WAITING FOR GPS'
              : insideZone
              ? 'INSIDE ZONE'
              : 'OUTSIDE ZONE'}
          </span>

          <p className="mt-4 font-display text-6xl font-bold text-[#f5e3a3]">
            {distanceMeters === null ? '--' : `${distanceMeters.toFixed(1)}m`}
          </p>
          <p className="mt-1 text-xs text-stone-300">
            Target: {activeZone?.ZoneName || 'Loading...'} (Radius {activeZone?.RadiusMeters ?? 25}m)
          </p>

          <div className="mt-4 flex justify-center gap-3 text-[11px] text-stone-400">
            <span>Accuracy: {coords ? `±${Math.round(coords.accuracy)}m` : '--'}</span>
            <span>·</span>
            <span className={wakeLockActive ? 'text-emerald-300' : 'text-stone-500'}>
              Wake Lock: {wakeLockActive ? 'ON' : 'OFF'}
            </span>
          </div>
        </div>

        <div className="glass-panel space-y-3 rounded-3xl p-5 text-xs">
          <div>
            <label className="text-stone-400">Active Member</label>
            <select
              value={selectedMemberId}
              onChange={(e) => onSelectMember(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2.5 text-white"
            >
              {members.map((m) => (
                <option key={m.MemberId} value={m.MemberId} className="bg-[#0b120f]">
                  {m.MemberNo} · {m.FullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-stone-400">Test Geozone</label>
            <select
              value={selectedZoneId}
              onChange={(e) => setSelectedZoneId(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-white/10 bg-black/50 px-3 py-2.5 text-white"
            >
              {zones.map((z) => (
                <option key={z.ZoneId} value={z.ZoneId} className="bg-[#0b120f]">
                  {z.ZoneName} ({z.RadiusMeters}m)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={calibrateHere}
              disabled={calibrating}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/15 py-2.5 font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              <Crosshair className="h-4 w-4" />
              {calibrating ? 'Locking...' : 'Calibrate 25m'}
            </button>

            <button
              onClick={requestNotifications}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[#d4af37]/35 bg-[#d4af37]/15 py-2.5 font-semibold text-[#f5e3a3] hover:bg-[#d4af37]/25"
            >
              <Bell className="h-4 w-4" />
              {notifPermission === 'granted' ? 'Alerts Ready' : 'Enable Alerts'}
            </button>
          </div>

          <div className="flex gap-2">
            {!tracking ? (
              <button
                onClick={startTracking}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-bold uppercase tracking-wider text-black hover:bg-emerald-400"
              >
                <Navigation className="h-4 w-4" />
                Start Live GPS Watch
              </button>
            ) : (
              <button
                onClick={stopTracking}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-rose-400"
              >
                Stop GPS Watch
              </button>
            )}

            <button
              onClick={manualResetCooldown}
              className="flex items-center justify-center rounded-xl border border-white/10 bg-white/5 px-3.5 text-stone-300 hover:bg-white/10"
              title="Reset Cooldown"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          {activeMember && (
            <p className="flex items-center gap-1.5 pt-1 text-[11px] text-stone-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Walking beyond {activeZone?.RadiusMeters ?? 25}m auto-resets cooldown for instant re-entry testing.
            </p>
          )}
        </div>

        <div className="glass-panel rounded-3xl p-5">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-stone-400">
            Live Field Log
          </h3>
          <div className="mt-3 max-h-56 space-y-2 overflow-y-auto font-mono text-[11px]">
            {logs.map((l, i) => (
              <div
                key={i}
                className={`rounded-xl border px-3 py-2 ${
                  l.tone === 'success'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : l.tone === 'warn'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                    : l.tone === 'error'
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                    : 'border-white/10 bg-black/40 text-stone-300'
                }`}
              >
                <span className="mr-2 text-stone-500">{l.time}</span>
                {l.text}
              </div>
            ))}
            {!logs.length && (
              <p className="text-stone-500">Tap Calibrate 25m, then Start Live GPS Watch.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}