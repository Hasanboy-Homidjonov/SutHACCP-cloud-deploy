# SutHACCP IoT — Sut va sut mahsulotlari korxonalari uchun HACCP va IoT monitoring platformasi

**SutHACCP IoT** — kichik va o‘rta sutni qayta ishlash korxonalarida Codex Alimentarius CXC 1-1969 hamda ISO 22000:2018 tamoyillari asosida oziq-ovqat xavfsizligini boshqarish (HACCP) va IoT sensorlari orqali texnologik ko‘rsatkichlarni real vaqt rejimida kuzatish uchun ko‘p korxonali (multi-tenant) veb-platforma.

---

## 1. Texnologik stek va modulli arxitektura

- **Frontend / Full-stack**: Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS, `lucide-react`
- **Backend API**: Modulli REST API (`src/app/api/**`) va Server-Sent Events (`/api/iot/stream`)
- **Ma’lumotlar bazasi**: PostgreSQL (`pg.Pool` tashqi PostgreSQL uchun yoki `@electric-sql/pglite` nol-konfiguratsiyali lokal PostgreSQL WASM dvigateli uchun)
- **IoT qatlami**: HTTPS REST ingest (`/api/iot/ingest`) + MQTT worker (`src/workers/mqtt-subscriber.ts`) + Edge Gateway simulyatori (`src/scripts/gateway-simulator.ts`)
- **Biznes modullari (`src/modules/`)**:
  - `auth` — sessiyalar, scrypt parol xeshlash, 2FA/MFA, 8 ta rol (RBAC), qat’iy `tenant_id` izolyatsiyasi
  - `guide` — 12 qadamli interaktiv HACCP qo‘llanmasi va Codex Q1–Q4 qaror daraxti
  - `monitoring` — qo‘lda monitoring, limit baholash, idempotentlik, izohli tuzatishlar
  - `iot` — qurilma autentifikatsiyasi, oflayn kechikkan bufer sinxronizatsiyasi, vaqt bo‘laklari grafiklari, SSE hub
  - `audit` — o‘zgarmas audit izi (`audit_logs`)

---

## 2. Ishga tushirish buyruqlari

```bash
# 1. Bog‘liqliklarni o‘rnatish
npm install

# 2. Muhit o‘zgaruvchilari (.env.example asosida .env yaratilgan)
# Tashqi PostgreSQL uchun docker-compose orqali:
# docker compose up -d
# va .env da DATABASE_MODE=postgres hamda DATABASE_URL=... ni belgilang.
# Lokal muhitda DATABASE_MODE=pglite avtomatik .data/pgdata papkasida ishlaydi.

# 3. Migratsiya va ikki demo korxona ma’lumotlarini yuklash
npm run db:migrate
npm run db:seed

# 4. Production build va serverni ishga tushirish
npm run build
npm run start
```

### Qo‘shimcha IoT va sinov buyruqlari (server `http://127.0.0.1:3000` da ishlab turganda):

```bash
# Qabul testlari (AT-01 .. AT-09, MVP oqimi, EXPLAIN ANALYZE)
npm run test:acceptance

# Gateway oflayn bufer va qayta ulanish simulyatori
npm run iot:gateway-sim

# Haqiqiy brauzer E2E va AT-10 (Chrome va Edge: Desktop, Tablet, Mobil)
npm run test:e2e

# Tezlik, API p95 va xotira barqarorligi o‘lchovi
npm run test:perf

# MQTT broker worker (Mosquitto ishlab turganda)
npm run iot:mqtt-worker
```

---

## 3. Demo korxonalar va foydalanuvchilar (Parol: `Haccp2026!`)

| Korxona | Rol | Login | Izoh |
|---|---|---|---|
| **“Sog‘lom Sut Zavodi” MChJ** | HACCP menejeri | `haccp1` | Xavf tahlili, CCP, audit, qo‘llanma |
| **“Sog‘lom Sut Zavodi” MChJ** | Korxona rahbari | `rahbar1` | Dashboard, tasdiqlash, hisobotlar |
| **“Sog‘lom Sut Zavodi” MChJ** | Operator | `operator1` | Mobil tezkor monitoring kiritish |
| **“Sog‘lom Sut Zavodi” MChJ** | Korxona administratori | `admin1` | Foydalanuvchilar, rollar, zaxira |
| **“Sog‘lom Sut Zavodi” MChJ** | Texnolog | `texnolog1` | Mahsulotlar, sxemalar, partiyalar |
| **“Sog‘lom Sut Zavodi” MChJ** | Laboratoriya xodimi | `lab1` | Laboratoriya namunalari va testlar |
| **“Sog‘lom Sut Zavodi” MChJ** | Auditor (faqat o‘qish) | `auditor1` | Vaqt bilan cheklangan faqat o‘qish |
| **“Buxoro Baraka Sut” MChJ** | HACCP menejeri | `haccp2` | 2-korxona (qat’iy tenant izolyatsiyasi) |
| **Platforma** | Platforma administratori | `platform_admin` | 2FA kodi: `202600` (ishlab chiqarish yozuvlarini ko‘rmaydi) |

**Demo IoT qurilma tokeni:** `IOT-PAST-01` / `IOT-FERM-PH1` / `IOT-COLD-01` uchun `demo-device-secret-2026`.

---

## 4. Hujjatdagi muhim izohlar va cheklovlar

- `HACCP_Antigravity_TZ.md` fayli workspace va `TZ` papkasida mavjud bo‘lmaganligi sababli `HACCP TEXNIK TOPSHIRIQ.docx` to‘liq asos qilib olindi, `Prompt.docx` da so‘ralgan interaktiv HACCP qo‘llanmasi va MVP → IoT pilot bosqichlari esa Codex CXC 1-1969 asosida to‘liq amalga oshirildi.
- Platforma texnologik jarayonni avtomatik xavfsiz deb e’lon qilmaydi va universal kritik limitlarni majburlamaydi (`TZ §3.3, §8.4, §8.5, §9.7`).
- Fizik sanoat IoT sensorlari (PT100, pH zond, MQTT/TLS gateway) va Firefox/Safari brauzerlari ushbu Windows sinov muhitida mavjud bo‘lmaganligi sababli IoT qismi simulyator + HTTPS/MQTT protokol darajasida, brauzer sinovlari esa Chrome va Microsoft Edge da bajarildi.
