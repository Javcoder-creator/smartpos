import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ShoppingCart,
  Warehouse,
  BarChart3,
  ShieldCheck,
  WifiOff,
  QrCode,
  Camera,
  Printer,
  Check,
  ArrowRight,
  Smartphone,
  Sparkles,
  Store,
  HelpCircle,
} from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { PwaInstallButton } from '@/components/ui/PwaInstallButton';

const STORE_TYPES = [
  'Mini-marketlar',
  'Kiyim-kechak va poyabzal',
  'Kosmetika va parfyumeriya',
  'Telefon va aksessuarlar',
  'Kanselyariya va kitoblar',
  'Xo‘jalik va qurilish mollari',
  'Optom (ulgurji) savdo',
];

const FEATURES = [
  {
    icon: ShoppingCart,
    color: 'bg-emerald-50 text-emerald-600',
    title: 'Tezkor POS Kassa va Kamera Skaner',
    desc: 'USB shtrix-kod skaner yoki oddiy telefon kamerasi bilan tovarlarni 1 soniyada savatchaga qo‘shing. Naqd, karta, aralash va nasiya to‘lovlar.',
  },
  {
    icon: WifiOff,
    color: 'bg-amber-50 text-amber-600',
    title: 'Oflayn rejim (Internetsiz ham sotadi)',
    desc: 'Do‘konda internet o‘chib qolsa ham savdo to‘xtamaydi — cheklar qurilmada saqlanadi va internet qaytishi bilan avtomatik sinxronlanadi.',
  },
  {
    icon: Warehouse,
    color: 'bg-blue-50 text-blue-600',
    title: 'Ombor va Shtrix-kod yorliqlari',
    desc: 'Real vaqtda qoldiq nazorati, kam qolgan tovarlar ogohlantirishi, kirim hujjatlari hamda 58×40 / A4 shtrix-kod etiketkalarini chop etish.',
  },
  {
    icon: BarChart3,
    color: 'bg-indigo-50 text-indigo-600',
    title: 'Sof foyda, Moliya va Nasiya (Qarz)',
    desc: 'Kunlik tushum, xarid tannarxi, xarajatlar va aniq sof foydani ko‘ring. Qarzdor mijozlar balansi va to‘lovlar tarixi doim nazoratda.',
  },
  {
    icon: QrCode,
    color: 'bg-teal-50 text-teal-600',
    title: 'QR Elektron Chek (58mm / 80mm)',
    desc: 'Har bir chek pastida skanerlanadigan QR kod chiqadi — mijoz telefoni orqali tasdiqlangan elektron chekni darhol ko‘ra oladi.',
  },
  {
    icon: ShieldCheck,
    color: 'bg-rose-50 text-rose-600',
    title: '7 xil rol va Xavfsizlik',
    desc: 'Kassirga xarid narxi (tannarx) mutlaqo ko‘rsatilmaydi. Administrator, Menejer, Omborchi va Buxgalter huquqlari aniq ajratilgan.',
  },
];

const PLANS = [
  {
    name: 'START',
    price: '150 000',
    desc: 'Kichik do‘konlar va yakka tartibdagi tadbirkorlar uchun',
    popular: false,
    features: [
      '1 ta filial va 1 ta ombor',
      '1 ta xodim (kassir) + biznes egasi',
      '1 000 tagacha mahsulot turi',
      'POS kassa, kamera skaner va oflayn rejim',
      'QR elektron chek va etiketka chop etish',
    ],
  },
  {
    name: 'BUSINESS',
    price: '350 000',
    desc: 'Rivojlanayotgan do‘konlar va mini-marketlar uchun',
    popular: true,
    features: [
      '3 ta filial va 3 ta ombor',
      '5 tagacha xodim (kassir, menejer, omborchi)',
      '5 000 tagacha mahsulot turi',
      'Kengaytirilgan moliya, nasiya va CRM',
      'Excel import / eksport va batafsil hisobotlar',
    ],
  },
  {
    name: 'PRO',
    price: '750 000',
    desc: 'Tarmoq do‘konlari va yirik savdo markazlari uchun',
    popular: false,
    features: [
      '10 ta filial va 10 ta ombor',
      '20 tagacha xodim va to‘liq RBAC nazorati',
      '20 000 tagacha mahsulot turi',
      'Omborlararo ko‘chirish va inventarizatsiya',
      'Ustuvor texnik yordam',
    ],
  },
  {
    name: 'ENTERPRISE',
    price: '1 500 000',
    desc: 'Yirik korxonalar va ulgurji savdo tarmoqlari uchun',
    popular: false,
    features: [
      '100 ta filial va 50 ta ombor',
      '200 tagacha xodim',
      '100 000 tagacha mahsulot turi',
      'Individual integratsiya va sozlash',
      'Shaxsiy menejer qo‘llab-quvvatlovi',
    ],
  },
];

const FAQS = [
  {
    q: 'Dasturni telefonimda ham ishlatsam bo‘ladimi?',
    a: 'Ha! DokonPro ham kompyuterda, ham Android va iPhone telefonlarda ilova sifatida (PWA) to‘liq ishlaydi. Telefoningizdan foydani kuzatishingiz va hatto kamera bilan shtrix-kod skanerlab sotishingiz mumkin.',
  },
  {
    q: 'Do‘konda internet o‘chib qolsa savdo to‘xtaydimi?',
    a: 'Yo‘q. POS kassa avtomatik oflayn rejimga o‘tadi, sotuvlar qurilma xotirasida xavfsiz saqlanadi va internet qaytgach serverga avtomatik yuklanadi.',
  },
  {
    q: 'Alohida qimmat shtrix-kod skaner sotib olish shartmi?',
    a: 'Shart emas. Boshlanishiga oddiy telefon kamerangiz skaner vazifasini bajaradi. Istagan paytingizda oddiy USB yoki Bluetooth skaner ham ulab ishlata olasiz.',
  },
  {
    q: '14 kunlik sinov muddati haqiqatan bepulmi?',
    a: 'Ha, ro‘yxatdan o‘tish uchun karta ma’lumotlari talab qilinmaydi. 14 kun davomida barcha imkoniyatlarni bepul sinab ko‘rib, ma’qul kelsa tarif tanlaysiz.',
  },
];

export const LandingPage: React.FC = () => {
  const { isAuthenticated } = useAuthStore();

  // Installed phone/desktop PWA app should never show the marketing landing page
  const isStandaloneApp =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true);

  // Logged-in users go straight to dashboard
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  // Logged-out users inside installed PWA app go straight to login
  if (isStandaloneApp) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen bg-white text-gray-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-[#0d1b2a]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/icon-192.png"
              alt="DokonPro"
              className="w-9 h-9 rounded-xl bg-white object-contain p-0.5 shadow-md"
            />
            <div>
              <span className="font-black text-base tracking-wide text-white block leading-none">
                DOKONPRO
              </span>
              <span className="text-[10px] text-emerald-400 font-medium tracking-wider">
                dokonpro.uz
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-gray-300">
            <a href="#imkoniyatlar" className="hover:text-white transition-colors">
              Imkoniyatlar
            </a>
            <a href="#tariflar" className="hover:text-white transition-colors">
              Tariflar
            </a>
            <a href="#savollar" className="hover:text-white transition-colors">
              Savollar
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-gray-200 hover:text-white hover:bg-white/10 transition-colors"
            >
              Kirish
            </Link>
            <Link
              to="/register"
              className="px-3.5 sm:px-4 py-2 rounded-lg text-xs font-bold bg-[#10b981] hover:bg-[#059669] text-white shadow-sm transition-colors"
            >
              Bepul boshlash
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0d1b2a] via-[#152a45] to-[#1e3a5f] text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>14 kun bepul sinov • O‘rnatishsiz 2 daqiqada ishga tushadi</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-tight">
              Do‘koningiz kassasi, ombori va{' '}
              <span className="text-emerald-400">sof foydasi</span> — bitta tizimda
            </h1>

            <p className="text-sm sm:text-base text-gray-300 max-w-xl leading-relaxed">
              <strong>DokonPro</strong> — O‘zbekiston do‘konlari uchun yaratilgan zamonaviy POS kassa va ombor dasturi.
              Kompyuter, Android va iPhone’da ishlaydi, oflayn sotadi va har bir tiyingacha aniq hisob yuritadi.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#10b981] hover:bg-[#059669] text-white font-bold text-sm shadow-lg shadow-emerald-900/30 transition-all"
              >
                <span>14 kun bepul sinab ko‘rish</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm border border-white/15 transition-all"
              >
                <span>Hisobimga kirish</span>
              </Link>
            </div>

            <div className="max-w-sm">
              <PwaInstallButton variant="auth" />
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-300 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-emerald-400" />
                Telefon kamerasi — skaner
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5 text-emerald-400" />
                58/80mm chek va etiketka
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                Android + iPhone ilova
              </span>
            </div>
          </div>

          {/* Right Preview Mockup Card */}
          <div className="lg:col-span-5">
            <div className="bg-white/10 backdrop-blur-md border border-white/15 rounded-2xl p-4 sm:p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold text-white">Bugungi savdo ko‘rsatkichlari</span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                  ● Onlayn
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white/10 rounded-xl p-3 border border-white/10">
                  <p className="text-[11px] text-gray-300">Kunlik tushum</p>
                  <p className="text-lg font-black text-white mt-0.5">6 450 000</p>
                  <p className="text-[10px] text-emerald-400 font-semibold mt-0.5">+18% kechagidan</p>
                </div>
                <div className="bg-white/10 rounded-xl p-3 border border-white/10">
                  <p className="text-[11px] text-gray-300">Sof foyda</p>
                  <p className="text-lg font-black text-emerald-400 mt-0.5">1 480 000</p>
                  <p className="text-[10px] text-gray-300 mt-0.5">84 ta chek orqali</p>
                </div>
              </div>

              <div className="bg-white rounded-xl p-3.5 text-gray-900 space-y-2 shadow-inner">
                <div className="flex items-center justify-between text-xs font-bold border-b border-gray-100 pb-2">
                  <span className="text-gray-800">Oxirgi kassa cheki</span>
                  <span className="font-mono text-[11px] text-emerald-600">CHK-20261203-4821</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-gray-600">Coca-Cola 2L × 3 dona</span>
                  <span className="font-bold">66 000 UZS</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-gray-600">Choy Greenfield × 2 quti</span>
                  <span className="font-bold">54 000 UZS</span>
                </div>
                <div className="flex justify-between text-xs font-black pt-2 border-t border-dashed border-gray-200">
                  <span>JAMI TO‘LOV:</span>
                  <span className="text-emerald-600">120 000 UZS</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Store Types Strip */}
      <section className="bg-gray-50 border-b border-gray-200/80 py-5">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs font-semibold text-gray-500 mr-1">Mos keladigan do‘konlar:</span>
          {STORE_TYPES.map((type) => (
            <span
              key={type}
              className="px-3 py-1 rounded-full bg-white border border-gray-200 text-xs font-medium text-gray-700"
            >
              {type}
            </span>
          ))}
        </div>
      </section>

      {/* Features Grid */}
      <section id="imkoniyatlar" className="py-16 sm:py-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">
              Imkoniyatlar
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-gray-900 mt-1">
              Do‘koningizni daftar va Excel’dan xalos qiling
            </h2>
            <p className="text-sm text-gray-500 mt-2">
              Har bir funksiya O‘zbekiston savdo do‘konlarining real ehtiyojlari asosida ishlab chiqilgan.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="bg-white rounded-2xl p-6 border border-gray-200/80 shadow-xs hover:shadow-md hover:border-emerald-200 transition-all"
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center mb-4 ${f.color}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-gray-900">{f.title}</h3>
                  <p className="text-xs text-gray-600 mt-2 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section id="tariflar" className="py-16 sm:py-20 bg-gray-50 border-t border-b border-gray-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">
              Tarif rejalari
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-gray-900 mt-1">
              Hamyonbop va shaffof narxlar
            </h2>
            <p className="text-sm text-gray-500 mt-2">
              Barcha tariflarda dastlabki <strong>14 kun bepul sinov</strong> mavjud. Istalgan vaqt tarifni o‘zgartirish mumkin.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`rounded-2xl p-6 flex flex-col justify-between bg-white border transition-all ${
                  plan.popular
                    ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-lg relative'
                    : 'border-gray-200 shadow-xs'
                }`}
              >
                {plan.popular && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider">
                    Eng ommabop
                  </span>
                )}

                <div>
                  <h3 className="text-base font-black text-gray-900">{plan.name}</h3>
                  <p className="text-xs text-gray-500 mt-1 min-h-[32px]">{plan.desc}</p>

                  <div className="my-5 pb-4 border-b border-gray-100">
                    <span className="text-2xl font-black text-gray-900">{plan.price}</span>
                    <span className="text-xs text-gray-500 ml-1">UZS / oy</span>
                  </div>

                  <ul className="space-y-2.5 text-xs text-gray-700">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to="/register"
                  className={`mt-6 w-full py-2.5 px-4 rounded-xl text-xs font-bold text-center transition-colors ${
                    plan.popular
                      ? 'bg-[#10b981] hover:bg-[#059669] text-white'
                      : 'bg-gray-100 hover:bg-[#1e3a5f] text-gray-800 hover:text-white'
                  }`}
                >
                  Bepul boshlash
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="savollar" className="py-16 sm:py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600">
              Ko‘p so‘raladigan savollar
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-gray-900 mt-1">
              Sizni qiziqtirgan savollar
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="p-5 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-2"
              >
                <h3 className="text-sm font-bold text-gray-900 flex items-start gap-2">
                  <HelpCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{item.q}</span>
                </h3>
                <p className="text-xs text-gray-600 leading-relaxed pl-6">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-14 bg-[#1e3a5f] text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-5">
          <h2 className="text-2xl sm:text-3xl font-black">
            Bugunoq do‘koningizni tartibga keltiring
          </h2>
          <p className="text-sm text-gray-300 max-w-xl mx-auto">
            2 daqiqada ro‘yxatdan o‘ting, mahsulotlaringizni kiriting va telefon yoki kompyuteringizdan savdoni boshlang.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <Link
              to="/register"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#10b981] hover:bg-[#059669] text-white font-bold text-sm shadow-lg transition-colors"
            >
              <span>Ro‘yxatdan o‘tish (Bepul)</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm border border-white/15 transition-colors"
            >
              <span>Tizimga kirish</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0d1b2a] text-gray-400 py-8 border-t border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2">
            <img
              src="/icon-192.png"
              alt="DokonPro"
              className="w-7 h-7 rounded-lg bg-white object-contain p-0.5"
            />
            <span className="font-bold text-white">DokonPro</span>
            <span className="text-gray-500">• dokonpro.uz</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <a
              href="tel:+998871055905"
              className="text-emerald-400 hover:text-emerald-300 font-semibold transition-colors"
            >
              📞 +998 87 105 59 05
            </a>
            <a
              href="https://t.me/Jvhr_005"
              target="_blank"
              rel="noreferrer"
              className="text-sky-400 hover:text-sky-300 font-semibold transition-colors"
            >
              ✈️ Telegram (@Jvhr_005)
            </a>
            <Link to="/login" className="hover:text-white transition-colors">
              Kirish
            </Link>
            <Link to="/register" className="hover:text-white transition-colors">
              Ro‘yxatdan o‘tish
            </Link>
            <Link to="/forgot-password" className="hover:text-white transition-colors">
              Parolni tiklash
            </Link>
          </div>

          <p className="text-[11px] text-gray-500">
            &copy; {new Date().getFullYear()} DokonPro Uzbekistan. Barcha huquqlar himoyalangan.
          </p>
        </div>
      </footer>
    </div>
  );
};
