'use client';

import React, { useEffect, useState } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { FileText, Download, Upload, FlaskConical } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface DocItem {
  id: string;
  doc_code: string;
  title: string;
  category: string;
  current_version_no: number;
  status: string;
}

interface DocVersion {
  id: string;
  document_id: string;
  version_no: number;
  file_name: string;
  file_size: number;
  change_note: string;
  uploaded_by_name: string | null;
  created_at: string;
}

interface LabTest {
  id: string;
  sample_code: string;
  test_type: string;
  result_value: string;
  unit: string;
  passed: boolean;
  tested_at: string;
  raw_batch_code: string | null;
  prod_batch_code: string | null;
  tested_by_name: string | null;
}

interface JournalRow {
  id: string;
  journal_type: string;
  source_type: string;
  metric: string;
  value: number;
  unit: string;
  result_status: string;
  measured_at: string;
  cp_code: string | null;
  batch_code: string | null;
}

const JOURNALS = [
  'ALL',
  'RECEIVING',
  'PASTEURIZATION',
  'COOLING',
  'FERMENTATION',
  'PACKAGING',
  'STORAGE',
  'SANITATION',
];

function DocumentsContent({ user }: { user: ClientUser }) {
  const [tab, setTab] = useState<'JOURNALS' | 'LIBRARY' | 'LAB'>(() =>
    user.role === 'LAB_STAFF' ? 'LAB' : 'JOURNALS'
  );
  const [journalFilter, setJournalFilter] = useState('ALL');
  const [journalRows, setJournalRows] = useState<JournalRow[]>([]);
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [versions, setVersions] = useState<DocVersion[]>([]);
  const [labTests, setLabTests] = useState<LabTest[]>([]);
  const [msg, setMsg] = useState('');

  // Upload doc form
  const [docCode, setDocCode] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('SOP');
  const [changeNote, setChangeNote] = useState('');
  const [file, setFile] = useState<File | null>(null);

  // Lab test form
  const [sampleCode, setSampleCode] = useState('');
  const [testType, setTestType] = useState('');
  const [resultValue, setResultValue] = useState('');
  const [passed, setPassed] = useState(true);

  const canViewMonitoring = hasPermission(user.role, 'monitoring.view');
  const canViewDocs = hasPermission(user.role, 'documents.view');
  const canWriteDocs = hasPermission(user.role, 'documents.create');
  const canWriteLab = hasPermission(user.role, 'laboratory.create');
  const canDownload = user.role !== 'AUDITOR';

  async function loadAll(signal?: AbortSignal) {
    const jUrl =
      journalFilter === 'ALL' ? '/api/monitoring?limit=35' : `/api/monitoring?limit=35&journalType=${journalFilter}`;
    const [jRes, dRes, lRes] = await Promise.all([
      canViewMonitoring
        ? fetch(jUrl, { signal }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      canViewDocs
        ? fetch('/api/documents', { signal }).then((r) => (r.ok ? r.json() : null))
        : Promise.resolve(null),
      fetch('/api/lab-tests', { signal }).then((r) => (r.ok ? r.json() : null)),
    ]);
    if (jRes?.items) setJournalRows(jRes.items);
    if (dRes) {
      setDocs(dRes.documents || []);
      setVersions(dRes.versions || []);
    }
    if (lRes?.labTests) setLabTests(lRes.labTests);
  }

  useEffect(() => {
    const ac = new AbortController();
    loadAll(ac.signal).catch(() => undefined);
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journalFilter, canViewMonitoring, canViewDocs]);

  async function uploadDoc(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    if (!file) {
      setMsg('Iltimos, yuklanadigan hujjat faylini tanlang.');
      return;
    }
    const form = new FormData();
    form.append('docCode', docCode);
    form.append('title', title);
    form.append('category', category);
    form.append('changeNote', changeNote);
    if (file) form.append('file', file);

    const res = await fetch('/api/documents', { method: 'POST', body: form });
    const j = (await res.json()) as { error?: string };
    if (!res.ok) {
      setMsg(j.error || 'Yuklashda xatolik');
      return;
    }
    setDocCode('');
    setTitle('');
    setChangeNote('');
    setFile(null);
    setMsg('Hujjat va uning versiyasi saqlandi.');
    await loadAll();
  }

  async function addLabTest(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/lab-tests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sampleCode, testType, resultValue, passed }),
    });
    if (res.ok) {
      setSampleCode('');
      setTestType('');
      setResultValue('');
      setMsg('Laboratoriya tahlili saqlandi.');
      await loadAll();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {canViewMonitoring && (
          <button
            type="button"
            onClick={() => setTab('JOURNALS')}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${
              tab === 'JOURNALS' ? 'bg-[#0F3D6E] text-white' : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            Elektron jurnallar (7 ta bo‘lim)
          </button>
        )}
        {canViewDocs && (
          <button
            type="button"
            onClick={() => setTab('LIBRARY')}
            className={`rounded-lg px-4 py-2 text-sm font-semibold ${
              tab === 'LIBRARY' ? 'bg-[#0F3D6E] text-white' : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            Hujjatlar kutubxonasi ({docs.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('LAB')}
          className={`rounded-lg px-4 py-2 text-sm font-semibold ${
            tab === 'LAB' ? 'bg-[#0F3D6E] text-white' : 'border border-slate-200 bg-white text-slate-700'
          }`}
        >
          Laboratoriya natijalari ({labTests.length})
        </button>
      </div>

      {msg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-[#0F3D6E]">
          {msg}
        </div>
      )}

      {tab === 'JOURNALS' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {JOURNALS.map((j) => (
              <button
                key={j}
                type="button"
                onClick={() => setJournalFilter(j)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  journalFilter === j
                    ? 'bg-[#0F3D6E] text-white'
                    : 'border border-slate-200 bg-white text-slate-600'
                }`}
              >
                {j === 'ALL' ? 'Barcha jurnallar' : j}
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Sana-vaqt</th>
                  <th className="px-3 py-2">Jurnal</th>
                  <th className="px-3 py-2">CCP / Partiya</th>
                  <th className="px-3 py-2">Ko‘rsatkich</th>
                  <th className="px-3 py-2">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {journalRows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2">{new Date(r.measured_at).toLocaleString('uz-UZ')}</td>
                    <td className="px-3 py-2 font-semibold">{r.journal_type}</td>
                    <td className="px-3 py-2">
                      {r.cp_code || '—'} / {r.batch_code || '—'}
                    </td>
                    <td className="px-3 py-2 font-bold">
                      {r.value} {r.unit} ({r.metric})
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={r.result_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'LIBRARY' && (
        <div className="space-y-5">
          {canWriteDocs && (
            <form onSubmit={uploadDoc} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <Upload className="h-4 w-4 text-[#0F3D6E]" />
                Yangi SOP / sertifikat / protokol yuklash
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  required
                  value={docCode}
                  onChange={(e) => setDocCode(e.target.value)}
                  placeholder="Hujjat kodi (SOP-02)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Hujjat nomi"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="SOP">SOP</option>
                  <option value="INSTRUCTION">Yo‘riqnoma</option>
                  <option value="LAB_PROTOCOL">Laboratoriya protokoli</option>
                  <option value="CERTIFICATE">Sertifikat</option>
                  <option value="CALIBRATION_CERT">Kalibrlash dalolatnomasi</option>
                </select>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="text-xs text-slate-600"
                />
                <input
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="Versiya izohi"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#0F3D6E] px-4 py-2 text-sm font-semibold text-white"
                >
                  Yuklash
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {docs.map((d) => {
              const docVers = versions.filter((v) => v.document_id === d.id);
              return (
                <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#0F3D6E]" />
                      <span className="font-mono text-xs font-bold text-[#0F3D6E]">{d.doc_code}</span>
                      <span className="font-bold text-slate-900">{d.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold">
                        v{d.current_version_no}
                      </span>
                      <StatusBadge status={d.status} />
                    </div>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    {docVers.map((v) => (
                      <div
                        key={v.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div>
                          <strong>v{v.version_no}:</strong> {v.file_name} ({v.change_note})
                        </div>
                        {canDownload && (
                          <a
                            href={`/api/documents/download/${v.id}`}
                            className="inline-flex items-center gap-1 font-semibold text-[#0F3D6E] hover:underline"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Yuklab olish
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'LAB' && (
        <div className="space-y-5">
          {canWriteLab && (
            <form onSubmit={addLabTest} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <FlaskConical className="h-4 w-4 text-[#0F3D6E]" />
                Yangi laboratoriya sinovi natijasini kiritish
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  required
                  value={sampleCode}
                  onChange={(e) => setSampleCode(e.target.value)}
                  placeholder="Namuna kodi (LAB-03)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  value={testType}
                  onChange={(e) => setTestType(e.target.value)}
                  placeholder="Tahlil turi (Mikrobiologiya / pH)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  value={resultValue}
                  onChange={(e) => setResultValue(e.target.value)}
                  placeholder="Natija qiymati"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={passed}
                    onChange={(e) => setPassed(e.target.checked)}
                  />
                  Me’yor talabiga mos (O‘tdi)
                </label>
              </div>
              <button
                type="submit"
                className="mt-3 rounded-lg bg-[#0F3D6E] px-4 py-2 text-sm font-semibold text-white"
              >
                Natijani saqlash
              </button>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Namuna</th>
                  <th className="px-3 py-2">Tahlil turi</th>
                  <th className="px-3 py-2">Natija</th>
                  <th className="px-3 py-2">Holat</th>
                  <th className="px-3 py-2">Laborant</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {labTests.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 font-mono font-bold text-[#0F3D6E]">{l.sample_code}</td>
                    <td className="px-3 py-2">{l.test_type}</td>
                    <td className="px-3 py-2 font-bold">
                      {l.result_value} {l.unit}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={l.passed ? 'NORMAL' : 'CRITICAL'} />
                    </td>
                    <td className="px-3 py-2">{l.tested_by_name || '—'}</td>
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

export default function DocumentsPage() {
  return (
    <AppShell
      title="Elektron jurnallar, hujjatlar va laboratoriya"
      subtitle="7 ta ishlab chiqarish jurnali, versiyalanadigan SOP kutubxonasi va sinov protokollari"
    >
      {(user) => <DocumentsContent user={user} />}
    </AppShell>
  );
}
