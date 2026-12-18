'use client';

import React, { useEffect, useState } from 'react';
import { AppShell, type ClientUser } from '@/components/AppShell';
import { StatusBadge } from '@/components/StatusBadge';
import { Users, Plus, Download, Upload, Phone, Calendar, Ban, CheckCircle2 } from 'lucide-react';
import { hasPermission } from '@/modules/auth/rbac';

interface TeamMember {
  id: string;
  full_name: string;
  position: string;
  haccp_role: string;
  qualification: string;
  responsibilities: string;
  phone: string;
  assigned_at: string | null;
  is_active: boolean;
  blocked_reason: string;
  certificate_version_id: string | null;
  certificate_file_name: string | null;
}

const POSITION_OPTIONS = [
  'Bosh direktor / Korxona rahbari',
  'Sifat bo‘limi boshlig‘i',
  'Bosh texnolog',
  'Texnolog',
  'Laboratoriya mudiri',
  'Laboratoriya xodimi',
  'Bosh muhandis / Mexanik',
  'Sanitariya va gigiyena mutaxassisi',
  'Smena ustasi / Operator',
  'Ombor va logistika mas’uli',
];

const HACCP_ROLE_OPTIONS: Array<{ role: string; defaultResp: string }> = [
  {
    role: 'HACCP jamoa rahbari (Team Leader)',
    defaultResp: 'HACCP rejasini yuritish, xavf tahlilini muvofiqlashtirish, ichki audit va rahbariyat hisoboti',
  },
  {
    role: 'Texnologik jarayonlar eksperti',
    defaultResp: 'Pasterizatsiya, sovitish va fermentatsiya sxemalarini tuzish va kritik limitlarni asoslash',
  },
  {
    role: 'Mikrobiologiya va laboratoriya mutaxassisi',
    defaultResp: 'Xom sut antibiotik nazorati, pH, fosfataza va tayyor mahsulot verifikatsiya sinovlari',
  },
  {
    role: 'Uskuna va IoT monitoring muhandisi',
    defaultResp: 'Pasterizator, sovutkich, IoT sensorlar va gateway kalibrlash hamda texnik sozligi nazorati',
  },
  {
    role: 'Sanitariya va GHP/PRP mas’uli',
    defaultResp: 'CIP yuvish, dezinfeksiya, xodimlar gigiyenasi va zararkunandalarga qarshi dastur nazorati',
  },
  {
    role: 'Xomashyo qabuli va ombor nazoratchisi',
    defaultResp: 'Xom sut qabul mezonlari, FEFO/FIFO saqlash va sovuq zanjir harorati nazorati',
  },
  {
    role: 'Ichki auditor',
    defaultResp: 'Elektron jurnallar, tuzatuvchi harakatlar va HACCP tizimi samaradorligini davriy tekshirish',
  },
];

const QUALIFICATION_OPTIONS = [
  'ISO 22000:2018 / Codex HACCP sertifikati',
  'Oziq-ovqat xavfsizligi va sanitariya kursi guvohnomasi',
  'Sut va sut mahsulotlari texnologiyasi oliy ma’lumoti',
  'Laboratoriya va mikrobiologiya mutaxassisi sertifikati',
  'Ichki auditor malaka sertifikati',
  'Sanoat metrologiyasi va sensor kalibrlash guvohnomasi',
];

function TeamContent({ user }: { user: ClientUser }) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [assignedAt, setAssignedAt] = useState(new Date().toISOString().slice(0, 10));
  const [positionSelect, setPositionSelect] = useState(POSITION_OPTIONS[1]);
  const [customPosition, setCustomPosition] = useState('');
  const [haccpRoleSelect, setHaccpRoleSelect] = useState(HACCP_ROLE_OPTIONS[0].role);
  const [customRole, setCustomRole] = useState('');
  const [qualSelect, setQualSelect] = useState(QUALIFICATION_OPTIONS[0]);
  const [customQual, setCustomQual] = useState('');
  const [responsibilities, setResponsibilities] = useState(HACCP_ROLE_OPTIONS[0].defaultResp);
  const [certFile, setCertFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Block modal state
  const [blockTarget, setBlockTarget] = useState<TeamMember | null>(null);
  const [blockReason, setBlockReason] = useState('');

  const canWrite = hasPermission(user.role, 'haccp.create');
  const canDownload = user.role !== 'AUDITOR';

  async function loadTeam(signal?: AbortSignal) {
    const r = await fetch('/api/haccp/team', { signal });
    if (!r.ok) return;
    const d = (await r.json()) as { members: TeamMember[] };
    setMembers(d.members || []);
  }

  useEffect(() => {
    const ac = new AbortController();
    loadTeam(ac.signal).catch(() => undefined);
    return () => ac.abort();
  }, []);

  function onRoleChange(val: string) {
    setHaccpRoleSelect(val);
    const found = HACCP_ROLE_OPTIONS.find((x) => x.role === val);
    if (found) setResponsibilities(found.defaultResp);
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);

    const finalPos = positionSelect === '__OTHER__' ? customPosition.trim() : positionSelect;
    const finalRole = haccpRoleSelect === '__OTHER__' ? customRole.trim() : haccpRoleSelect;
    const finalQual = qualSelect === '__OTHER__' ? customQual.trim() : qualSelect;

    if (!fullName.trim() || !finalPos || !finalRole) {
      setMsg({ type: 'err', text: 'F.I.Sh., lavozim va HACCP roli tanlanishi shart.' });
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append('fullName', fullName.trim());
      form.append('position', finalPos);
      form.append('haccpRole', finalRole);
      form.append('qualification', finalQual);
      form.append('responsibilities', responsibilities.trim());
      form.append('phone', phone.trim());
      form.append('assignedAt', assignedAt);
      if (certFile) form.append('certificate', certFile);

      const res = await fetch('/api/haccp/team', { method: 'POST', body: form });
      const j = (await res.json()) as { error?: string };
      if (!res.ok) {
        setMsg({ type: 'err', text: j.error || 'Saqlashda xatolik' });
        return;
      }

      setFullName('');
      setPhone('');
      setCustomPosition('');
      setCustomRole('');
      setCustomQual('');
      setCertFile(null);
      setMsg({ type: 'ok', text: 'HACCP jamoasi a’zosi va sertifikat ma’lumotlari saqlandi.' });
      await loadTeam();
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!blockTarget) return;
    const res = await fetch('/api/haccp/team', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: blockTarget.id, isActive: false, reason: blockReason }),
    });
    if (res.ok) {
      setBlockTarget(null);
      setBlockReason('');
      setMsg({ type: 'ok', text: 'Xodim bloklandi (yozuv va audit tarixi saqlanadi).' });
      await loadTeam();
    }
  }

  async function reactivateMember(m: TeamMember) {
    const res = await fetch('/api/haccp/team', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: m.id, isActive: true, reason: 'Qayta faollashtirildi' }),
    });
    if (res.ok) {
      setMsg({ type: 'ok', text: `${m.full_name} qayta faollashtirildi.` });
      await loadTeam();
    }
  }

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-semibold ${
            msg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Team Members Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {members.map((m) => (
          <div
            key={m.id}
            className={`card-hover flex flex-col justify-between rounded-2xl border p-5 ${
              m.is_active ? 'border-gray-200 bg-white' : 'border-rose-200 bg-rose-50/30 opacity-85'
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-base font-bold text-[#042C53]">
                  <Users className="h-5 w-5 shrink-0 text-[#185FA5]" />
                  <span>{m.full_name}</span>
                </div>
                <StatusBadge status={m.is_active ? 'ACTIVE' : 'BLOCKED'} />
              </div>

              <div className="mt-1.5 text-sm font-semibold text-gray-800">{m.position}</div>
              <div className="mt-2 inline-block rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-[#185FA5]">
                {m.haccp_role}
              </div>

              <div className="mt-3 space-y-1.5 text-sm text-gray-700">
                <div>
                  <strong>Malaka:</strong> {m.qualification || 'Ko‘rsatilmagan'}
                </div>
                <div>
                  <strong>Mas’uliyat:</strong> {m.responsibilities || '—'}
                </div>
                {m.phone && (
                  <div className="flex items-center gap-1.5 text-gray-600">
                    <Phone className="h-3.5 w-3.5" />
                    <span>{m.phone}</span>
                  </div>
                )}
                {m.assigned_at && (
                  <div className="flex items-center gap-1.5 text-gray-600">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>Tayinlangan: {String(m.assigned_at).slice(0, 10)}</span>
                  </div>
                )}
                {!m.is_active && m.blocked_reason && (
                  <div className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-sm text-rose-800">
                    <strong>Bloklash sababi:</strong> {m.blocked_reason}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
              {m.certificate_version_id && canDownload ? (
                <a
                  href={`/api/documents/download/${m.certificate_version_id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-semibold text-[#185FA5] hover:bg-blue-100"
                >
                  <Download className="h-4 w-4" />
                  <span>Sertifikat</span>
                </a>
              ) : (
                <span />
              )}

              {canWrite && (
                m.is_active ? (
                  <button
                    type="button"
                    onClick={() => setBlockTarget(m)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-sm font-semibold text-rose-800 hover:bg-rose-100"
                  >
                    <Ban className="h-4 w-4" />
                    <span>Bloklash</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => reactivateMember(m)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Faollashtirish</span>
                  </button>
                )
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Block Reason Modal */}
      {blockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={confirmBlock} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-gray-900">
              Xodimni bloklash: {blockTarget.full_name}
            </h3>
            <p className="mt-1 text-sm text-gray-600">
              HACCP audit talabi bo‘yicha xodim yozuvi o‘chirilmaydi, balki sabab bilan bloklanadi.
            </p>
            <input
              required
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              placeholder="Bloklash sababi (masalan: boshqa bo‘limga o‘tdi) *"
              className="mt-4 w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setBlockTarget(null);
                  setBlockReason('');
                }}
                className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white"
              >
                Bloklashni tasdiqlash
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Structured Add Member Form */}
      {canWrite && (
        <form onSubmit={addMember} className="rounded-2xl border border-gray-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2 text-base font-bold text-gray-900">
            <Plus className="h-5 w-5 text-[#185FA5]" />
            HACCP jamoasiga a’zo qo‘shish
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-sm font-semibold text-gray-700">F.I.Sh. *</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Masalan: Jasurbek Yusufjonov"
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-gray-700">Telefon raqam</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+998 90 123-45-67"
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-gray-700">Tayinlangan sana</label>
              <input
                type="date"
                value={assignedAt}
                onChange={(e) => setAssignedAt(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-semibold text-gray-700">
                Korxonadagi lavozimi *
              </label>
              <select
                value={positionSelect}
                onChange={(e) => setPositionSelect(e.target.value)}
                className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm"
              >
                {POSITION_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
                <option value="__OTHER__">+ Boshqa lavozim (qo‘lda kiritish)</option>
              </select>
              {positionSelect === '__OTHER__' && (
                <input
                  required
                  value={customPosition}
                  onChange={(e) => setCustomPosition(e.target.value)}
                  placeholder="Lavozim nomini kiriting"
                  className="mt-2 w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-gray-700">
                HACCP jamoasidagi roli *
              </label>
              <select
                value={haccpRoleSelect}
                onChange={(e) => onRoleChange(e.target.value)}
                className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm"
              >
                {HACCP_ROLE_OPTIONS.map((r) => (
                  <option key={r.role} value={r.role}>
                    {r.role}
                  </option>
                ))}
                <option value="__OTHER__">+ Boshqa rol (qo‘lda kiritish)</option>
              </select>
              {haccpRoleSelect === '__OTHER__' && (
                <input
                  required
                  value={customRole}
                  onChange={(e) => setCustomRole(e.target.value)}
                  placeholder="HACCP rolini kiriting"
                  className="mt-2 w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm"
                />
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-semibold text-gray-700">Malaka darajasi</label>
              <select
                value={qualSelect}
                onChange={(e) => setQualSelect(e.target.value)}
                className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm"
              >
                {QUALIFICATION_OPTIONS.map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
                <option value="__OTHER__">+ Boshqa malaka (qo‘lda kiritish)</option>
              </select>
              {qualSelect === '__OTHER__' && (
                <input
                  value={customQual}
                  onChange={(e) => setCustomQual(e.target.value)}
                  placeholder="Malaka / sertifikat nomini yozing"
                  className="mt-2 w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-semibold text-gray-700">
                Sertifikat faylini yuklash (PDF, JPG, PNG, DOCX)
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-dashed border-blue-300 bg-blue-50/40 px-4 py-2.5 text-sm font-medium text-[#185FA5] hover:bg-blue-50">
                <Upload className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {certFile ? certFile.name : 'Sertifikat faylini tanlang (ixtiyoriy, ≤ 5 MB)'}
                </span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.docx"
                  onChange={(e) => setCertFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1 block text-sm font-semibold text-gray-700">
              Vazifalari va mas’uliyati (rolga mos ravishda avtomatik to‘ldiriladi)
            </label>
            <textarea
              rows={2}
              value={responsibilities}
              onChange={(e) => setResponsibilities(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="gradient-bg mt-4 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-xs disabled:opacity-60"
          >
            {submitting ? 'Saqlanmoqda...' : 'Jamoaga qo‘shish'}
          </button>
        </form>
      )}
    </div>
  );
}

export default function HaccpTeamPage() {
  return (
    <AppShell
      title="HACCP jamoasi"
      subtitle="Ko‘p tarmoqli oziq-ovqat xavfsizligi jamoasi a’zolari, rollari va malaka sertifikatlari"
    >
      {(user) => <TeamContent user={user} />}
    </AppShell>
  );
}
