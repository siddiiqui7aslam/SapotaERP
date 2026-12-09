import { useEffect, useRef, useState } from 'react'
import {
  Bot,
  Check,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import { backofficeApi } from '../api/backofficeApi'

const ROLE_PROMPTS = [
  "Show today's VIP arrivals and balances",
  'List all pending member payments for verification',
  'Show General Ledger trial balance & revenue by profit center',
  'Onboard new Platinum member Daniel Park (APG-1011)'
]

export default function BackofficeJarvis({
  activeRole,
  activeScreen,
  selectedMemberId,
  voiceEnabled,
  onToggleVoice,
  speakText,
  onDataMutated
}) {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [recording, setRecording] = useState(false)
  const [pendingAction, setPendingAction] = useState(null)
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Sapota Backoffice JARVIS online. I can audit GL balances, verify pending member payments, onboard members, inspect VIP arrivals, and manage bookings across all 10 modules.'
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

  async function sendMessage(textToSend) {
    const trimmed = (textToSend ?? input).trim()
    if (!trimmed || loading) return

    const nextMessages = [...messages, { role: 'user', content: trimmed }]
    setMessages(nextMessages)
    setInput('')
    setLoading(true)

    try {
      const res = await backofficeApi.jarvisChat({
        message: trimmed,
        appMode: 'backoffice',
        role: activeRole,
        memberId: selectedMemberId || null,
        activeScreen,
        history: nextMessages.slice(-8)
      })

      const replyText = res?.reply || 'Done.'
      setMessages((prev) => [...prev, { role: 'assistant', content: replyText }])
      setPendingAction(res?.pendingConfirmation || null)
      speakText?.(replyText)
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `JARVIS error: ${err.message}` }
      ])
    } finally {
      setLoading(false)
    }
  }

  async function handleConfirm(approved) {
    if (!pendingAction || loading) return
    setLoading(true)
    try {
      const res = await backofficeApi.jarvisConfirm({
        confirmationId: pendingAction.confirmationId,
        approved
      })
      const replyText = res?.reply || (approved ? 'Executed.' : 'Cancelled.')
      setMessages((prev) => [...prev, { role: 'assistant', content: replyText }])
      setPendingAction(null)
      speakText?.(replyText)
      if (approved) onDataMutated?.()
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
          const { text } = await backofficeApi.jarvisTranscribe(blob)
          setLoading(false)
          if (text?.trim()) sendMessage(text.trim())
        } catch (err) {
          setLoading(false)
          setMessages((prev) => [
            ...prev,
            { role: 'assistant', content: `Transcription error: ${err.message}` }
          ])
        }
      }

      recorderRef.current = recorder
      recorder.start()
      setRecording(true)
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Microphone denied: ${err.message}` }
      ])
    }
  }

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-3 rounded-full border border-cyan-400/40 bg-slate-900/95 px-5 py-3 text-xs font-semibold text-cyan-200 shadow-[0_12px_40px_rgba(6,182,212,0.25)] backdrop-blur-xl transition hover:scale-105 hover:border-cyan-300"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-cyan-300" />
          </span>
          <Bot className="h-4 w-4 text-cyan-300" />
          JARVIS ERP Copilot · {activeRole}
        </button>
      ) : (
        <div className="erp-card flex h-[580px] w-[410px] max-w-[92vw] flex-col overflow-hidden rounded-2xl border border-cyan-500/35 shadow-[0_25px_80px_rgba(0,0,0,0.85)]">
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/35">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white">JARVIS ERP</span>
                  <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                    {activeRole}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Module: {activeScreen}</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={onToggleVoice}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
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
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-cyan-500 font-medium text-slate-950'
                      : 'border border-slate-800 bg-slate-900/80 text-slate-200'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}

            {pendingAction && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <ShieldCheck className="h-4 w-4" />
                  MCP Gatekeeper Confirmation
                </div>
                <p className="mt-1.5 text-xs text-slate-200">{pendingAction.summary}</p>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => handleConfirm(true)}
                    disabled={loading}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve & Run
                  </button>
                  <button
                    onClick={() => handleConfirm(false)}
                    disabled={loading}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-800 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            )}

            {loading && (
              <p className="px-2 text-xs text-cyan-300">Processing ERP instruction...</p>
            )}
          </div>

          <div className="border-t border-slate-800 bg-slate-950/70 p-3">
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
              {ROLE_PROMPTS.map((q) => (
                <button
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="shrink-0 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-[10px] text-slate-300 hover:border-cyan-500/40 hover:text-cyan-200"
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
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                  recording
                    ? 'animate-pulse bg-rose-500 text-white'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {recording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Command JARVIS across any module..."
                className="h-9 flex-1 rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-500/50"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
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