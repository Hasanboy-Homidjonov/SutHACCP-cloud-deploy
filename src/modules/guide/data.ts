export interface HaccpGuideStep {
  stepKey: string;
  phase: 'PRELIMINARY' | 'PRINCIPLE';
  order: number;
  title: string;
  subtitle: string;
  standardRef: string;
  explanation: string;
  dairyExamples: string[];
  actionHref: string;
  actionLabel: string;
}

export const HACCP_GUIDE_STEPS: HaccpGuideStep[] = [
  {
    stepKey: 'pre_1_team',
    phase: 'PRELIMINARY',
    order: 1,
    title: '1-bosqich: HACCP jamoasini shakllantirish',
    subtitle: 'Dastlabki tayyorgarlik (Codex CXC 1-1969)',
    standardRef: 'Codex CXC 1-1969 §3.1 / ISO 22000 §5.3',
    explanation:
      'Korxona rahbariyati, texnolog, laboratoriya mutaxassisi, muhandis-mexanik va sanitariya mas’ullaridan iborat ko‘p tarmoqli jamoani tuzing. Har bir a’zoning vazifasi va malakasi hujjatlashtiriladi.',
    dairyExamples: [
      'HACCP rahbari (menejer) — tizimni yuritish va auditga tayyorgarlik',
      'Bosh texnolog — pasterizatsiya va fermentatsiya parametrlari asoslashi',
      'Laborant — xom sut antibiotik va mikrobiologik nazorati',
    ],
    actionHref: '/haccp/team',
    actionLabel: 'HACCP jamoasini kiritish',
  },
  {
    stepKey: 'pre_2_product',
    phase: 'PRELIMINARY',
    order: 2,
    title: '2-bosqich: Mahsulot tavsifi va saqlash sharoiti',
    subtitle: 'Ichimlik suti, qatiq, kefir, yogurt, tvorog',
    standardRef: 'Codex CXC 1-1969 §3.2',
    explanation:
      'Har bir sut mahsulotining tarkibi, fizik-kimyoviy xususiyatlari (pH, namlik, yog‘lilik), qadoqlash turi, saqlash harorati va yaroqlilik muddatini aniq yozing.',
    dairyExamples: [
      'Pasterizatsiyalangan ichimlik suti: 2–6 °C, 5–7 kun, PET/Tetra Pak',
      'Yogurt va qatiq: pH 4.2–4.6, sovuq zanjir 2–6 °C',
    ],
    actionHref: '/production/products',
    actionLabel: 'Mahsulotlar katalogini ko‘rish',
  },
  {
    stepKey: 'pre_3_intended_use',
    phase: 'PRELIMINARY',
    order: 3,
    title: '3-bosqich: Foydalanish maqsadi va iste’molchilar',
    subtitle: 'Maqsadli guruh va allergen ogohlantirishlari',
    standardRef: 'Codex CXC 1-1969 §3.3',
    explanation:
      'Mahsulot qaysi iste’molchilar (umumiy aholi, bolalar, sezgir guruhlar) uchun mo‘ljallanganini, tayyor holda iste’mol qilinishini va sut oqsili/laktoza allergenini belgilang.',
    dairyExamples: [
      'Qatiq va kefir — qo‘shimcha termik ishlovsiz iste’mol qilinadigan tayyor mahsulot (RTE)',
      'Yorliqda laktoza va sut oqsili allergeni majburiy ko‘rsatiladi',
    ],
    actionHref: '/production/products',
    actionLabel: 'Mahsulot maqsadini tahrirlash',
  },
  {
    stepKey: 'pre_4_flow',
    phase: 'PRELIMINARY',
    order: 4,
    title: '4-bosqich: Texnologik jarayon oqim diagrammasi',
    subtitle: 'Xom sut qabulidan jo‘natishgacha',
    standardRef: 'Codex CXC 1-1969 §3.4',
    explanation:
      'Barcha bosqichlarni (xom sutni qabul qilish → filtrlash → pasterizatsiya → sovitish → achitish → qadoqlash → saqlash → jo‘natish), kirish-chiqish va qayta ishlash halqalarini diagrammada aks ettiring.',
    dairyExamples: [
      'Qabul va filtrlashdan keyingi muvozanat tanki',
      'Plastinkali pasterizator va sovitish seksiyasi',
    ],
    actionHref: '/production/flows',
    actionLabel: 'Oqim diagrammasini tuzish',
  },
  {
    stepKey: 'pre_5_onsite_verify',
    phase: 'PRELIMINARY',
    order: 5,
    title: '5-bosqich: Oqim diagrammasini joyida tasdiqlash',
    subtitle: 'Smenalar bo‘yicha amaliy tekshiruv',
    standardRef: 'Codex CXC 1-1969 §3.5',
    explanation:
      'Hujjatlashtirilgan sxemani haqiqiy sex va liniyalarda smena davomida yurib tekshiring va jamoa tomonidan tasdiqlang.',
    dairyExamples: [
      'Pasterizator quvurlari va qaytarish klapani haqiqiy ulanishini tekshirish',
    ],
    actionHref: '/production/flows',
    actionLabel: 'Diagrammani tasdiqlash',
  },
  {
    stepKey: 'prin_1_hazard',
    phase: 'PRINCIPLE',
    order: 6,
    title: '1-tamoyil: Xavflar tahlili (B, K, F)',
    subtitle: 'Biologik, kimyoviy va fizik xavflarni baholash',
    standardRef: 'Codex Tamoyil 1',
    explanation:
      'Har bir bosqichda patogen bakteriyalar (Salmonella, Listeria, S. aureus), kimyoviy qoldiqlar (antibiotik, CIP yuvish eritmasi) va fizik jismlarni (metall, shisha, plastik) aniqlang va ehtimollik × oqibat bilan ustuvorlashtiring.',
    dairyExamples: [
      'Xom sut qabuli: Kimyoviy xavf — antibiotik qoldiqlari (beta-laktam testi)',
      'Pasterizatsiya: Biologik xavf — patogenlarning tirik qolishi',
    ],
    actionHref: '/haccp/hazards',
    actionLabel: 'Xavf tahlili jadvaliga o‘tish',
  },
  {
    stepKey: 'prin_2_ccp',
    phase: 'PRINCIPLE',
    order: 7,
    title: '2-tamoyil: Muhim nazorat nuqtalarini (CCP) aniqlash',
    subtitle: 'Qaror daraxti va ilmiy asoslantirish (faqat ball bilan emas)',
    standardRef: 'Codex Tamoyil 2 (TZ §8.4)',
    explanation:
      'Muhim eslatma (TZ §8.4): CCP faqat avtomatik risk balli bilan tanlanmaydi! Codex qaror daraxti (Q1–Q4) va HACCP jamoasining texnik asoslantirishi bilan belgilanadi.',
    dairyExamples: [
      'Pasterizatsiya harorati va ushlab turish vaqti — klassik CCP',
      'Xom sut qabulida antibiotik nazorati — OPRP yoki kirish CCP',
    ],
    actionHref: '/haccp/ccp',
    actionLabel: 'CCP / OPRP reyestrini ochish',
  },
  {
    stepKey: 'prin_3_limits',
    phase: 'PRINCIPLE',
    order: 8,
    title: '3-tamoyil: Kritik limitlarni belgilash va validatsiya',
    subtitle: 'Korxonaning o‘z uskunasi va me’yori bo‘yicha',
    standardRef: 'Codex Tamoyil 3 (TZ §8.5)',
    explanation:
      'Platforma universal shablonni majburiy qo‘ymaydi (TZ §8.5). Har bir limit korxonaning validatsiya dalillari, amaldagi milliy reglamentlar va uskuna pasportiga ko‘ra tasdiqlanadi.',
    dairyExamples: [
      'Masalan (korxona validatsiyasiga ko‘ra): pasterizatsiya ≥ 72 °C / 15 s yoki ≥ 85 °C qatiq uchun',
      'Sovutkich kamerasi: +2 °C .. +6 °C oralig‘i',
    ],
    actionHref: '/haccp/ccp',
    actionLabel: 'Kritik limitlarni sozlash',
  },
  {
    stepKey: 'prin_4_monitoring',
    phase: 'PRINCIPLE',
    order: 9,
    title: '4-tamoyil: Monitoring tizimi (Qo‘lda va IoT)',
    subtitle: 'Kim, qanday, qancha chastotada o‘lchaydi',
    standardRef: 'Codex Tamoyil 4',
    explanation:
      'Operator qo‘lda kiritadigan jurnallar va real vaqtli IoT sensorlar (harorat, pH, namlik) bir xil tasdiqlangan HACCP reja versiyasiga bog‘lanadi.',
    dairyExamples: [
      'IoT PT100 sensori pasterizator chiqishida har 15 soniyada o‘lchaydi',
      'Operator har partiya fermentatsiya pH ko‘rsatkichini mobil formadan kiritadi',
    ],
    actionHref: '/monitoring/manual',
    actionLabel: 'Monitoring kiritish sahifasi',
  },
  {
    stepKey: 'prin_5_corrective',
    phase: 'PRINCIPLE',
    order: 10,
    title: '5-tamoyil: Tuzatuvchi harakatlar tartibi',
    subtitle: 'Og‘ish sodir bo‘lganda mahsulot va jarayonni boshqarish',
    standardRef: 'Codex Tamoyil 5 (TZ §9.7)',
    explanation:
      'Limitdan chetlanishda tizim ogohlantirish beradi, ammo mahsulotni avtomatik yaroqli/yaroqsiz deb belgilamaydi (TZ §9.7). Vakolatli xodim ushlab turish (HOLD), qayta ishlash yoki utilizatsiya qarorini qayd etadi.',
    dairyExamples: [
      'Pasterizatsiya harorati tushganda: oqimni qaytarish, partiyani HOLD ga olish, qayta pasterizatsiya baholash',
    ],
    actionHref: '/deviations',
    actionLabel: 'Og‘ishlar va choralar sahifasi',
  },
  {
    stepKey: 'prin_6_verification',
    phase: 'PRINCIPLE',
    order: 11,
    title: '6-tamoyil: Verifikatsiya va kalibrlash',
    subtitle: 'Ichki audit, laboratoriya va sensor kalibrlash nazorati',
    standardRef: 'Codex Tamoyil 6',
    explanation:
      'Tizim samaradorligini ichki auditlar, yozuvlarni ko‘rib chiqish, tayyor mahsulot laboratoriya sinovlari va IoT zondlarining kalibrlash jadvallari orqali tasdiqlang.',
    dairyExamples: [
      'Harorat va pH sensorlarini kalibrlash guvohnomasi va muddatini nazorat qilish',
      'Tayyor mahsulotda fosfataza va koliform mikrobiologik verifikatsiyasi',
    ],
    actionHref: '/verification',
    actionLabel: 'Verifikatsiya rejasini ochish',
  },
  {
    stepKey: 'prin_7_docs',
    phase: 'PRINCIPLE',
    order: 12,
    title: '7-tamoyil: Hujjatlashtirish, elektron jurnallar va audit izi',
    subtitle: 'Versiyalash va o‘zgarmas yozuvlar',
    standardRef: 'Codex Tamoyil 7 (TZ §13)',
    explanation:
      'Barcha SOP, laboratoriya protokollari, monitoring yozuvlari va tuzatishlar kim, qachon, nima sababdan kiritgani bilan saqlanadi. Kritik yozuvlar izsiz o‘chirilmaydi.',
    dairyExamples: [
      '7 ta elektron ishlab chiqarish jurnali va tasdiqlangan SOP versiyalari',
    ],
    actionHref: '/documents',
    actionLabel: 'Hujjatlar va jurnallarni ochish',
  },
];

export interface DecisionTreeEvaluation {
  result: 'CCP' | 'OPRP' | 'PRP';
  explanation: string;
}

/**
 * Interactive Codex Alimentarius CCP Decision Tree helper (Q1-Q4).
 * Advisory only — final decision requires HACCP team justification (TZ §8.4).
 */
export function evaluateCodexDecisionTree(answers: {
  q1PreventiveControlExists: boolean;
  q2StepEliminatesOrReduces: boolean;
  q3ContaminationCanExceed: boolean;
  q4SubsequentStepEliminates: boolean;
}): DecisionTreeEvaluation {
  if (!answers.q1PreventiveControlExists) {
    return {
      result: 'PRP',
      explanation:
        'Q1 = Yo‘q: Ushbu bosqichda nazorat chorasi mavjud emas. Xavfni bartaraf etish uchun jarayonni o‘zgartiring yoki dastlabki shart dasturi (PRP/GHP) orqali boshqaring.',
    };
  }
  if (answers.q2StepEliminatesOrReduces) {
    return {
      result: 'CCP',
      explanation:
        'Q2 = Ha: Bosqich xavfni maqbul darajagacha kamaytirish yoki yo‘q qilish uchun maxsus mo‘ljallangan. Bu bosqich CCP sifatida tasniflanishga nomzod (HACCP jamoasi tasdiqlashi shart).',
    };
  }
  if (!answers.q3ContaminationCanExceed) {
    return {
      result: 'PRP',
      explanation:
        'Q3 = Yo‘q: Xavf maqbul darajadan oshib ketishi kutilmaydi. Umumiy gigiyena dasturi (PRP) yetarli.',
    };
  }
  if (answers.q4SubsequentStepEliminates) {
    return {
      result: 'OPRP',
      explanation:
        'Q4 = Ha: Keyingi texnologik bosqich xavfni maqbul darajaga tushiradi. Ushbu bosqich OPRP (operatsion nazorat chorasi) sifatida boshqarilishi mumkin.',
    };
  }
  return {
    result: 'CCP',
    explanation:
      'Q4 = Yo‘q: Keyingi bosqichda xavf bartaraf etilmaydi. Shu sababli ushbu bosqich CCP (Muhim Nazorat Nuqtasi) bo‘lishi kerak.',
  };
}
