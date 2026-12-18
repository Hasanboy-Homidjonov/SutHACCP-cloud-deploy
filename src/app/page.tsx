import Link from 'next/link';
import {
  ShieldCheck,
  Radio,
  Factory,
  FileCheck2,
  ArrowRight,
  Lock,
  CheckCircle2,
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      {/* Fixed/Clean White Header */}
      <header className="border-b border-gray-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="gradient-bg flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold text-white shadow-xs">
              SH
            </div>
            <div>
              <div className="text-base font-bold text-gray-900">SutHACCP</div>
              <div className="text-[11px] text-gray-500">HACCP va IoT monitoring platformasi</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/register"
              className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Ro‘yxatdan o‘tish
            </Link>
            <Link
              href="/login"
              className="gradient-bg inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-xs hover:opacity-95"
            >
              Tizimga kirish
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="gradient-bg px-4 py-16 text-white">
        <div className="mx-auto max-w-6xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-blue-100">
            <ShieldCheck className="h-4 w-4" />
            Codex Alimentarius CXC 1-1969 va ISO 22000:2018 tamoyillariga mos
          </div>
          <h1 className="mt-4 max-w-3xl text-3xl font-bold leading-tight sm:text-4xl">
            Sut va sut mahsulotlari korxonalari uchun HACCP va IoT monitoring veb-platformasi
          </h1>
          <p className="mt-4 max-w-2xl text-base text-blue-100">
            Xom sutni qabul qilishdan tayyor mahsulotni jo‘natishgacha bo‘lgan barcha jarayonlarni
            raqamlashtiring: xavf tahlili, CCP/OPRP nazorati, real vaqtli IoT harorat/pH
            sensorlari, og‘ishlar va elektron jurnallar bitta ko‘p korxonali (multi-tenant) tizimda.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#042C53] shadow-sm hover:bg-blue-50"
            >
              Demo kabinetga kirish
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200/60 bg-white/10 px-5 py-3 text-sm font-semibold text-white hover:bg-white/20"
            >
              Korxona ulash so‘rovi
            </Link>
          </div>
        </div>
      </section>

      {/* Capabilities */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-2xl font-bold text-gray-900">Platformaning asosiy imkoniyatlari</h2>
        <p className="mt-1 text-sm text-gray-600">
          Ichimlik suti, qatiq, kefir, yogurt va tvorog ishlab chiqaruvchi kichik va o‘rta zavodlar uchun mo‘ljallangan.
        </p>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
            <div className="gradient-bg flex h-10 w-10 items-center justify-center rounded-xl text-white">
              <Factory className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-bold">To‘liq jarayon va partiya zanjiri</h3>
            <p className="mt-1.5 text-sm text-gray-600">
              8 ta texnologik bosqich, versiyalanadigan oqim diagrammalari va xom sutdan jo‘natishgacha partiya kuzatuvchanligi.
            </p>
          </div>
          <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
            <div className="gradient-bg flex h-10 w-10 items-center justify-center rounded-xl text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-bold">Xavf tahlili va CCP/OPRP</h3>
            <p className="mt-1.5 text-sm text-gray-600">
              Biologik, kimyoviy va fizik xavflar tahlili, interaktiv Codex qaror daraxti va validatsiyalangan kritik limitlar.
            </p>
          </div>
          <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
            <div className="gradient-bg flex h-10 w-10 items-center justify-center rounded-xl text-white">
              <Radio className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-bold">IoT va oflayn bufer sinxronizatsiyasi</h3>
            <p className="mt-1.5 text-sm text-gray-600">
              MQTT/HTTPS orqali sensor o‘lchovlari, internet uzilganda gateway xotirasida saqlash va dublikatsiz tiklash.
            </p>
          </div>
          <div className="card-hover rounded-2xl border border-gray-200 bg-white p-5">
            <div className="gradient-bg flex h-10 w-10 items-center justify-center rounded-xl text-white">
              <FileCheck2 className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-base font-bold">Audit izi va elektron jurnallar</h3>
            <p className="mt-1.5 text-sm text-gray-600">
              O‘chirilmaydigan audit tarixi, 7 ta elektron jurnal, SOP versiyalash va oqimli CSV hisobot eksporti.
            </p>
          </div>
        </div>

        <div className="mt-10 rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-indigo-50 p-6">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#185FA5]" />
            <div className="text-sm text-gray-700">
              <strong className="text-[#042C53]">Muhim metodologik tamoyil (TZ §3.3 & §8.5):</strong>{' '}
              Platforma HACCP hujjatlashtirish va monitoring jarayonini qo‘llab-quvvatlaydi, ammo
              texnologik jarayonni avtomatik ravishda xavfsiz deb e’lon qilmaydi. Barcha kritik limitlar va
              mahsulot bo‘yicha qarorlar korxonaning HACCP jamoasi tomonidan asoslanib tasdiqlanadi.
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-4 text-xs font-medium text-gray-600">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Qat’iy multi-tenant izolyatsiya
            </span>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              8 ta rol (RBAC)
            </span>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              O‘zbekcha responsive interfeys
            </span>
          </div>
        </div>
      </section>

      <footer className="border-t border-gray-200 bg-white px-4 py-6 text-center text-xs text-gray-500">
        SutHACCP IoT Platformasi © 2026 • O‘zbekiston Respublikasi sut sanoati korxonalari uchun
      </footer>
    </div>
  );
}
