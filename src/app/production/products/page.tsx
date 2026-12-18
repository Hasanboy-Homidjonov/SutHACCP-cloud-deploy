'use client';

import React, { useEffect, useState } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { Plus, ArrowRight } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  shelf_life_days: number;
  storage_temp_min: number;
  storage_temp_max: number;
  intended_use: string;
  approved_plan_version: number | null;
}

interface RawBatch {
  id: string;
  batch_code: string;
  supplier_name: string;
  received_at: string;
  quantity_liters: number;
  temp_c: number;
  antibiotic_test_ok: boolean;
  status: string;
}

interface ProdBatch {
  id: string;
  batch_code: string;
  product_name: string;
  raw_batch_code: string | null;
  supplier_name: string | null;
  planned_qty: number;
  unit: string;
  started_at: string;
  status: string;
}

interface ShipBatch {
  id: string;
  shipment_code: string;
  customer_name: string;
  vehicle_no: string;
  dispatch_temp_c: number;
  quantity: number;
  unit: string;
  dispatched_at: string;
  production_batch_code: string;
  product_name: string;
  raw_batch_code: string | null;
}

function ProductsAndBatchesContent({ user }: { user: ClientUser }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [rawBatches, setRawBatches] = useState<RawBatch[]>([]);
  const [prodBatches, setProdBatches] = useState<ProdBatch[]>([]);
  const [shipBatches, setShipBatches] = useState<ShipBatch[]>([]);
  const [tab, setTab] = useState<'PRODUCTS' | 'BATCHES'>('PRODUCTS');
  const [msg, setMsg] = useState('');

  // Product form
  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pCat, setPCat] = useState('MILK');
  const [pShelf, setPShelf] = useState(7);
  const [pUse, setPUse] = useState('');

  // Batch form
  const [bKind, setBKind] = useState<'RAW_MILK' | 'PRODUCTION' | 'SHIPMENT'>('RAW_MILK');
  const [bCode, setBCode] = useState('');
  const [supplier, setSupplier] = useState('');
  const [qty, setQty] = useState(1000);
  const [tempC, setTempC] = useState(4.0);
  const [antibioticOk, setAntibioticOk] = useState(true);
  const [selectedProdId, setSelectedProdId] = useState('');
  const [selectedRawId, setSelectedRawId] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [customerName, setCustomerName] = useState('');

  const canWriteProd = hasPermission(user.role, 'production.manage');
  const canWriteBatch = hasPermission(user.role, 'production.manage');

  async function loadAll(signal?: AbortSignal) {
    const [pRes, bRes] = await Promise.all([
      fetch('/api/production/products', { signal }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/production/batches', { signal }).then((r) => (r.ok ? r.json() : null)),
    ]);
    if (pRes?.products) {
      setProducts(pRes.products);
      if (pRes.products.length > 0 && !selectedProdId) setSelectedProdId(pRes.products[0].id);
    }
    if (bRes) {
      setRawBatches(bRes.rawMilkBatches || []);
      setProdBatches(bRes.productionBatches || []);
      setShipBatches(bRes.shipmentBatches || []);
      if (bRes.rawMilkBatches?.length && !selectedRawId) setSelectedRawId(bRes.rawMilkBatches[0].id);
      if (bRes.productionBatches?.length && !selectedBatchId) setSelectedBatchId(bRes.productionBatches[0].id);
    }
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function addProduct(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/production/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: pCode,
        name: pName,
        category: pCat,
        shelfLifeDays: pShelf,
        intendedUse: pUse,
      }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMsg(j.error || 'Xato');
      return;
    }
    setPCode('');
    setPName('');
    setPUse('');
    setMsg('Mahsulot muvaffaqiyatli qo‘shildi.');
    await loadAll();
  }

  async function addBatch(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const res = await fetch('/api/production/batches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: bKind,
        batchCode: bCode,
        supplierName: supplier,
        quantityLiters: qty,
        tempC,
        antibioticTestOk: antibioticOk,
        productId: selectedProdId,
        rawMilkBatchId: selectedRawId || null,
        plannedQty: qty,
        productionBatchId: selectedBatchId,
        customerName,
        dispatchTempC: tempC,
      }),
    });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMsg(j.error || 'Partiya saqlashda xato');
      return;
    }
    setBCode('');
    setMsg('Partiya yozuvi saqlandi.');
    await loadAll();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('PRODUCTS')}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${
            tab === 'PRODUCTS' ? 'bg-[#0F3D6E] text-white' : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          Mahsulotlar katalogi ({products.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('BATCHES')}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${
            tab === 'BATCHES' ? 'bg-[#0F3D6E] text-white' : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          Partiya kuzatuvchanligi (Xom sut → Ishlab chiqarish → Jo‘natish)
        </button>
      </div>

      {msg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-medium text-[#0F3D6E]">
          {msg}
        </div>
      )}

      {tab === 'PRODUCTS' ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[#0F3D6E]">{p.code}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    {p.category}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-bold text-slate-900">{p.name}</h3>
                <p className="mt-1 text-xs text-slate-600">{p.intended_use || 'Umumiy iste’mol'}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
                  <span>Saqlash: {p.storage_temp_min}..{p.storage_temp_max} °C</span>
                  <span>•</span>
                  <span>Muddat: {p.shelf_life_days} kun</span>
                </div>
                <div className="mt-2 text-xs font-semibold text-emerald-700">
                  {p.approved_plan_version
                    ? `Tasdiqlangan HACCP reja: v${p.approved_plan_version}`
                    : 'HACCP reja hali tasdiqlanmagan'}
                </div>
              </div>
            ))}
          </div>

          {canWriteProd && (
            <form onSubmit={addProduct} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <Plus className="h-4 w-4 text-[#0F3D6E]" />
                Yangi sut mahsuloti qo‘shish
              </div>
              <div className="grid gap-3 sm:grid-cols-5">
                <input
                  required
                  value={pCode}
                  onChange={(e) => setPCode(e.target.value)}
                  placeholder="Kodi (PRD-06)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Mahsulot nomi"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                />
                <select
                  value={pCat}
                  onChange={(e) => setPCat(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="MILK">Ichimlik suti</option>
                  <option value="QATIQ">Qatiq</option>
                  <option value="KEFIR">Kefir</option>
                  <option value="YOGURT">Yogurt</option>
                  <option value="TVOROG">Tvorog</option>
                  <option value="OTHER">Boshqa</option>
                </select>
                <input
                  type="number"
                  value={pShelf}
                  onChange={(e) => setPShelf(Number(e.target.value))}
                  placeholder="Muddat (kun)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="mt-3 flex gap-3">
                <input
                  value={pUse}
                  onChange={(e) => setPUse(e.target.value)}
                  placeholder="Foydalanish maqsadi va qadoq turi"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#0F3D6E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e5b94]"
                >
                  Saqlash
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {canWriteBatch && (
            <form onSubmit={addBatch} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-900">Partiya yozuvi yaratish</span>
                <select
                  value={bKind}
                  onChange={(e) => setBKind(e.target.value as typeof bKind)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                >
                  <option value="RAW_MILK">1. Xom sut qabuli</option>
                  <option value="PRODUCTION">2. Ishlab chiqarish partiyasi</option>
                  <option value="SHIPMENT">3. Tayyor mahsulot jo‘natmasi</option>
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  required
                  value={bCode}
                  onChange={(e) => setBCode(e.target.value)}
                  placeholder="Partiya kodi (masalan: PB-2026-09)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {bKind === 'RAW_MILK' && (
                  <>
                    <input
                      required
                      value={supplier}
                      onChange={(e) => setSupplier(e.target.value)}
                      placeholder="Yetkazib beruvchi ferma"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                      <span>Harorat (°C)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={tempC}
                        onChange={(e) => setTempC(Number(e.target.value))}
                        placeholder="Harorat (°C)"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={antibioticOk}
                        onChange={(e) => setAntibioticOk(e.target.checked)}
                      />
                      Antibiotik testi manfiy (OK)
                    </label>
                  </>
                )}

                {bKind === 'PRODUCTION' && (
                  <>
                    <select
                      value={selectedProdId}
                      onChange={(e) => setSelectedProdId(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={selectedRawId}
                      onChange={(e) => setSelectedRawId(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Xom sut partiyasi (ixtiyoriy)</option>
                      {rawBatches.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.batch_code} ({r.supplier_name})
                        </option>
                      ))}
                    </select>
                    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                      <span>Miqdor</span>
                      <input
                        type="number"
                        value={qty}
                        onChange={(e) => setQty(Number(e.target.value))}
                        placeholder="Miqdor"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                    </label>
                  </>
                )}

                {bKind === 'SHIPMENT' && (
                  <>
                    <select
                      value={selectedBatchId}
                      onChange={(e) => setSelectedBatchId(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {prodBatches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.batch_code} — {b.product_name}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Mijoz / do‘kon"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
                      <span>Jo‘natish harorati (°C)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={tempC}
                        onChange={(e) => setTempC(Number(e.target.value))}
                        placeholder="Jo‘natish harorati °C"
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                    </label>
                  </>
                )}
              </div>
              <button
                type="submit"
                className="mt-3 rounded-lg bg-[#0F3D6E] px-4 py-2 text-sm font-semibold text-white"
              >
                Partiyani saqlash
              </button>
            </form>
          )}

          {/* Traceability Chain Table */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              Ishlab chiqarish partiyalari (Xomashyo → Mahsulot bog‘lanishi)
            </h3>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Partiya kodi</th>
                  <th className="px-3 py-2">Mahsulot</th>
                  <th className="px-3 py-2">Xom sut partiyasi</th>
                  <th className="px-3 py-2">Miqdor</th>
                  <th className="px-3 py-2">Boshlanish</th>
                  <th className="px-3 py-2">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prodBatches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-3 py-2.5 font-mono font-bold text-[#0F3D6E]">{b.batch_code}</td>
                    <td className="px-3 py-2.5 font-medium">{b.product_name}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {b.raw_batch_code ? `${b.raw_batch_code} (${b.supplier_name})` : '—'}
                    </td>
                    <td className="px-3 py-2.5">
                      {b.planned_qty} {b.unit}
                    </td>
                    <td className="px-3 py-2.5">{new Date(b.started_at).toLocaleString('uz-UZ')}</td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={b.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Jo‘natilgan partiyalar</h3>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Jo‘natma</th>
                  <th className="px-3 py-2">Kuzatuv zanjiri</th>
                  <th className="px-3 py-2">Mijoz</th>
                  <th className="px-3 py-2">Harorat</th>
                  <th className="px-3 py-2">Vaqt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shipBatches.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2.5 font-mono font-bold">{s.shipment_code}</td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1 text-slate-700">
                        {s.raw_batch_code || 'Xom sut'} <ArrowRight className="h-3 w-3" />{' '}
                        <strong>{s.production_batch_code}</strong> ({s.product_name})
                      </span>
                    </td>
                    <td className="px-3 py-2.5">{s.customer_name}</td>
                    <td className="px-3 py-2.5">{s.dispatch_temp_c ?? '—'} °C</td>
                    <td className="px-3 py-2.5">{new Date(s.dispatched_at).toLocaleString('uz-UZ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProductsPage() {
  return (
    <AppShell
      title="Mahsulotlar va partiya kuzatuvchanligi"
      subtitle="Sut, qatiq, kefir, yogurt, tvorog hamda xomashyodan jo‘natishgacha zanjir"
    >
      {(user) => <ProductsAndBatchesContent user={user} />}
    </AppShell>
  );
}
