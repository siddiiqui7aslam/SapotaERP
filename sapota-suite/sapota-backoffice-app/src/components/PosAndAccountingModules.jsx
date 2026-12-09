import { useState } from 'react'
import {
  AlertTriangle,
  Check,
  DollarSign,
  FileSpreadsheet,
  Flame,
  Landmark,
  Receipt,
  ShoppingBag,
  Store,
  UtensilsCrossed,
  X
} from 'lucide-react'
import { backofficeApi } from '../api/backofficeApi'

const money = (v) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(v || 0))

export function FnbPosServerModule({
  tables,
  fnbItems,
  orders,
  members,
  activeRole,
  onRefresh,
  notify
}) {
  const [selectedTableId, setSelectedTableId] = useState(tables[0]?.TableId || 1)
  const [memberId, setMemberId] = useState(1)
  const [cart, setCart] = useState({})
  const [modifiers, setModifiers] = useState('')
  const [gratuity, setGratuity] = useState(12)
  const [closeGratuityMap, setCloseGratuityMap] = useState({})

  const activeMember = members.find((m) => m.MemberId === Number(memberId))
  const subtotal = Object.entries(cart).reduce((sum, [id, qty]) => {
    const it = fnbItems.find((x) => x.ItemId === Number(id))
    return sum + (it ? Number(it.UnitPrice) * qty : 0)
  }, 0)

  async function submitServerOrder(closeToFolio) {
    const items = Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([id, quantity]) => ({ itemId: Number(id), quantity, modifiers: modifiers || null }))
    if (!items.length) return

    try {
      await backofficeApi.placeOrder({
        memberId: Number(memberId),
        profitCenterCode: 'FNB',
        tableId: Number(selectedTableId),
        orderChannel: 'ServerPOS',
        servedBy: activeRole,
        gratuity: closeToFolio ? Number(gratuity || 0) : 0,
        notes: modifiers || null,
        items,
        closeToFolio
      })
      setCart({})
      setModifiers('')
      notify(
        closeToFolio
          ? 'Check closed & posted to Member Folio + General Ledger.'
          : 'Order fired to Kitchen & Table marked Seated.'
      )
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  async function handleCloseOpenCheck(orderId) {
    const tip = Number(closeGratuityMap[orderId] ?? 10)
    try {
      await backofficeApi.closeOrder(orderId, {
        gratuity: tip,
        closedBy: activeRole
      })
      notify(`Check #${orderId} closed with $${tip.toFixed(2)} tip and posted to Member AR.`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  const openChecks = orders.filter((o) => o.OrderStatus !== 'Closed')

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="erp-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="h-5 w-5 text-cyan-400" />
                <h2 className="text-base font-semibold text-white">Dining Floor Plan</h2>
              </div>
              <span className="text-xs text-slate-400">Tap table to assign check</span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {tables.map((t) => {
                const selected = Number(selectedTableId) === t.TableId
                return (
                  <button
                    key={t.TableId}
                    onClick={() => setSelectedTableId(t.TableId)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? 'border-cyan-400 bg-cyan-500/15'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-code text-sm font-bold text-white">
                        {t.TableCode}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          t.Status === 'Seated'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {t.Status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {t.AreaName} · {t.Capacity} seats
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="erp-card rounded-2xl p-5">
            <h3 className="text-base font-semibold text-white">19th Hole Grill Menu</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              {fnbItems.map((item) => (
                <button
                  key={item.ItemId}
                  disabled={!item.IsAvailable}
                  onClick={() =>
                    setCart((c) => ({ ...c, [item.ItemId]: (c[item.ItemId] || 0) + 1 }))
                  }
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-left transition hover:border-cyan-500/45 disabled:opacity-35"
                >
                  <div className="flex justify-between text-[10px]">
                    <span className="text-slate-400">{item.Category}</span>
                    <span className="font-semibold text-cyan-300">{money(item.UnitPrice)}</span>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-white">{item.Name}</p>
                  {!item.IsAvailable && (
                    <span className="mt-1 inline-block rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                      86&apos;d
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="erp-card h-fit rounded-2xl p-5 lg:col-span-4">
          <h3 className="text-base font-semibold text-white">Server Check Terminal</h3>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <label className="text-slate-400">Attach Member Account</label>
              <select
                value={memberId}
                onChange={(e) => setMemberId(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              >
                {members.map((m) => (
                  <option key={m.MemberId} value={m.MemberId}>
                    {m.MemberNo} · {m.FullName} ({m.MembershipStatus})
                  </option>
                ))}
              </select>
            </div>

            {activeMember?.DietaryNotes && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                Dietary Alert: {activeMember.DietaryNotes}
              </div>
            )}

            <div className="space-y-1.5 border-y border-slate-800 py-3">
              {Object.entries(cart)
                .filter(([, q]) => q > 0)
                .map(([id, qty]) => {
                  const it = fnbItems.find((x) => x.ItemId === Number(id))
                  return (
                    <div key={id} className="flex items-center justify-between">
                      <span className="text-slate-200">
                        {qty}× {it?.Name}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-cyan-300">{money((it?.UnitPrice || 0) * qty)}</span>
                        <button
                          onClick={() =>
                            setCart((c) => ({ ...c, [id]: Math.max(0, qty - 1) }))
                          }
                          className="rounded bg-slate-800 px-1.5 text-slate-300"
                        >
                          -
                        </button>
                      </div>
                    </div>
                  )
                })}
              {subtotal === 0 && <p className="text-slate-500">Tap menu items to build check.</p>}
            </div>

            <input
              value={modifiers}
              onChange={(e) => setModifiers(e.target.value)}
              placeholder="Kitchen modifiers (e.g. Medium Rare, Sauce on side)"
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            />

            <div className="flex items-center justify-between">
              <span className="text-slate-400">Gratuity if Closing Now ($)</span>
              <input
                type="number"
                value={gratuity}
                onChange={(e) => setGratuity(Number(e.target.value))}
                className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-right text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => submitServerOrder(false)}
                disabled={subtotal === 0}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-40"
              >
                <Flame className="h-4 w-4" />
                Fire Kitchen
              </button>
              <button
                onClick={() => submitServerOrder(true)}
                disabled={subtotal === 0}
                className="rounded-xl bg-emerald-500 py-2.5 font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                Close to Folio
              </button>
            </div>
          </div>
        </div>
      </div>

      {openChecks.length > 0 && (
        <div className="erp-card rounded-2xl p-5">
          <h3 className="text-base font-semibold text-white">
            Fired / Open Table Checks ({openChecks.length})
          </h3>
          <div className="mt-3 grid gap-4 md:grid-cols-3">
            {openChecks.map((o) => (
              <div
                key={o.OrderId}
                className="rounded-xl border border-amber-500/30 bg-slate-950/75 p-4 text-xs"
              >
                <div className="flex justify-between font-semibold text-white">
                  <span>
                    Check #{o.OrderId} · {o.TableCode || 'Counter'}
                  </span>
                  <span className="text-amber-300">{money(o.Subtotal)}</span>
                </div>
                <p className="mt-1 text-slate-300">{o.FullName}</p>
                {o.Notes && <p className="mt-1 text-slate-400">Note: {o.Notes}</p>}
                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="number"
                    placeholder="Tip $"
                    value={closeGratuityMap[o.OrderId] ?? 10}
                    onChange={(e) =>
                      setCloseGratuityMap((m) => ({ ...m, [o.OrderId]: e.target.value }))
                    }
                    className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-white"
                  />
                  <button
                    onClick={() => handleCloseOpenCheck(o.OrderId)}
                    className="flex-1 rounded-lg bg-emerald-500 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Close & Post AR
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function FnbBackofficeModule({ fnbItems, orders, onRefresh, notify }) {
  async function toggleItem86(item) {
    try {
      await backofficeApi.updateCatalogItem(item.ItemId, {
        unitPrice: null,
        stockQty: null,
        isAvailable: !item.IsAvailable
      })
      notify(`${item.Name} marked ${!item.IsAvailable ? 'Available' : "86'd"}.`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="erp-card rounded-2xl p-6 lg:col-span-6">
        <h2 className="text-lg font-semibold text-white">F&B Menu & 86 Availability Control</h2>
        <div className="mt-4 space-y-2.5 text-xs">
          {fnbItems.map((item) => (
            <div
              key={item.ItemId}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/65 px-4 py-3"
            >
              <div>
                <p className="font-semibold text-white">{item.Name}</p>
                <p className="text-slate-400">
                  {item.Category} · {money(item.UnitPrice)}
                </p>
              </div>
              <button
                onClick={() => toggleItem86(item)}
                className={`rounded-lg px-3 py-1.5 font-semibold ${
                  item.IsAvailable
                    ? 'bg-emerald-500/20 text-emerald-300 hover:bg-rose-500/20 hover:text-rose-300'
                    : 'bg-rose-500/25 text-rose-300 hover:bg-emerald-500/20 hover:text-emerald-300'
                }`}
              >
                {item.IsAvailable ? 'Active (Click to 86)' : "86'd (Restore)"}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="erp-card rounded-2xl p-6 lg:col-span-6">
        <h2 className="text-lg font-semibold text-white">F&B Order Log & Shift Audit</h2>
        <div className="mt-4 space-y-2.5 text-xs">
          {orders.map((o) => (
            <div
              key={o.OrderId}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/65 px-4 py-3"
            >
              <div>
                <p className="font-semibold text-white">
                  Order #{o.OrderId} · {o.FullName}
                </p>
                <p className="text-slate-400">
                  {o.OrderChannel} · Status: {o.OrderStatus} · Tip: {money(o.Gratuity)}
                </p>
              </div>
              <span className="font-semibold text-cyan-300">{money(o.Subtotal)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function UnifiedPosAndRposModule({
  defaultProfitCenter = 'RPOS',
  catalog,
  members,
  activeRole,
  onRefresh,
  notify
}) {
  const [pc, setPc] = useState(defaultProfitCenter)
  const [memberId, setMemberId] = useState(1)
  const [cart, setCart] = useState({})
  const [stockDrafts, setStockDrafts] = useState({})

  const filteredItems = catalog.filter((c) => c.ProfitCenterCode === pc)
  const subtotal = Object.entries(cart).reduce((sum, [id, qty]) => {
    const it = filteredItems.find((x) => x.ItemId === Number(id))
    return sum + (it ? Number(it.UnitPrice) * qty : 0)
  }, 0)

  async function checkoutPos() {
    const items = Object.entries(cart)
      .filter(([, q]) => q > 0)
      .map(([id, quantity]) => ({ itemId: Number(id), quantity, modifiers: null }))
    if (!items.length) return

    try {
      await backofficeApi.placeOrder({
        memberId: Number(memberId),
        profitCenterCode: pc,
        tableId: null,
        orderChannel: `BackofficePOS-${pc}`,
        servedBy: activeRole,
        gratuity: 0,
        notes: `${pc} Counter Sale`,
        items,
        closeToFolio: true
      })
      setCart({})
      notify(`${pc} sale posted directly to Member AR & General Ledger.`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  async function restockItem(item) {
    const qty = Number(stockDrafts[item.ItemId] ?? item.StockQty ?? 10)
    try {
      await backofficeApi.updateCatalogItem(item.ItemId, {
        unitPrice: null,
        stockQty: qty,
        isAvailable: qty > 0
      })
      notify(`Updated ${item.Name} stock to ${qty}.`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="erp-card rounded-2xl p-6 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {pc === 'RPOS' ? (
                <ShoppingBag className="h-5 w-5 text-cyan-400" />
              ) : (
                <Store className="h-5 w-5 text-cyan-400" />
              )}
              <h2 className="text-lg font-semibold text-white">
                {pc === 'RPOS' ? 'Retail POS (Pro Shop & Gear)' : 'Unified Profit Center POS'}
              </h2>
            </div>

            <div className="flex gap-1.5">
              {['RPOS', 'FNB', 'GOLF'].map((code) => (
                <button
                  key={code}
                  onClick={() => {
                    setPc(code)
                    setCart({})
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    pc === code
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {filteredItems.map((item) => (
              <div
                key={item.ItemId}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs"
              >
                <div>
                  <div className="flex justify-between">
                    <span className="font-mono-code text-slate-400">{item.Sku}</span>
                    <span className="font-semibold text-cyan-300">{money(item.UnitPrice)}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold text-white">{item.Name}</p>
                  {item.StockQty !== null && (
                    <p className="mt-1 text-[11px] text-emerald-300">Stock: {item.StockQty}</p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2">
                  <button
                    onClick={() =>
                      setCart((c) => ({ ...c, [item.ItemId]: (c[item.ItemId] || 0) + 1 }))
                    }
                    className="rounded-lg bg-cyan-500/20 px-3 py-1.5 font-semibold text-cyan-300 hover:bg-cyan-500/30"
                  >
                    + Add ({cart[item.ItemId] || 0})
                  </button>

                  {item.StockQty !== null && (
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={stockDrafts[item.ItemId] ?? item.StockQty}
                        onChange={(e) =>
                          setStockDrafts((s) => ({ ...s, [item.ItemId]: e.target.value }))
                        }
                        className="w-14 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-center text-white"
                      />
                      <button
                        onClick={() => restockItem(item)}
                        className="rounded bg-slate-800 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-700"
                      >
                        Set
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="erp-card h-fit rounded-2xl p-6 lg:col-span-4">
          <h3 className="text-base font-semibold text-white">POS Checkout ({pc})</h3>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <label className="text-slate-400">Charge Member Account</label>
              <select
                value={memberId}
                onChange={(e) => setMemberId(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              >
                {members.map((m) => (
                  <option key={m.MemberId} value={m.MemberId}>
                    {m.MemberNo} · {m.FullName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 border-y border-slate-800 py-3">
              {Object.entries(cart)
                .filter(([, q]) => q > 0)
                .map(([id, qty]) => {
                  const it = filteredItems.find((x) => x.ItemId === Number(id))
                  return (
                    <div key={id} className="flex justify-between">
                      <span>
                        {qty}× {it?.Name}
                      </span>
                      <span className="text-cyan-300">{money((it?.UnitPrice || 0) * qty)}</span>
                    </div>
                  )
                })}
              {subtotal === 0 && <p className="text-slate-500">No items selected.</p>}
            </div>

            <div className="flex justify-between text-sm font-bold text-white">
              <span>Base Subtotal</span>
              <span className="text-cyan-300">{money(subtotal)}</span>
            </div>

            <button
              onClick={checkoutPos}
              disabled={subtotal === 0}
              className="w-full rounded-xl bg-cyan-500 py-2.5 font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
            >
              Post Charge to Member Dues
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function AccountingModule({
  payments,
  apInvoices,
  glSummary,
  activeRole,
  onRefresh,
  notify
}) {
  const [rejectReasons, setRejectReasons] = useState({})
  const [apForm, setApForm] = useState({
    vendorName: '',
    invoiceNo: `INV-${Math.floor(1000 + Math.random() * 9000)}`,
    glExpenseCode: '5000',
    amount: '',
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  })

  const canApprovePayments = activeRole === 'Admin' || activeRole === 'Accountant'

  async function handleReviewPayment(paymentId, decision) {
    if (!canApprovePayments) {
      notify('Switch role to Admin or Accountant to approve or reject payments.', 'error')
      return
    }
    try {
      await backofficeApi.reviewPayment(paymentId, {
        decision,
        reviewedBy: activeRole,
        rejectionReason: decision === 'Rejected' ? rejectReasons[paymentId] || 'Reference mismatch' : null
      })
      notify(`Payment #${paymentId} ${decision}. ${decision === 'Approved' ? 'AR & Cash GL updated.' : ''}`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  async function handleCreateAp(e) {
    e.preventDefault()
    try {
      await backofficeApi.createApInvoice({
        ...apForm,
        amount: Number(apForm.amount)
      })
      setApForm((f) => ({
        ...f,
        vendorName: '',
        invoiceNo: `INV-${Math.floor(1000 + Math.random() * 9000)}`,
        amount: ''
      }))
      notify('Vendor AP invoice logged.')
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  async function handleProcessAp(id, action) {
    try {
      await backofficeApi.processApInvoice(id, { action, staffName: activeRole })
      notify(`AP Invoice #${id} ${action === 'Approve' ? 'Approved' : 'Paid'} & GL posted.`)
      onRefresh()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  const pendingPayments = payments.filter((p) => p.Status === 'Pending Verification')

  return (
    <div className="space-y-6">
      <div className="erp-card rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-lg font-semibold text-white">
                AR Payment Verification Queue ({pendingPayments.length} Pending)
              </h2>
              <p className="text-xs text-slate-400">
                Maker-checker control: Member dues remain unchanged until verified & approved here
              </p>
            </div>
          </div>
          {!canApprovePayments && (
            <span className="rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs text-rose-300">
              Current role ({activeRole}) is read-only — switch to Accountant or Admin to approve
            </span>
          )}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="pb-2.5">Member</th>
                <th className="pb-2.5">Current Dues</th>
                <th className="pb-2.5">Payment Amount</th>
                <th className="pb-2.5">Method & Ref</th>
                <th className="pb-2.5">Status</th>
                <th className="pb-2.5 text-right">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {payments.map((p) => (
                <tr key={p.PaymentId}>
                  <td className="py-3">
                    <p className="font-semibold text-white">{p.FullName}</p>
                    <p className="font-mono-code text-[11px] text-slate-400">{p.MemberNo}</p>
                  </td>
                  <td className="py-3 text-slate-300">{money(p.ArBalance)}</td>
                  <td className="py-3 font-bold text-amber-300">{money(p.Amount)}</td>
                  <td className="py-3">
                    <p className="text-white">{p.PaymentMethod}</p>
                    <p className="font-mono-code text-[11px] text-cyan-300">{p.TransactionRef}</p>
                    {p.Notes && <p className="text-[10px] text-slate-400">{p.Notes}</p>}
                  </td>
                  <td className="py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                        p.Status === 'Approved'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : p.Status === 'Rejected'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {p.Status}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    {p.Status === 'Pending Verification' ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <input
                          placeholder="Reject reason..."
                          value={rejectReasons[p.PaymentId] || ''}
                          onChange={(e) =>
                            setRejectReasons((r) => ({ ...r, [p.PaymentId]: e.target.value }))
                          }
                          className="w-28 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                        />
                        <button
                          onClick={() => handleReviewPayment(p.PaymentId, 'Approved')}
                          className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-emerald-400"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          onClick={() => handleReviewPayment(p.PaymentId, 'Rejected')}
                          className="flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-300 hover:bg-rose-500/30"
                        >
                          <X className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        by {p.ReviewedBy || 'System'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="erp-card rounded-2xl p-6 lg:col-span-7">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-semibold text-white">Accounts Payable (Vendor Bills)</h2>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2">Vendor & Invoice</th>
                  <th className="pb-2">Expense GL</th>
                  <th className="pb-2">Amount</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {apInvoices.map((inv) => (
                  <tr key={inv.ApInvoiceId}>
                    <td className="py-2.5">
                      <p className="font-semibold text-white">{inv.VendorName}</p>
                      <p className="font-mono-code text-[11px] text-slate-400">{inv.InvoiceNo}</p>
                    </td>
                    <td className="py-2.5 text-slate-300">
                      {inv.GlExpenseCode} · {inv.AccountName}
                    </td>
                    <td className="py-2.5 font-semibold text-white">{money(inv.Amount)}</td>
                    <td className="py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          inv.Status === 'Paid'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : inv.Status === 'Approved'
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {inv.Status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      {inv.Status === 'Pending' && (
                        <button
                          onClick={() => handleProcessAp(inv.ApInvoiceId, 'Approve')}
                          className="rounded bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/30"
                        >
                          Approve
                        </button>
                      )}
                      {inv.Status === 'Approved' && (
                        <button
                          onClick={() => handleProcessAp(inv.ApInvoiceId, 'Pay')}
                          className="rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                        >
                          Pay Bill
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <form onSubmit={handleCreateAp} className="erp-card h-fit rounded-2xl p-6 lg:col-span-5">
          <div className="flex items-center gap-2">
            <DollarSign className="h-5 w-5 text-emerald-400" />
            <h3 className="text-base font-semibold text-white">Log Vendor AP Invoice</h3>
          </div>
          <div className="mt-4 space-y-3 text-xs">
            <input
              required
              placeholder="Vendor Name (e.g. Callaway Golf)"
              value={apForm.vendorName}
              onChange={(e) => setApForm({ ...apForm, vendorName: e.target.value })}
              className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Invoice #"
                value={apForm.invoiceNo}
                onChange={(e) => setApForm({ ...apForm, invoiceNo: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
              <select
                value={apForm.glExpenseCode}
                onChange={(e) => setApForm({ ...apForm, glExpenseCode: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              >
                <option value="5000">5000 · Club Operating</option>
                <option value="5100">5100 · F&B Supplies</option>
                <option value="5200">5200 · Turf & Maintenance</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="number"
                step="0.01"
                placeholder="Amount ($)"
                value={apForm.amount}
                onChange={(e) => setApForm({ ...apForm, amount: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
              <input
                type="date"
                value={apForm.dueDate}
                onChange={(e) => setApForm({ ...apForm, dueDate: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-500 py-2.5 font-bold text-slate-950 hover:bg-emerald-400"
            >
              Record AP Invoice
            </button>
          </div>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="erp-card rounded-2xl p-6 lg:col-span-6">
          <div className="flex items-center gap-2">
            <Landmark className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-semibold text-white">General Ledger Trial Balance</h2>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2">GL</th>
                  <th className="pb-2">Account</th>
                  <th className="pb-2 text-right">Debit</th>
                  <th className="pb-2 text-right">Credit</th>
                  <th className="pb-2 text-right">Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(glSummary?.trialBalance || []).map((row) => (
                  <tr key={row.GlCode}>
                    <td className="py-2 font-mono-code text-cyan-300">{row.GlCode}</td>
                    <td className="py-2 text-white">{row.AccountName}</td>
                    <td className="py-2 text-right text-slate-300">{money(row.TotalDebit)}</td>
                    <td className="py-2 text-right text-slate-300">{money(row.TotalCredit)}</td>
                    <td className="py-2 text-right font-semibold text-amber-300">
                      {money(row.NetBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="erp-card rounded-2xl p-6 lg:col-span-6">
          <h2 className="text-lg font-semibold text-white">
            Profit Center Revenue, Service Charge & Gratuity
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2">Center</th>
                  <th className="pb-2 text-right">Net Sales</th>
                  <th className="pb-2 text-right">Svc Chg</th>
                  <th className="pb-2 text-right">Gratuity</th>
                  <th className="pb-2 text-right">Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(glSummary?.revenueByProfitCenter || []).map((pc) => (
                  <tr key={pc.Code}>
                    <td className="py-2 font-semibold text-white">{pc.Code}</td>
                    <td className="py-2 text-right text-emerald-300">{money(pc.NetSales)}</td>
                    <td className="py-2 text-right text-slate-300">{money(pc.TotalServiceCharge)}</td>
                    <td className="py-2 text-right text-slate-300">{money(pc.TotalGratuity)}</td>
                    <td className="py-2 text-right text-slate-300">{money(pc.TotalTax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="mt-5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Latest Auto-Posted Journal Lines
          </h3>
          <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto text-[11px]">
            {(glSummary?.recentEntries || []).slice(0, 15).map((e) => (
              <div
                key={e.EntryId}
                className="flex items-center justify-between rounded bg-slate-950/70 px-3 py-1.5"
              >
                <span className="truncate pr-2 text-slate-300">
                  <span className="font-mono-code text-cyan-300">{e.GlCode}</span> · {e.Memo}
                </span>
                <span className="shrink-0 font-mono-code text-slate-200">
                  {Number(e.Debit) > 0 ? `DR ${money(e.Debit)}` : `CR ${money(e.Credit)}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}