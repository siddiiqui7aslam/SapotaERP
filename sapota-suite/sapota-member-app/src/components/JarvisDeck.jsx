import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import { sapotaApi } from '../api/sapotaApi'

const QUICK_PROMPTS = [
  'Check my dues and upcoming bookings',
  'Book a 08:00 tee time tomorrow for 2 players with cart',
  'Order a Wagyu Burger and Transfusion Cocktail with $8 tip',
  'Quote Grand Sunset Ballroom for 40 guests, 4 hours with buffet'
]

export default function JarvisDeck({ activeMember, activeScreen, onDataMutated }) {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [recording, setRecording] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [pendingAction, setPendingAction] = useState(null)
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: 'Good evening. I am JARVIS, your private Apogee Club concierge. Ask me to reserve tee times, order dining, book villas or events, or submit a payment request.'
    }
  ])

  const recorderRef = useRef(null)
  const chunksRef = useRef([])
  const scrollRef = useRef(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, pendingAction, open])

  function speakBritish(text) {
    if (!voiceEnabled || !window.speechSynthesis || !text) return
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    const voices = window.speechSynthesis.getVoices()
    const ukVoice =
      voices.find((v) => v.lang === 'en-GB' && /male|daniel|george|arthur/i.test(v.name)) ||
      voices.find((v) => v.lang === 'en-GB')
    if (ukVoice) utter.voice = ukVoice
    utter.rate = 1.02
    window.speechSynthesis.speak(utter)
  }

  async function sendMessage(textToSend) {
    const trimmed = (textToSend ?? input).trim()
    if (!trimmed || !activeMember || loading) return

    const nextMessages = [...messages, { role: 'user', content: trimmed }]
    setMessages(nextMessages)
    setInput('')
    setLoading(true)

    try {
      const res = await sapotaApi.jarvisChat({
        message: trimmed,
        appMode: 'member',
        role: 'Member',
        memberId: activeMember.MemberId,
        activeScreen,
        history: nextMessages.slice(-8)
      })

      const replyText = res?.reply || 'Done.'
      setMessages((prev) => [...prev, { role: 'assistant', content: replyText }])
      setPendingAction(res?.pendingConfirmation || null)
      speakBritish(replyText)
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Unable to reach JARVIS right now: ${err.message}` }
      ])
    } finally {
      setLoading(false)
    }
  }

  async function handleConfirm(approved) {
    if (!pendingAction || loading) return
    setLoading(true)
    try {
      const res = await sapotaApi.jarvisConfirm({
        confirmationId: pendingAction.confirmationId,
        approved
      })
      const replyText = res?.reply || (approved ? 'Confirmed.' : 'Cancelled.')
      setMessages((prev) => [...prev, { role: 'assistant', content: replyText }])
      setPendingAction(null)
      speakBritish(replyText)
      if (approved) {
        onDataMutated?.()
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Confirmation failed: ${err.message}` }
      ])
      setPendingAction(null)
    } finally {
      setLoading(false)
    }
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop()
      setRecording(false)
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      chunksRef.current = []

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        setLoading(true)
        try {
          const { text } = await sapotaApi.jarvisTranscribe(blob)
          setLoading(false)
          if (text?.trim()) {
            sendMessage(text.trim())
          }
        } catch (err) {
          setLoading(false)
          setMessages((prev) => [
            ...prev,
            { role: 'assistant', content: `Voice transcription error: ${err.message}` }
          ])
        }
      }

      recorderRef.current = recorder
      recorder.start()
      setRecording(true)
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Microphone access denied: ${err.message}` }
      ])
    }
  }

  return (
    <div className="fixed bottom-6 right-6 z-40">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="group relative flex items-center gap-3 rounded-full border border-[#d4af37]/50 bg-[#0b1511]/95 px-5 py-3.5 shadow-[0_12px_45px_rgba(212,175,55,0.28)] backdrop-blur-xl transition hover:scale-105 hover:border-[#f5e3a3]"
        >
          <span className="relative flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-[#d4af37]" />
          </span>
          <Sparkles className="h-4 w-4 text-[#f5e3a3]" />
          <span className="text-sm font-semibold tracking-wide text-[#f5e3a3]">
            Ask JARVIS
          </span>
        </button>
      ) : (
        <div className="glass-panel flex h-[580px] w-[400px] max-w-[92vw] flex-col overflow-hidden rounded-3xl border border-[#d4af37]/35 shadow-[0_30px_90px_rgba(0,0,0,0.85)]">
          <div className="flex items-center justify-between border-b border-white/10 bg-gradient-to-r from-emerald-950/80 via-[#0e1914] to-[#231d0e]/80 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#d4af37]/15 text-[#f5e3a3] ring-1 ring-[#d4af37]/40">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-display text-xl font-semibold text-[#f5e3a3]">
                    JARVIS Concierge
                  </h4>
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    Member Mode
                  </span>
                </div>
                <p className="text-[11px] text-stone-400">
                  {activeMember?.FullName} · {activeScreen}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  if (voiceEnabled) window.speechSynthesis?.cancel()
                  setVoiceEnabled((v) => !v)
                }}
                className="rounded-lg p-2 text-stone-400 transition hover:bg-white/10 hover:text-white"
              >
                {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-stone-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#d4af37] font-medium text-black'
                      : 'border border-white/10 bg-white/[0.04] text-stone-200'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}

            {pendingAction && (
              <div className="rounded-2xl border border-[#d4af37]/45 bg-[#d4af37]/10 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#f5e3a3]">
                  <ShieldCheck className="h-4 w-4" />
                  Two-Phase Confirmation Required
                </div>
                <p className="mt-2 text-xs leading-relaxed text-stone-200">
                  {pendingAction.summary}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => handleConfirm(true)}
                    disabled={loading}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-black transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Confirm
                  </button>
                  <button
                    onClick={() => handleConfirm(false)}
                    disabled={loading}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-stone-200 transition hover:bg-white/20 disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {loading && (
              <div className="flex items-center gap-2 px-2 text-xs text-stone-400">
                <span className="h-2 w-2 animate-bounce rounded-full bg-[#d4af37]" />
                JARVIS is working...
              </div>
            )}
          </div>

          <div className="border-t border-white/10 bg-black/30 px-4 py-2.5">
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="shrink-0 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] text-stone-300 transition hover:border-[#d4af37]/40 hover:text-[#f5e3a3]"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                sendMessage()
              }}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={toggleRecording}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
                  recording
                    ? 'animate-pulse bg-rose-500 text-white'
                    : 'bg-white/10 text-stone-200 hover:bg-white/20'
                }`}
              >
                {recording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={recording ? 'Listening... tap mic to send' : 'Ask JARVIS anything...'}
                className="h-10 flex-1 rounded-xl border border-white/10 bg-white/5 px-3.5 text-xs text-white placeholder-stone-500 outline-none focus:border-[#d4af37]/50"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d4af37] text-black transition hover:bg-[#e7c65a] disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}