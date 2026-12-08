'use client';

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Building2,
  Lock,
  Mail,
  Globe,
  Coins,
  CheckCircle2,
  ArrowLeft,
  Briefcase,
  HelpCircle,
  Languages,
  Sun,
  Moon,
  Bell,
  Check,
  Sparkles,
  ShieldCheck,
  Smartphone,
  Download,
} from 'lucide-react';
import { Button } from '@/components/ui/primitives';
import type { ClientDemoProfile } from '../../shared/clientDemoData';
import { usePortalLanguage } from '../../shared/portalLanguage';
import { t3 } from '../clientPageUtils';
import { readClientCapabilities, saveClientCapabilities, readPortalItems } from '../../shared/portalSync';
import safeStorage from '@/lib/safeStorage';

interface ClientSettingsViewProps {
  activeClient: ClientDemoProfile;
  activeClientEmail: string;
  advisorFirm?: string;
  advisorId?: string;
  onBack?: () => void;
  onOpenHelp?: () => void;
  darkMode?: boolean;
  onToggleTheme?: () => void;
  onLanguageChange?: (lang: 'en' | 'de' | 'ar') => void;
}

export default function ClientSettingsView({
  activeClient,
  activeClientEmail,
  advisorFirm = '',
  advisorId = '',
  onBack,
  onOpenHelp,
  darkMode,
  onToggleTheme,
  onLanguageChange,
}: ClientSettingsViewProps) {
  const { language, setLanguage } = usePortalLanguage();

  const clientKey = activeClient.id || activeClientEmail;
  const [caps, setCaps] = useState(() => readClientCapabilities(clientKey, { companyName: activeClient.company || activeClient.name }));
  const [twoFaEnabled, setTwoFaEnabled] = useState(true);
  const [dataExported, setDataExported] = useState(false);

  const handleRoleSwitch = (nextRole: 'owner' | 'accounting') => {
    const updated = saveClientCapabilities(clientKey, { userRole: nextRole });
    setCaps(updated);
  };

  const handleDownloadMyData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: {
        company: caps.companyName,
        clientNo: caps.kd,
        role: caps.userRole,
        advisor: caps.advisorName,
      },
      items: readPortalItems(clientKey, false),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fintax_client_${caps.kd}_data.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDataExported(true);
    setTimeout(() => setDataExported(false), 3000);
  };

  // Internal theme toggle fallback if not provided via props
  const [localTheme, setLocalTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      const saved = safeStorage.getItem('fintax-client-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return darkMode ? 'dark' : 'light';
  });

  const isDark = darkMode !== undefined ? darkMode : localTheme === 'dark';

  const handleThemeChange = (mode: 'light' | 'dark') => {
    setLocalTheme(mode);
    safeStorage.setItem('fintax-client-theme', mode);
    if (onToggleTheme && ((mode === 'dark' && !darkMode) || (mode === 'light' && darkMode))) {
      onToggleTheme();
    }
  };

  const handleSelectLanguage = (newLang: 'en' | 'de' | 'ar') => {
    setLanguage(newLang);
    if (onLanguageChange) {
      onLanguageChange(newLang);
    }
  };

  // User notification preferences (interactive toggles)
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [statusUpdatesEnabled, setStatusUpdatesEnabled] = useState(true);

  const clientCompanyName = activeClient.company || activeClient.name || 'Client workspace';
  const effectiveAdvisorFirm = advisorFirm || activeClient.advisorFirm || 'Not provided';
  const effectiveAdvisorId = advisorId || activeClient.advisorId || 'Not provided';
  const effectiveCountry = activeClient.country || 'Not provided';
  const effectiveCurrency = activeClient.currency || 'Not provided';

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-4 max-w-4xl mx-auto"
    >
      {/* 1. Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="flex size-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition shrink-0"
              title={t3(language, 'Back to Dashboard', 'Zurück zur Übersicht', 'العودة إلى لوحة التحكم')}
            >
              <ArrowLeft className="size-4" />
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                {t3(language, 'Account Settings', 'Konto-Einstellungen', 'إعدادات الحساب')}
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200/80">
                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {t3(language, 'Active Account', 'Aktives Konto', 'حساب نشط')}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {t3(
                language,
                'Company details & workspace preferences',
                'Unternehmensdaten & Arbeitsbereich-Einstellungen',
                'بيانات الشركة وتفضيلات مساحة العمل'
              )}
            </p>
          </div>
        </div>

        {onBack && (
          <Button
            variant="outline"
            size="sm"
            onClick={onBack}
            className="rounded-xl text-xs font-semibold self-start sm:self-auto hidden sm:flex"
            icon={<ArrowLeft className="size-3.5" />}
          >
            {t3(language, 'Dashboard', 'Übersicht', 'لوحة التحكم')}
          </Button>
        )}
      </div>

      {/* 2. Company Profile Details (Clean, Efficient, User-Friendly) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
        {/* Profile Card Header */}
        <div className="flex items-center gap-3.5 border-b border-slate-100 pb-4">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#0B7F99] text-white font-black text-base shadow-xs">
            {clientCompanyName.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-slate-900 truncate">
              {clientCompanyName}
            </h3>
            <p className="text-xs text-slate-500 truncate font-medium">
              {activeClient.email || activeClientEmail}
            </p>
            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200/80">
                Advisor ID: {effectiveAdvisorId}
              </span>
              <span className="text-[11px] text-slate-400 font-medium">
                {effectiveCountry}
              </span>
            </div>
          </div>
        </div>

        {/* 4 Essential Account Detail Tiles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Building2 className="size-3.5 text-[#0B7F99]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {t3(language, 'Company', 'Unternehmen', 'الشركة')}
              </span>
            </div>
            <p className="text-xs font-bold text-slate-900 truncate">
              {clientCompanyName}
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Mail className="size-3.5 text-[#0B7F99]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {t3(language, 'Email', 'E-Mail', 'البريد الإلكتروني')}
              </span>
            </div>
            <p className="text-xs font-bold text-slate-900 truncate">
              {activeClient.email || activeClientEmail}
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Globe className="size-3.5 text-[#0B7F99]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {t3(language, 'Country', 'Land', 'الدولة')}
              </span>
            </div>
            <p className="text-xs font-bold text-slate-900 truncate">
              {effectiveCountry}
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Coins className="size-3.5 text-[#0B7F99]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {t3(language, 'Currency', 'Währung', 'العملة')}
              </span>
            </div>
            <p className="text-xs font-bold text-slate-900 truncate">
              {effectiveCurrency}
            </p>
          </div>
        </div>

        {/* Read-only verification notice */}
        <div className="flex items-center gap-2 text-slate-500 text-[11px] pt-1">
          <Lock className="size-3 text-slate-400 shrink-0" />
          <span>
            {t3(
              language,
              'Company details are verified by your tax advisor. To request updates, please contact your advisor.',
              'Unternehmensdaten werden von Ihrem Steuerberater geprüft. Für Änderungen wenden Sie sich bitte an Ihren Berater.',
              'تتم مراجعة وتوثيق بيانات الشركة من قبل مستشاركم الضريبي. لطلب أي تعديلات، يرجى التواصل مع مستشاركم.'
            )}
          </span>
        </div>
      </div>

      {/* 3. User Preferences (Interactive, Functional & User-Friendly) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <Sparkles className="size-4 text-[#0B7F99]" />
          <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-800">
            {t3(language, 'Workspace Preferences', 'Arbeitsbereich-Einstellungen', 'تفضيلات مساحة العمل')}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Language Selection */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <Languages className="size-4 text-[#0B7F99]" />
              <label className="text-xs font-bold text-slate-800">
                {t3(language, 'Display Language', 'Sprache', 'لغة العرض')}
              </label>
            </div>
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {[
                { code: 'en' as const, label: 'English' },
                { code: 'de' as const, label: 'Deutsch' },
                { code: 'ar' as const, label: 'العربية' },
              ].map((item) => {
                const isSelected = language === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => handleSelectLanguage(item.code)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 text-xs font-bold transition shadow-2xs touch-manipulation cursor-pointer active:scale-95 ${
                      isSelected
                        ? 'bg-[#0B7F99] text-white shadow-xs'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {isSelected && <Check className="size-3" />}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Theme Mode */}
          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              {isDark ? <Moon className="size-4 text-[#0B7F99]" /> : <Sun className="size-4 text-amber-500" />}
              <label className="text-xs font-bold text-slate-800">
                {t3(language, 'Appearance', 'Erscheinungsbild', 'المظهر')}
              </label>
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => handleThemeChange('light')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold transition shadow-2xs touch-manipulation cursor-pointer active:scale-95 ${
                  !isDark
                    ? 'bg-[#0B7F99] text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Sun className="size-3.5" />
                <span>{t3(language, 'Light Mode', 'Hell', 'فاتح')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleThemeChange('dark')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-3 text-xs font-bold transition shadow-2xs touch-manipulation cursor-pointer active:scale-95 ${
                  isDark
                    ? 'bg-[#0B7F99] text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Moon className="size-3.5" />
                <span>{t3(language, 'Dark Mode', 'Dunkel', 'داكن')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Notifications (Simple, clean switches) */}
        <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="size-4 text-[#0B7F99]" />
            <label className="text-xs font-bold text-slate-800">
              {t3(language, 'Email Notifications', 'E-Mail-Benachrichtigungen', 'إشعارات البريد')}
            </label>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  {t3(language, 'Monthly filing reminders', 'Monatliche Abgabeerinnerungen', 'تذكيرات التقديم الشهرية')}
                </p>
                <p className="text-[11px] text-slate-500">
                  {t3(
                    language,
                    'Receive deadline alerts before monthly tax and VAT submissions.',
                    'Erinnerungen vor monatlichen Steuer- und USt-Fristen erhalten.',
                    'تلقي تنبيهات بالمواعيد قبل إقرارات الضرائب الشهرية.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRemindersEnabled(!remindersEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                  remindersEnabled ? 'bg-[#0B7F99]' : 'bg-slate-200'
                }`}
                role="switch"
                aria-checked={remindersEnabled}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                    remindersEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="border-t border-slate-200/60 pt-2 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  {t3(language, 'Document review updates', 'Status-Updates zu Belegen', 'تحديثات مراجعة المستندات')}
                </p>
                <p className="text-[11px] text-slate-500">
                  {t3(
                    language,
                    'Get notified when your advisor reviews or approves uploaded invoices.',
                    'Benachrichtigt werden, wenn der Berater Belege prüft oder freigibt.',
                    'إشعار عند مراجعة المستشار للمستندات المرفوعة أو اعتمادها.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStatusUpdatesEnabled(!statusUpdatesEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                  statusUpdatesEnabled ? 'bg-[#0B7F99]' : 'bg-slate-200'
                }`}
                role="switch"
                aria-checked={statusUpdatesEnabled}
              >
                <span
                  className={`pointer-events-none inline-block size-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                    statusUpdatesEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Security, Access Role & Data Export */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-[#0E7A5A]" />
            <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-800">
              {t3(language, 'Security, Role & Data Export', 'Sicherheit, Rolle & Datenexport', 'الأمان والدور وتصدير البيانات')}
            </h3>
          </div>
          <span className="rounded-full bg-[#E4F4EE] px-2.5 py-0.5 text-[11px] font-bold text-[#0A6B4D]">
            2FA {twoFaEnabled ? t3(language, 'Enabled', 'Aktiviert', 'مفعل') : t3(language, 'Off', 'Aus', 'معطل')}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 space-y-2">
            <p className="text-xs font-bold text-slate-800">
              {t3(language, 'Portal access role', 'Portal-Berechtigung', 'صلاحية الحساب')}
            </p>
            <p className="text-[11px] text-slate-500">
              {t3(
                language,
                'Owner sees all areas including Company details & Payslips. Accounting hides sensitive HR payslips & Company details.',
                'Geschäftsführung sieht alle Bereiche inkl. Stammdaten & Lohnabrechnungen. Buchhaltung blendet sensible Lohndaten aus.',
                'المالك يرى جميع الأقسام. المحاسبة تخفي قسائم الرواتب وبيانات الشركة الحساسة.',
              )}
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              {(['owner', 'accounting'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleRoleSwitch(r)}
                  className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    caps.userRole === r
                      ? 'border-[#0E7A5A] bg-[#E4F4EE] text-[#0A6B4D]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {r === 'owner' ? t3(language, 'Owner (Full)', 'Inhaber (Voll)', 'المالك (كامل)') : t3(language, 'Accounting', 'Buchhaltung', 'المحاسبة')}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Smartphone className="size-4 text-[#0E7A5A]" />
                <span>{t3(language, 'Two-factor authentication & devices', '2-Faktor-Schutz & Geräte', 'التحقق بخطوتين والأجهزة')}</span>
              </div>
              <button
                type="button"
                onClick={() => setTwoFaEnabled((v) => !v)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                  twoFaEnabled ? 'bg-[#E4F4EE] text-[#0A6B4D]' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {twoFaEnabled ? '2FA ON' : '2FA OFF'}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              {t3(language, 'Active session: This browser · Encrypted token session', 'Aktive Sitzung: Dieser Browser · Geschützt', 'الجلسة النشطة: هذا المتصفح')}
            </p>
            <button
              type="button"
              onClick={handleDownloadMyData}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#0E7A5A] bg-white px-3 py-1.5 text-xs font-bold text-[#0E7A5A] hover:bg-[#E4F4EE] transition"
            >
              <Download className="size-3.5" />
              <span>{dataExported ? t3(language, 'Exported!', 'Exportiert!', 'تم التصدير!') : t3(language, 'Download my data (JSON)', 'Meine Daten herunterladen', 'تنزيل بياناتي')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* 5. Designated Tax Advisor & Support Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 border border-amber-200/80 text-amber-700 shadow-2xs">
            <Briefcase className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                {effectiveAdvisorFirm}
              </h4>
              <span className="rounded bg-amber-100/70 text-amber-900 px-1.5 py-0.2 text-[10px] font-bold">
                Advisor #{effectiveAdvisorId}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              {t3(
                language,
                'Your tax filings, accounting reviews, and document approvals are handled by your assigned advisor.',
                'Ihre Steueranmeldungen, Buchhaltungsprüfungen und Belegfreigaben werden von Ihrem Berater betreut.',
                'تتم معالجة إقراراتكم الضريبية ومراجعة الحسابات واعتماد المستندات بواسطة مستشاركم المعتمد.'
              )}
            </p>
          </div>
        </div>

        {onOpenHelp && (
          <Button
            variant="primary"
            size="sm"
            onClick={onOpenHelp}
            className="bg-[#0B7F99] hover:bg-[#096A80] text-white rounded-xl text-xs font-bold shrink-0 self-start sm:self-auto shadow-2xs"
            icon={<HelpCircle className="size-3.5" />}
          >
            {t3(language, 'Help & Support', 'Hilfe & Support', 'المساعدة والدعم')}
          </Button>
        )}
      </div>
    </motion.div>
  );
}
