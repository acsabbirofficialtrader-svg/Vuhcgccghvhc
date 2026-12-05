import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Film,
  Languages,
  Loader2,
  Lock,
  Mail,
  MessageSquareText,
  Mic,
  ShieldCheck,
  User,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { signInWithGoogle } from '../lib/googleAuth';
import { getHonorificOptionLabels } from '../lib/honorific';
import type { ChatMessage, HonorificStyle, PublicUser, UserGender, UserSettings } from '../types';
import { BrandLogo } from './BrandLogo';
import { MarkdownMessage } from './MarkdownMessage';
import { PWAInstallButton } from './PWAControls';

interface AuthScreenProps {
  onAuthenticated: (
    user: PublicUser,
    settings: UserSettings,
    sessionId: string | null,
    token?: string
  ) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [lang, setLang] = useState<'bn' | 'en'>('bn');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [userGender, setUserGender] = useState<UserGender>('auto');
  const [honorificStyle, setHonorificStyle] = useState<HonorificStyle>('friendly');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const isBn = lang === 'bn';
  const honorificLabels = getHonorificOptionLabels(userGender, isBn);

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const data = await signInWithGoogle();
      onAuthenticated(data.user, data.settings, data.sessionId, data.token);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('popup-closed-by-user')) {
        setError(
          isBn
            ? 'Google সাইন-ইন পপআপ বন্ধ করা হয়েছে। আবার চেষ্টা করুন।'
            : 'Google sign-in popup was closed. Please try again.'
        );
      } else if (raw.includes('popup-blocked')) {
        setError(
          isBn
            ? 'ব্রাউজার পপআপ ব্লক করেছে। পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।'
            : 'Popup blocked by browser. Please allow popups and try again.'
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : isBn
              ? 'Google দিয়ে সাইন ইন করা যায়নি।'
              : 'Unable to sign in with Google.'
        );
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? { email, password }
          : { name, email, password, userGender, honorificStyle };
      const data = await apiFetch<{
        user: PublicUser;
        settings: UserSettings;
        sessionId: string;
        token?: string;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthenticated(data.user, data.settings, data.sessionId, data.token);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isBn
            ? 'অ্যাকাউন্ট যাচাই করতে সমস্যা হয়েছে।'
            : 'Authentication failed.'
      );
    } finally {
      setLoading(false);
    }
  };

  const capabilities = isBn
    ? [
        { icon: MessageSquareText, label: 'সহজ বাংলা ও ইংরেজি চ্যাট' },
        { icon: Mic, label: 'স্পষ্ট লাইভ ভয়েস কল' },
        { icon: Film, label: 'ইমেজ ও ভিডিও স্টুডিও' },
        { icon: ShieldCheck, label: 'সুরক্ষিত অ্যাকাউন্ট সিঙ্ক' },
      ]
    : [
        { icon: MessageSquareText, label: 'Natural Bengali & English Chat' },
        { icon: Mic, label: 'Clear Live Voice Call' },
        { icon: Film, label: 'Image & Video Studio' },
        { icon: ShieldCheck, label: 'Protected Account Sync' },
      ];

  return (
    <div className="relative flex min-h-dvh flex-col bg-[#0D0D0D] text-[#ECECEC]">
      {/* Top Bar */}
      <header className="flex items-center justify-between px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <BrandLogo size={30} className="ring-1 ring-white/15" />
          <span className="font-display text-sm font-semibold tracking-tight text-white">
            Mafia AI
          </span>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton isBn={isBn} compact />
          <button
            type="button"
            onClick={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-[#161616] px-3 text-xs font-medium text-neutral-200 transition hover:bg-white/8"
          >
            <Languages className="h-3.5 w-3.5 text-[#10A37F]" />
            <span>{isBn ? 'English' : 'বাংলা'}</span>
          </button>
        </div>
      </header>

      {/* Main Centered Auth Card */}
      <div className="flex flex-1 flex-col items-center justify-center px-4 py-6">
        <div className="w-full max-w-[420px] rounded-3xl border border-white/10 bg-[#151515] p-6 shadow-2xl sm:p-7">
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-4 rounded-full p-1 ring-2 ring-[#10A37F]/45 shadow-[0_0_28px_rgba(16,163,127,0.22)]">
              <BrandLogo size={58} />
            </div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-white sm:text-2xl">
              {mode === 'login'
                ? isBn
                  ? 'Mafia AI-তে স্বাগতম'
                  : 'Sign in to Mafia AI'
                : isBn
                  ? 'নতুন অ্যাকাউন্ট তৈরি করুন'
                  : 'Create your Mafia AI account'}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
              {isBn
                ? 'মাফিয়া এআই · আপনার চ্যাট, লাইভ ভয়েস, সেটিংস এবং স্টুডিও ফাইল নিরাপদে সংরক্ষণ করতে অ্যাকাউন্ট দিয়ে প্রবেশ করুন।'
                : 'Mafia AI · Sign in with your account to sync conversations, live voice, settings, and studio files.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                    {isBn ? 'আপনার নাম' : 'Full name'}
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={isBn ? 'আপনার পুরো নাম লিখুন' : 'Your full name'}
                      className="w-full rounded-xl border border-white/12 bg-[#202020] py-2.5 pl-10 pr-3.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-[#10A37F]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                      {isBn ? 'পরিচয় (ছেলে / মেয়ে)' : 'Gender'}
                    </label>
                    <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#202020] p-1 text-[11px] font-medium">
                      {(
                        [
                          { id: 'male', label: isBn ? 'ছেলে' : 'Male' },
                          { id: 'female', label: isBn ? 'মেয়ে' : 'Female' },
                          { id: 'auto', label: isBn ? 'অটো' : 'Auto' },
                        ] as const
                      ).map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setUserGender(g.id)}
                          className={`rounded-lg py-1.5 transition ${
                            userGender === g.id
                              ? 'bg-[#10A37F] text-white'
                              : 'text-neutral-300 hover:bg-white/8'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                      {isBn ? 'কীভাবে ডাকবো?' : 'Address as'}
                    </label>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#202020] p-1 text-[11px] font-medium">
                      <button
                        type="button"
                        onClick={() => setHonorificStyle('friendly')}
                        className={`truncate rounded-lg px-2 py-1.5 transition ${
                          honorificStyle === 'friendly'
                            ? 'bg-[#10A37F] text-white'
                            : 'text-neutral-300 hover:bg-white/8'
                        }`}
                      >
                        {honorificLabels.friendlyLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => setHonorificStyle('formal')}
                        className={`truncate rounded-lg px-2 py-1.5 transition ${
                          honorificStyle === 'formal'
                            ? 'bg-[#10A37F] text-white'
                            : 'text-neutral-300 hover:bg-white/8'
                        }`}
                      >
                        {honorificLabels.formalLabel}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                {isBn ? 'ইমেইল ঠিকানা' : 'Email address'}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-white/12 bg-[#202020] py-2.5 pl-10 pr-3.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-[#10A37F]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-neutral-300">
                {isBn ? 'পাসওয়ার্ড' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isBn ? 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড' : 'At least 6 characters'}
                  className="w-full rounded-xl border border-white/12 bg-[#202020] py-2.5 pl-10 pr-10 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-[#10A37F]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-neutral-400 transition hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/35 bg-red-500/12 px-3.5 py-2.5 text-xs text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#10A37F] py-2.5 text-sm font-semibold text-white transition hover:bg-[#0E9272] disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>
                {mode === 'login'
                  ? isBn
                    ? 'সাইন ইন করুন'
                    : 'Sign in'
                  : isBn
                    ? 'অ্যাকাউন্ট তৈরি করুন'
                    : 'Create account'}
              </span>
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[11px] text-neutral-500">
            <div className="h-px flex-1 bg-white/10" />
            <span>{isBn ? 'অথবা' : 'or'}</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          {/* Official Sign in with Google Button (Placed below login form) */}
          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={loading || googleLoading}
            className="flex h-11 w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white px-4 text-sm font-semibold text-[#1F1F1F] shadow-xs transition hover:bg-neutral-100 disabled:opacity-60"
          >
            {googleLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#1F1F1F]" />
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="h-5 w-5 shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
            )}
            <span>
              {googleLoading
                ? isBn
                  ? 'Google-এ সংযোগ হচ্ছে...'
                  : 'Connecting to Google...'
                : isBn
                  ? 'Google দিয়ে চালিয়ে যান'
                  : 'Continue with Google'}
            </span>
          </button>

          <div className="mt-5 border-t border-white/8 pt-4 text-center text-xs text-neutral-400">
            {mode === 'login' ? (
              <>
                {isBn ? 'নতুন ব্যবহারকারী?' : 'New to Mafia AI?'}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className="font-semibold text-[#10A37F] hover:underline"
                >
                  {isBn ? 'নতুন অ্যাকাউন্ট খুলুন' : 'Create account'}
                </button>
              </>
            ) : (
              <>
                {isBn ? 'আগেই অ্যাকাউন্ট আছে?' : 'Already have an account?'}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className="font-semibold text-[#10A37F] hover:underline"
                >
                  {isBn ? 'সাইন ইন করুন' : 'Sign in'}
                </button>
              </>
            )}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2">
            {capabilities.map(({ icon: Icon, label }) => (
              <div
                key={label}
                className="flex items-center gap-2 rounded-xl border border-white/8 bg-[#1B1B1B] px-2.5 py-2 text-[11px] text-neutral-300"
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-[#10A37F]" />
                <span className="truncate">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const SharedConversationView: React.FC<{ shareId: string; onExit: () => void }> = ({
  shareId,
  onExit,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  useEffect(() => {
    apiFetch<{ conversation: { title: string }; messages: ChatMessage[] }>(`/api/shared/${shareId}`)
      .then((res) => {
        setTitle(res.conversation.title);
        setMessages(res.messages);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'শেয়ার করা চ্যাট লোড করা যায়নি।');
      })
      .finally(() => setLoading(false));
  }, [shareId]);

  return (
    <div className="min-h-dvh bg-[#0D0D0D] text-[#ECECEC]">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#0D0D0D]/90 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <BrandLogo size={28} />
          <span className="font-display text-sm font-semibold">Mafia AI</span>
        </div>
        <button
          type="button"
          onClick={onExit}
          className="rounded-xl bg-[#10A37F] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0E9272]"
        >
          Mafia AI খুলুন
        </button>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-neutral-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> শেয়ার করা কথোপকথন লোড হচ্ছে...
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        ) : (
          <>
            <h1 className="mb-6 font-display text-2xl font-semibold">{title}</h1>
            <div className="space-y-6">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={msg.role === 'user' ? 'flex justify-end' : 'flex items-start gap-3'}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[85%] rounded-2xl bg-[#262626] px-4 py-2.5 text-[15px] text-white">
                      {msg.content}
                    </div>
                  ) : (
                    <>
                      <BrandLogo size={28} className="mt-0.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <MarkdownMessage content={msg.content} />
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
};
