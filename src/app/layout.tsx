import type { Metadata } from 'next';
import { AuthProvider } from '@/context/AuthContext';
import { SiteVisitTracker } from '@/components/SiteVisitTracker';
import './globals.css';

export const metadata: Metadata = {
  title: 'SutHACCP IoT — Sut korxonalari uchun HACCP va IoT monitoring platformasi',
  description:
    'Sut va sut mahsulotlari ishlab chiqaruvchi korxonalarda HACCP tamoyillari va IoT sensorlari asosida oziq-ovqat xavfsizligini boshqarish platformasi.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="uz">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <AuthProvider>
          <SiteVisitTracker />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
