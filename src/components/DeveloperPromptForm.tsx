import React, { useState } from 'react';
import {
  Building2,
  FolderKanban,
  Globe,
  GraduationCap,
  Layers,
  Loader2,
  MessageSquareHeart,
  Moon,
  Palette,
  Play,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Stethoscope,
  Sun,
  Trash2,
  TrendingUp,
  UtensilsCrossed,
  Wand2,
} from 'lucide-react';
import type { BuilderProject, BuilderPromptSpec, BuilderTargetType } from '../types';

interface DeveloperPromptFormProps {
  isBn: boolean;
  projects: Array<BuilderProject & { fileCount?: number }>;
  loadingProjects: boolean;
  generating: boolean;
  onStartGenerate: (spec: BuilderPromptSpec) => void;
  onOpenProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
}

const DESIGN_THEMES = [
  {
    value: 'Dark Executive (Obsidian Black & Emerald)',
    bn: 'ডার্ক প্রিমিয়াম (কালো ও এমারেল্ড)',
    en: 'Obsidian Dark & Emerald',
    accent: '#10A37F',
    icon: 'moon' as const,
  },
  {
    value: 'Light Premium (Clean White & Emerald)',
    bn: 'পরিচ্ছন্ন আধুনিক লাইট থিম',
    en: 'Clean Modern Light',
    accent: '#059669',
    icon: 'sun' as const,
  },
  {
    value: 'Vibrant Consumer (Modern Indigo & Coral)',
    bn: 'রঙিন ও আকর্ষণীয় থিম',
    en: 'Vibrant Modern',
    accent: '#6366F1',
    icon: 'palette' as const,
  },
  {
    value: 'Corporate Slate (Minimalist Navy & White)',
    bn: 'প্রফেশনাল বিজনেস থিম',
    en: 'Corporate Business',
    accent: '#2563EB',
    icon: 'building' as const,
  },
];

const ICON_COLORS = ['#10A37F', '#2563EB', '#7C3AED', '#DC2626', '#D97706'];

const QUICK_EXAMPLES: Array<{
  title: string;
  target: BuilderTargetType;
  appType: string;
  iconKey: 'shop' | 'social' | 'finance' | 'health' | 'food' | 'edu';
  accent: string;
  prompt: string;
}> = [
  {
    title: 'ই-কমার্স শপ ও অ্যাপ',
    target: 'both',
    appType: 'E-Commerce Store',
    iconKey: 'shop',
    accent: '#10A37F',
    prompt:
      'বাংলাদেশি ব্যবহারকারীদের জন্য একটি পূর্ণাঙ্গ অনলাইন শপিং ওয়েবসাইট ও Android অ্যাপ তৈরি করো। প্রতিটি পণ্যের বিস্তারিত কার্ড, ক্যাটাগরি ফিল্টার, লাইভ সার্চ, শপিং কার্ট, বিকাশ/নগদ/ক্যাশ-অন-ডেলিভারি চেকআউট, অর্ডার ট্র্যাকিং ও অ্যাকাউন্ট লগইন সিস্টেম একদম রিয়েলিস্টিক ভাবে থাকবে।',
  },
  {
    title: 'সোশ্যাল মিডিয়া ও চ্যাট',
    target: 'website',
    appType: 'Social Media Platform',
    iconKey: 'social',
    accent: '#EC4899',
    prompt:
      'একটি সম্পূর্ণ বাংলা সোশ্যাল মিডিয়া প্ল্যাটফর্ম তৈরি করো। সাইন-আপ, লগইন, নিজের প্রোফাইল আপডেট, ছবি-সহ পোস্ট তৈরি, লাইক, কমেন্ট, ফ্রেন্ড রিকোয়েস্ট ও ইনবক্স মেসেজিং সম্পূর্ণ বাস্তবসম্মতভাবে কাজ করবে এবং সব ডাটা সেভ হবে।',
  },
  {
    title: 'ট্রেডিং ও ফিন্যান্স পোর্টাল',
    target: 'website',
    appType: 'Trading & Finance Portal',
    iconKey: 'finance',
    accent: '#3B82F6',
    prompt:
      'একটি প্রিমিয়াম ডার্ক ট্রেডিং ও আয়-ব্যয়ের পোর্টাল তৈরি করো যেখানে লাইভ মার্কেট ওভারভিউ, পোর্টফোলিও চার্ট, বাই/সেল অর্ডার লগ, প্রফিট-লস হিসাব, সিকিউর লগইন ও সার্চ থাকবে।',
  },
  {
    title: 'ডাক্তার ও ক্লিনিক বুকিং',
    target: 'both',
    appType: 'Healthcare & Clinic Booking',
    iconKey: 'health',
    accent: '#06B6D4',
    prompt:
      'একটি সম্পূর্ণ হাসপাতাল ও ডাক্তার অ্যাপয়েন্টমেন্ট ওয়েবসাইট ও মোবাইল অ্যাপ তৈরি করো। বিশেষজ্ঞ ডাক্তার সার্চ, চেম্বারের সময়সূচি, অনলাইন সিরিয়াল বুকিং, রোগীর প্রেসক্রিপশন ও হিস্ট্রি এবং অ্যাডমিন ম্যানেজমেন্ট থাকবে।',
  },
  {
    title: 'রেস্টুরেন্ট ও ফুড অর্ডার',
    target: 'both',
    appType: 'Restaurant & Food Delivery',
    iconKey: 'food',
    accent: '#F59E0B',
    prompt:
      'একটি আধুনিক রেস্টুরেন্ট ও অনলাইন ফুড অর্ডারিং সিস্টেম তৈরি করো। মেনু ক্যাটাগরি, কার্ট ও ডিসকাউন্ট কুপন, ডেলিভারি ঠিকানা, লাইভ অর্ডার স্ট্যাটাস ও টেবিল রিজার্ভেশন সম্পূর্ণ কার্যকর থাকবে।',
  },
  {
    title: 'অনলাইন লার্নিং ও কোর্স',
    target: 'website',
    appType: 'EdTech & Course Academy',
    iconKey: 'edu',
    accent: '#8B5CF6',
    prompt:
      'একটি সম্পূর্ণ অনলাইন কোর্স ও লার্নিং প্ল্যাটফর্ম তৈরি করো। কোর্স ক্যাটালগ, মডিউল ও লেসন প্রোগ্রেস ট্র্যাকার, কুইজ পরীক্ষা, সার্টিফিকেট প্রিভিউ এবং স্টুডেন্ট ড্যাশবোর্ড থাকবে।',
  },
];

function renderExampleIcon(key: (typeof QUICK_EXAMPLES)[number]['iconKey'], accent: string) {
  const props = { className: 'h-4 w-4 shrink-0', style: { color: accent } };
  switch (key) {
    case 'shop':
      return <ShoppingBag {...props} />;
    case 'social':
      return <MessageSquareHeart {...props} />;
    case 'finance':
      return <TrendingUp {...props} />;
    case 'health':
      return <Stethoscope {...props} />;
    case 'food':
      return <UtensilsCrossed {...props} />;
    case 'edu':
      return <GraduationCap {...props} />;
  }
}

function renderThemeIcon(key: (typeof DESIGN_THEMES)[number]['icon'], accent: string) {
  const props = { className: 'h-3.5 w-3.5 shrink-0', style: { color: accent } };
  switch (key) {
    case 'moon':
      return <Moon {...props} />;
    case 'sun':
      return <Sun {...props} />;
    case 'palette':
      return <Palette {...props} />;
    case 'building':
      return <Building2 {...props} />;
  }
}

function renderProjectTypeBadgeIcon(targetType: string) {
  if (targetType === 'android') {
    return <Smartphone className="h-4 w-4 text-[#34D399]" />;
  }
  if (targetType === 'both') {
    return <Layers className="h-4 w-4 text-[#34D399]" />;
  }
  return <Globe className="h-4 w-4 text-[#34D399]" />;
}

export const DeveloperPromptForm: React.FC<DeveloperPromptFormProps> = ({
  isBn,
  projects,
  loadingProjects,
  generating,
  onStartGenerate,
  onOpenProject,
  onDeleteProject,
}) => {
  const [projectFilter, setProjectFilter] = useState<'all' | BuilderTargetType>('all');
  const [projectSearch, setProjectSearch] = useState('');

  const [spec, setSpec] = useState<BuilderPromptSpec>({
    projectName: '',
    targetType: 'website',
    description: '',
    appType: 'Custom Unlimited App',
    designTheme: 'Dark Executive (Obsidian Black & Emerald)',
    features: 'Login & Registration, Search & Filters, Database Sync, Full Interactive UI',
    authRequired: true,
    databaseRequirement: 'SQLite + Live Data Sync',
    backendRequirement: 'Node.js Express REST API',
    apiIntegration: 'REST JSON API',
    additionalInstructions: '',
    androidAppName: '',
    androidPackageName: 'com.mafiaai.myapp',
    androidFramework: 'flutter',
    androidIconColor: '#10A37F',
    androidIconSymbol: 'MA',
  });

  const applyExample = (ex: (typeof QUICK_EXAMPLES)[number]) => {
    setSpec((prev) => ({
      ...prev,
      projectName: prev.projectName || ex.title,
      targetType: ex.target,
      appType: ex.appType,
      description: ex.prompt,
      androidAppName: prev.androidAppName || ex.title,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!spec.description.trim()) return;
    onStartGenerate({ ...spec, quickMode: false });
  };

  const filteredProjects = projects.filter((p) => {
    if (projectFilter !== 'all' && p.targetType !== projectFilter) return false;
    if (projectSearch.trim()) {
      const q = projectSearch.toLowerCase();
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.appType.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-4 py-6 pb-24 sm:px-6 lg:px-8">
      {/* Header with Bespoke Vector Logo Badge */}
      <div className="flex flex-col gap-3 border-b border-[#1C212C] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#10A37F]">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path
                d="M12 2L20 6V12.5C20 17.5 16.5 21 12 22C7.5 21 4 17.5 4 12.5V6L12 2Z"
                fill="#10A37F"
                fillOpacity="0.18"
                stroke="#10A37F"
                strokeWidth="1.8"
              />
              <path d="M8.5 15V9.5L12 13L15.5 9.5V15" stroke="#34D399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Mafia AI · Full-System Website & App Studio</span>
          </div>
          <h1 className="font-display mt-1 text-2xl font-bold tracking-tight text-slate-100 sm:text-3xl">
            {isBn ? 'যেকোনো ওয়েবসাইট ও অ্যাপ সম্পূর্ণ সেটআপ করুন' : 'Unlimited AI Website & App Builder'}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
            {isBn
              ? 'শুধু আপনার আইডিয়া লিখুন — ডাটাবেস, API, রিয়েল লোগো-আইকন ও প্রতিটি ফাইলের সিস্টেম ১০০% স্বয়ংক্রিয়ভাবে যুক্ত হবে এবং শেষে সরাসরি রান করে দেখতে পারবেন।'
              : 'Describe any website or Android app — every database, API, custom SVG logo, and file module builds cleanly, ready to launch and run directly.'}
          </p>
        </div>
      </div>

      {/* Main Dark Coding Prompt Card */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#1C212C] bg-[#0B0D12] p-5 shadow-xl sm:p-7"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="md:col-span-6">
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              {isBn ? 'কী তৈরি করতে চান?' : 'Target Platform'}
            </label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#1C212C] bg-[#050608] p-1">
              {(
                [
                  { id: 'website', label: isBn ? 'ওয়েবসাইট' : 'Website', icon: <Globe className="h-3.5 w-3.5 text-[#34D399]" /> },
                  { id: 'android', label: isBn ? 'অ্যান্ড্রয়েড অ্যাপ' : 'Android App', icon: <Smartphone className="h-3.5 w-3.5 text-[#34D399]" /> },
                  { id: 'both', label: isBn ? 'উভয়ই' : 'Web + App', icon: <Layers className="h-3.5 w-3.5 text-[#34D399]" /> },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSpec((p) => ({ ...p, targetType: opt.id }))}
                  className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold whitespace-nowrap transition ${
                    spec.targetType === opt.id
                      ? 'bg-[#161B26] text-white ring-1 ring-[#10A37F]/60'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-6">
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              {isBn ? 'প্রজেক্টের নাম (ঐচ্ছিক)' : 'Project Name (Optional)'}
            </label>
            <input
              type="text"
              value={spec.projectName}
              onChange={(e) => setSpec((p) => ({ ...p, projectName: e.target.value, androidAppName: e.target.value }))}
              placeholder={isBn ? 'যেমন: আমার বাংলা শপ / স্মার্ট ট্রেডার' : 'e.g. Bangla Shop / Smart App'}
              className="h-[44px] w-full rounded-xl border border-[#1C212C] bg-[#050608] px-3.5 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-[#10A37F]"
            />
          </div>
        </div>

        {/* Unlimited Prompt Box */}
        <div className="mt-5">
          <label className="mb-1.5 block text-xs font-semibold text-slate-300">
            {isBn
              ? 'আপনার আইডিয়া বা চাহিদা লিখুন — AI সব সিস্টেম ও ডিজাইন সম্পূর্ণ করে দেবে *'
              : 'Describe your idea, features, screens, and workflows *'}
          </label>
          <textarea
            rows={5}
            required
            value={spec.description}
            onChange={(e) => setSpec((p) => ({ ...p, description: e.target.value }))}
            placeholder={
              isBn
                ? 'ছোট এক লাইনের আইডিয়া কিংবা বিস্তারিত বিবরণ যা-ই লিখুন না কেন — লোগো, আইকন, ডাটাবেস, লগইন, ফর্ম ও সব সিস্টেম ধাপে ধাপে যুক্ত করে সম্পূর্ণ ওয়েবসাইট বা অ্যাপ তৈরি হবে।'
                : 'Describe your website or app idea — Mafia AI builds the database, backend API, SVG brand logo, icons, and full interactive workflows automatically...'
            }
            className="w-full rounded-xl border border-[#1C212C] bg-[#050608] p-3.5 text-sm leading-relaxed text-slate-100 placeholder-slate-500 outline-none transition focus:border-[#10A37F]"
          />
        </div>

        {/* Rich Starter Options with Real Vector Icons */}
        <div className="mt-4">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-[#10A37F]" />
            <span>{isBn ? 'রেডিমেড প্রফেশনাল আইডিয়া (যেকোনোটি বেছে নিন):' : 'Quick Professional Blueprints:'}</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex.title}
                type="button"
                onClick={() => applyExample(ex)}
                className="flex items-center gap-2.5 rounded-xl border border-[#1C212C] bg-[#11141D] px-3 py-2.5 text-left transition hover:border-[#10A37F]/70 hover:bg-[#151926]"
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10"
                  style={{ backgroundColor: `${ex.accent}18` }}
                >
                  {renderExampleIcon(ex.iconKey, ex.accent)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-slate-100">{ex.title}</div>
                  <div className="truncate text-[10px] text-slate-400">{ex.appType}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Essential Preferences with Vector Icons */}
        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#1C212C] pt-5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              {isBn ? 'তৈরি হওয়া সাইটের ডিজাইন থিম' : 'Generated Site Theme'}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {DESIGN_THEMES.map((t) => {
                const selected = spec.designTheme === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setSpec((p) => ({ ...p, designTheme: t.value }))}
                    className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left text-[11px] font-semibold transition ${
                      selected
                        ? 'border-[#10A37F] bg-[#161B26] text-white'
                        : 'border-[#1C212C] bg-[#050608] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {renderThemeIcon(t.icon, t.accent)}
                    <span className="truncate">{isBn ? t.bn : t.en}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              {isBn ? 'লগইন ও অ্যাকাউন্ট সিস্টেম' : 'Login & Accounts'}
            </label>
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#1C212C] bg-[#050608] p-1">
              <button
                type="button"
                onClick={() => setSpec((p) => ({ ...p, authRequired: true }))}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition ${
                  spec.authRequired ? 'bg-[#161B26] text-white ring-1 ring-[#10A37F]/50' : 'text-slate-400'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#34D399]" />
                <span>{isBn ? 'থাকবে' : 'Include'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSpec((p) => ({ ...p, authRequired: false }))}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition ${
                  !spec.authRequired ? 'bg-[#161B26] text-white ring-1 ring-[#10A37F]/50' : 'text-slate-400'
                }`}
              >
                <Globe className="h-3.5 w-3.5 text-slate-400" />
                <span>{isBn ? 'দরকার নেই' : 'Public'}</span>
              </button>
            </div>
          </div>

          {spec.targetType !== 'website' && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                {isBn ? 'রিয়েল অ্যাপ লোগো আইকন ও রং' : 'Real App Vector Icon & Color'}
              </label>
              <div className="flex h-[42px] items-center gap-2">
                <div
                  className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold text-white shadow-sm ring-1 ring-white/20 overflow-hidden"
                  style={{
                    background: `linear-gradient(135deg, ${spec.androidIconColor} 0%, #090D16 100%)`,
                  }}
                >
                  <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full opacity-35" fill="none">
                    <path d="M20 5L32 10.5V20C32 27.5 26.8 32.8 20 35C13.2 32.8 8 27.5 8 20V10.5L20 5Z" stroke="#FFFFFF" strokeWidth="1.6" />
                  </svg>
                  <span className="relative font-mono tracking-tight">{spec.androidIconSymbol || 'MA'}</span>
                </div>
                <input
                  type="text"
                  maxLength={2}
                  value={spec.androidIconSymbol}
                  onChange={(e) => setSpec((p) => ({ ...p, androidIconSymbol: e.target.value.toUpperCase() }))}
                  className="w-12 rounded-lg border border-[#1C212C] bg-[#050608] px-2 py-1.5 text-center font-mono text-xs font-bold uppercase text-white"
                  aria-label="App icon symbol"
                />
                <div className="flex items-center gap-1.5">
                  {ICON_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSpec((p) => ({ ...p, androidIconColor: c }))}
                      className={`h-5 w-5 rounded-full border ${
                        spec.androidIconColor === c ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Submit */}
        <div className="mt-6 flex flex-col items-stretch justify-between gap-3 border-t border-[#1C212C] pt-5 sm:flex-row sm:items-center">
          <p className="text-xs text-slate-400">
            {isBn
              ? 'প্রতিটি ফাইল ও সিস্টেম ধাপে ধাপে সেটআপ হবে — শেষে ১ ক্লিকে রান করে দেখতে পারবেন।'
              : 'Every file & system builds step-by-step cleanly — launch and run in 1 click on completion.'}
          </p>
          <button
            type="submit"
            disabled={generating || !spec.description.trim()}
            className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#10A37F] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0D8A6B] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{isBn ? 'সিস্টেম তৈরি হচ্ছে...' : 'Building Systems...'}</span>
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                <span>{isBn ? 'সম্পূর্ণ তৈরি করুন ও রান করুন' : 'Build & Launch Now'}</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Saved User Projects */}
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-[#10A37F]" />
            <h2 className="font-display text-lg font-bold text-slate-100">
              {isBn ? 'আপনার তৈরি ওয়েবসাইট ও অ্যাপ' : 'Your Websites & Apps'}
            </h2>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              ({filteredProjects.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={projectSearch}
                onChange={(e) => setProjectSearch(e.target.value)}
                placeholder={isBn ? 'খুঁজুন...' : 'Search...'}
                className="w-40 rounded-xl border border-[#1C212C] bg-[#0B0D12] py-2 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-[#10A37F] sm:w-52"
              />
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-[#1C212C] bg-[#0B0D12] p-1">
              {(
                [
                  { id: 'all', label: isBn ? 'সব' : 'All' },
                  { id: 'website', label: isBn ? 'ওয়েবসাইট' : 'Website' },
                  { id: 'android', label: isBn ? 'অ্যাপ' : 'App' },
                  { id: 'both', label: isBn ? 'উভয়' : 'Both' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProjectFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap ${
                    projectFilter === tab.id ? 'bg-[#161B26] text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loadingProjects ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-36 animate-pulse rounded-2xl border border-[#1C212C] bg-[#0B0D12] p-5" />
            ))}
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#242B38] bg-[#0B0D12] p-10 text-center">
            <Layers className="mx-auto h-8 w-8 text-slate-500" />
            <h3 className="mt-3 text-sm font-semibold text-slate-200">
              {isBn ? 'এখনো কোনো প্রজেক্ট তৈরি হয়নি' : 'No projects yet'}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              {isBn
                ? 'উপরের বক্সে আপনার চাহিদা লিখে প্রথম ওয়েবসাইট বা অ্যাপ তৈরি করুন।'
                : 'Describe your idea above to generate and run your first website or app.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((proj) => (
              <div
                key={proj.id}
                className="group flex flex-col justify-between rounded-2xl border border-[#1C212C] bg-[#0B0D12] p-5 transition hover:border-[#2C3545]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
                      className="flex min-w-0 items-center gap-2.5 text-left"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#10A37F]/30 bg-[#10A37F]/10">
                        {renderProjectTypeBadgeIcon(proj.targetType)}
                      </span>
                      <h3 className="font-display truncate text-base font-bold text-slate-100 group-hover:text-[#10A37F]">
                        {proj.name}
                      </h3>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(proj.id)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-red-950/60 hover:text-red-400"
                      title={isBn ? 'প্রজেক্ট মুছুন' : 'Delete project'}
                      aria-label="Delete project"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                    <span className="font-medium text-slate-300">
                      {proj.targetType === 'both'
                        ? isBn
                          ? 'ওয়েবসাইট + অ্যাপ'
                          : 'Website + App'
                        : proj.targetType === 'android'
                          ? isBn
                            ? 'অ্যান্ড্রয়েড অ্যাপ'
                            : 'Android App'
                          : isBn
                            ? 'ওয়েবসাইট'
                            : 'Website'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">v{proj.currentVersion}</span>
                    {proj.publishStatus === 'published' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#10A37F]">Live</span>
                      </>
                    )}
                  </div>

                  <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
                    {proj.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#1C212C] pt-3">
                  <span className="text-[11px] text-slate-500">
                    {new Date(proj.updatedAt).toLocaleDateString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenProject(proj.id)}
                    className="flex items-center gap-1.5 rounded-lg bg-[#161B26] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#10A37F]"
                  >
                    <Play className="h-3 w-3" />
                    <span>{isBn ? 'চালান ও দেখুন' : 'Open & Run'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
