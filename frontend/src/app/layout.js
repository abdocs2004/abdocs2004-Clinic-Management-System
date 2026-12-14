'use client';
import './globals.css';
import { useEffect } from 'react';
import Navbar from './components/Navbar';
import { BRAND } from '../lib/brand';
import { useClinic } from '../lib/useClinic';

export default function RootLayout({ children }) {
  const clinic = useClinic();
  useEffect(() => { document.title = clinic.name; }, [clinic.name]);
  return (
    <html lang="ar" dir="rtl">
      <head>
        <title>{clinic.name}</title>
        <link rel="icon" href={BRAND.logo} />
      </head>
      <body>
        <Navbar />
        <main>{children}</main>
      </body>
    </html>
  );
}