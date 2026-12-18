'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { evaluateCodexDecisionTree, type HaccpGuideStep } from '@/modules/guide/data';
import { CheckCircle2, Circle, GitFork, AlertTriangle, ArrowRight, Milk, Check } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface StepWithProgress extends HaccpGuideStep {
  completed: boolean;
  notes: string;
}

const DAIRY_PRODUCTS = [
  {
    key: 'MILK',
    name: 'Ichimlik suti',
    badge: 'Codex / O‘z DSt',
    currentNorm: 'Termometr + kunlik qog‘oz jurnal',
    targetReq: 'Pasterizatsiya (≥72 °C / 15 s) CCP + avtomatik IoT yozuv',
  },
  {
    key: 'QATIQ',
    name: 'Qatiq',
    badge: 'Codex / ISO 22000',
    currentNorm: 'Organoleptik tekshiruv',
    targetReq: 'Fermentatsiya yakuniy pH (4.1–4.6) OPRP + sovuq zanjir 2–6 °C',
  },
  {
    key: 'KEFIR',
    name: 'Kefir',
    badge: 'Codex / ISO 22000',
    currentNorm: 'Starter miqdorini qo‘lda nazorat qilish',
    targetReq: 'Starter partiya kuzatuvchanligi + pH va sovitish nazorati',
  },
  {
    key: 'YOGURT',
    name: 'Yogurt',
    badge: 'Codex / ISO 22000',
    currentNorm: 'Davriy harorat o‘lchovi',
    targetReq: 'Pasterizatsiya CCP + achitish pH + qadoq yaxlitligi tekshiruvi',
  },
  {
    key: 'TVOROG',
    name: 'Tvorog',
    badge: 'Codex / O‘z DSt',
    currentNorm: 'Qo‘lda presslash va sovitish',
    targetReq: 'Sovitish tezligi CCP/OPRP + namlik va sovutkich IoT nazorati',
  },
];

function GuideContent({ user }: { user: ClientUser }) {
  const [steps, setSteps] = useState<StepWithProgress[]>([]);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [selectedProduct, setSelectedProduct] = useState<string>('MILK');

  // Interactive Codex Decision Tree state
  const [q1, setQ1] = useState(true);
  const [q2, setQ2] = useState(true);
  const [q3, setQ3] = useState(true);
  const [q4, setQ4] = useState(false);

  const canWrite = hasPermission(user.role, 'haccp.create');

  useEffect(() => {
    const ac = new AbortController();
    fetch('/api/guide/progress', { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { steps?: StepWithProgress[] } | null) => {
        if (d?.steps) setSteps(d.steps);
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, []);

  async function toggleStep(step: StepWithProgress) {
    if (!canWrite) return;
    setSavingKey(step.stepKey);
    try {
      const next = !step.completed;
      const res = await fetch('/api/guide/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepKey: step.stepKey, completed: next, notes: step.notes }),
      });
      if (res.ok) {
        setSteps((prev) =>
          prev.map((s) => (s.stepKey === step.stepKey ? { ...s, completed: next } : s))
        );
      }
    } finally {
      setSavingKey(null);
    }
  }

  const completedCount = steps.filter((s) => s.completed).length;
  const pct = steps.length ? Math.round((completedCount / steps.length) * 100) : 0;
  const treeResult = evaluateCodexDecisionTree({
    q1PreventiveControlExists: q1,
    q2StepEliminatesOrReduces: q2,
    q3ContaminationCanExceed: q3,
    q4SubsequentStepEliminates: q4,
  });
  const activeDairy = DAIRY_PRODUCTS.find((d) => d.key === selectedProduct) || DAIRY_PRODUCTS[0];

  return (
    <div className="space-y-6">
      {/* Horizontal 3-Step Wizard Stepper (StandardBridge /analysis/new/ style) */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-6">
            {[
              { num: 1 as const, label: '1. Sut mahsuloti' },
              { num: 2 as const, label: '2. Talablar tahlili' },
              { num: 3 as const, label: '3. HACCP qadamlari' },
            ].map((s) => {
              const done = wizardStep > s.num;
              const active = wizardStep === s.num;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => {
                    setWizardStep(s.num);
                    document.getElementById(`guide-step-${s.num}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="flex items-center gap-2 text-left"
                >
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                      done
                        ? 'bg-emerald-500 text-white'
                        : active
                          ? 'gradient-bg text-white'
                          : 'bg-gray-200 text-gray-600'
                    }`}
                  >
                    {done ? <Check className="h-4 w-4" /> : s.num}
                  </span>
                  <span
                    className={`text-xs font-semibold sm:text-sm ${
                      active ? 'text-[#185FA5]' : 'text-gray-600'
                    }`}
                  >
                    {s.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="text-right">
            <span className="text-lg font-bold text-[#185FA5]">{pct}%</span>
            <span className="ml-2 text-xs text-gray-500">
              ({completedCount}/{steps.length} bajarildi)
            </span>
          </div>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-gray-100">
          <div className="gradient-bg h-full transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Step 1: Dairy Product Selector Cards (StandardBridge sector grid style) */}
      <div id="guide-step-1" className="scroll-mt-20 rounded-2xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-gray-900">
              Qaysi sut mahsuloti bo‘yicha HACCP tahlilini ko‘rmoqchisiz?
            </h2>
            <p className="text-xs text-gray-500">
              Mahsulotni tanlang va joriy nazorat hamda Codex/ISO 22000 maqsadli talabini solishtiring
            </p>
          </div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            {activeDairy.name}
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {DAIRY_PRODUCTS.map((p) => {
            const active = selectedProduct === p.key;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  setSelectedProduct(p.key);
                  setWizardStep(2);
                }}
                className={`card-hover flex flex-col items-center rounded-xl border p-4 text-center ${
                  active ? 'border-blue-500 bg-blue-50/50 ring-1 ring-blue-500' : 'border-gray-200 bg-white'
                }`}
              >
                <div className="gradient-bg flex h-10 w-10 items-center justify-center rounded-xl text-white">
                  <Milk className="h-5 w-5" />
                </div>
                <div className="mt-2.5 text-sm font-bold text-gray-900">{p.name}</div>
                <span className="mt-1 rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700">
                  {p.badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Side-by-Side Comparison Cards (StandardBridge Step 2 style) */}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-orange-200 bg-orange-50/40 p-4">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-800">
                Hozirgi amaliyot
              </span>
              <span className="text-xs font-semibold text-gray-600">{activeDairy.name}</span>
            </div>
            <p className="mt-2 text-sm font-semibold text-gray-900">{activeDairy.currentNorm}</p>
            <p className="mt-1 text-xs text-gray-600">
              Qo‘lda yuritilgan yozuvlarda kechikish, dublikat yoki og‘ishlarni o‘z vaqtida aniqlash xavfi bo‘ladi.
            </p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-blue-100 px-2 py-0.5 text-xs font-bold text-blue-800">
                Maqsadli standart (Codex / ISO 22000)
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold text-gray-900">{activeDairy.targetReq}</p>
            <div className="mt-2 flex gap-2">
              <Link
                href="/haccp/hazards"
                className="text-xs font-bold text-[#185FA5] hover:underline"
              >
                Xavf tahlilini ochish →
              </Link>
              <Link href="/haccp/ccp" className="text-xs font-bold text-[#185FA5] hover:underline">
                CCP limitini sozlash →
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Warning Note per TZ 8.4 & 8.5 */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div>
          <strong>Metodologik eslatma (TZ §8.4–8.5):</strong> CCP nuqtasi hech qachon faqat risk balli
          bilan avtomatik tanlanmaydi, kritik limitlar esa universal shablon sifatida majburlanmaydi.
          Quyidagi qaror daraxti yordamchi vosita bo‘lib, yakuniy asoslash korxona HACCP jamoasi
          tomonidan tasdiqlanadi.
        </div>
      </div>

      {/* Interactive Codex CCP Decision Tree */}
      <div id="guide-step-2" className="scroll-mt-20 rounded-2xl border border-blue-200 bg-white p-5">
        <div className="flex items-center gap-2 text-base font-bold text-[#042C53]">
          <GitFork className="h-5 w-5 text-[#185FA5]" />
          Interaktiv CCP qaror daraxti (Q1–Q4 yordamchisi)
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3.5 text-sm">
            <span>Q1: Ushbu bosqichda xavf uchun oldini oluvchi nazorat chorasi mavjudmi?</span>
            <input
              type="checkbox"
              checked={q1}
              onChange={(e) => setQ1(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#185FA5]"
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3.5 text-sm">
            <span>Q2: Bosqich xavfni maqbul darajagacha yo‘q qilish uchun maxsus mo‘ljallanganmi?</span>
            <input
              type="checkbox"
              checked={q2}
              onChange={(e) => setQ2(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#185FA5]"
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3.5 text-sm">
            <span>Q3: Ifloslanish maqbul darajadan oshib ketishi mumkinmi?</span>
            <input
              type="checkbox"
              checked={q3}
              onChange={(e) => setQ3(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#185FA5]"
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3.5 text-sm">
            <span>Q4: Keyingi texnologik bosqich xavfni bartaraf etadimi?</span>
            <input
              type="checkbox"
              checked={q4}
              onChange={(e) => setQ4(e.target.checked)}
              className="h-4 w-4 shrink-0 accent-[#185FA5]"
            />
          </label>
        </div>
        <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm">
          <span className="font-bold text-[#042C53]">Tavsiya etilgan tasnif: {treeResult.result}</span>
          <p className="mt-1 text-sm text-gray-700">{treeResult.explanation}</p>
        </div>
      </div>

      {/* 12 Steps Checklist */}
      <div id="guide-step-3" className="scroll-mt-20 space-y-3">
        {steps.map((step) => (
          <div
            key={step.stepKey}
            className={`card-hover rounded-2xl border bg-white p-4 ${
              step.completed ? 'border-emerald-200 bg-emerald-50/20' : 'border-gray-200'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  disabled={!canWrite || savingKey === step.stepKey}
                  onClick={() => toggleStep(step)}
                  className="mt-0.5 text-[#185FA5] disabled:opacity-50"
                  title={canWrite ? 'Bajarilgan deb belgilash' : 'Faqat o‘qish'}
                >
                  {step.completed ? (
                    <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                  ) : (
                    <Circle className="h-6 w-6 text-gray-400" />
                  )}
                </button>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold text-purple-800">
                      {step.standardRef}
                    </span>
                    <span className="text-xs text-gray-500">{step.subtitle}</span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-gray-900">{step.title}</h3>
                  <p className="mt-1 text-sm text-gray-700">{step.explanation}</p>
                  <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-gray-600">
                    {step.dairyExamples.map((ex, i) => (
                      <li key={i}>{ex}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <Link
                href={step.actionHref}
                className="gradient-bg inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
              >
                {step.actionLabel}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function GuidePage() {
  return (
    <AppShell
      title="Interaktiv HACCP qo‘llanmasi"
      subtitle="Sut mahsulotlari bo‘yicha Codex Alimentarius 5 dastlabki bosqich va 7 tamoyil"
    >
      {(user) => <GuideContent user={user} />}
    </AppShell>
  );
}
