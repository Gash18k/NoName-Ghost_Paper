import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Mail,
  Radio,
  Search,
  ShieldCheck,
  User,
  Users,
  WifiOff,
} from 'lucide-react';
import { HelplineBanner } from './HelplineBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { SecureOfflineTools } from './SecureOfflineTools';
import { ThemeToggleButton } from './ThemeToggleButton';
import {
  secureApi,
  type AuthStatusResponse,
  type HelplineConfig,
  type SecureUser,
  type SystemStatusResponse,
} from '../services/secureApi';

interface Props {
  onAuthenticated: (user: SecureUser) => void;
}

const PIPELINE_STAGES = [
  {
    id: 'seal',
    step: '01',
    title: 'AES-256-GCM Seal',
    summary:
      'Examination payloads are encrypted server-side with a fresh 256-bit key and 96-bit nonce before storage.',
    detail:
      'Plaintext questions remain sealed inside encrypted envelopes until every release gate passes.',
    icon: LockKeyhole,
  },
  {
    id: 'quorum',
    step: '02',
    title: 'Shamir Quorum Split',
    summary:
      'The paper key is split across independent trustee shares over GF(256); threshold quorum unlocks decryption.',
    detail:
      'Trustees are provisioned solely by the Administrator; no single user can reconstruct the key alone.',
    icon: Users,
  },
  {
    id: 'release',
    step: '03',
    title: 'Timed Centre Release',
    summary:
      'Server enforces scheduled examination UTC timestamp, centre assignment, and quorum count.',
    detail:
      'Supports <=200-byte HMAC-SHA256 compact authorization keys for offline and low-bandwidth centres.',
    icon: Radio,
  },
  {
    id: 'trace',
    step: '04',
    title: 'Forensic Leak Tracer',
    summary:
      'Character n-gram TF-IDF + fuzzy matching traces leaked fragments back to candidate source papers.',
    detail:
      'Separates single-paper leaks, mixed-source leaks, setter overlap, and fabricated items.',
    icon: Search,
  },
] as const;

export function SecureLoginView({ onAuthenticated }: Props) {
  const [viewMode, setViewMode] = useState<'login' | 'bootstrap' | 'offline'>('login');
  const [activeStage, setActiveStage] = useState<string>('seal');

  const [helpline, setHelpline] = useState<HelplineConfig | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      secureApi.getSystemStatus(),
      secureApi.authStatus(),
      secureApi.getHelpline().catch(() => null),
    ])
      .then(([sys, auth, helpRes]) => {
        if (!active) return;
        setSystemStatus(sys);
        setAuthStatus(auth);
        if (helpRes) setHelpline(helpRes.helpline);
      })
      .catch(() => {
        // Keep Sign In interactive even if status fetch fails transiently
      });
    return () => {
      active = false;
    };
  }, []);

  function switchView(nextView: 'login' | 'bootstrap' | 'offline') {
    setViewMode(nextView);
    setError('');
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (viewMode === 'bootstrap') {
        const user = await secureApi.bootstrapAdmin({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        setPassword('');
        onAuthenticated(user);
      } else {
        const user = await secureApi.login(email.trim(), password);
        setPassword('');
        onAuthenticated(user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  const selectedStage =
    PIPELINE_STAGES.find((s) => s.id === activeStage) ?? PIPELINE_STAGES[0];

  const showBootstrapHint =
    viewMode === 'login' && authStatus !== null && authStatus.hasAdmin === false;

  return (
    <div className="min-h-screen gp-obsidian-grid text-[var(--gp-text)] flex flex-col">
      {/* Top Bordered College Helpline Strip */}
      <HelplineBanner helpline={helpline} />

      {/* 3-Zone Top Navigation Bar with App Install & Dark/Light Mode Switcher */}
      <header className="sticky top-0 z-30 border-b border-[var(--gp-border)] bg-[var(--gp-canvas)]/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="#access"
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-[var(--gp-text)] whitespace-nowrap shrink-0"
          >
            GhostPaper
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--gp-text-muted)]"
          >
            <a href="#access" className="gp-pop-link whitespace-nowrap shrink-0">
              Sign In
            </a>
            <a href="#architecture" className="gp-pop-link whitespace-nowrap shrink-0">
              Vault Architecture
            </a>
            <a href="#protocol" className="gp-pop-link whitespace-nowrap shrink-0">
              Release Protocol
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => switchView(viewMode === 'offline' ? 'login' : 'offline')}
              className="gp-pop-btn h-9 px-2.5 sm:px-3.5 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-surface)] hover:border-[var(--gp-accent)] text-[var(--gp-text)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gp-accent)]"
            >
              {viewMode === 'offline' ? (
                <>
                  <KeyRound className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
                  <span>Sign In</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
                  <span className="sm:hidden">Offline</span>
                  <span className="hidden sm:inline">Offline Vault</span>
                </>
              )}
            </button>
            <ThemeToggleButton />
          </div>
        </div>
      </header>

      {/* Hero Split: Protocol Showcase + Login-Only Portal */}
      <main className="flex-1">
        <section
          id="access"
          className="max-w-[1440px] mx-auto px-6 py-10 lg:py-14 grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch"
        >
          {/* Left Column: Interactive Pipeline & Protocol Guarantees */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <div className="text-xs font-mono font-semibold text-[var(--gp-accent-ink)] tracking-wide">
                Cryptographic Examination Custody · AES-256-GCM · Shamir Quorum
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[var(--gp-text)] leading-[1.12] max-w-2xl">
                Zero-Leak Examination Delivery &amp; Distributed Key Custody
              </h1>

              <p className="text-base text-[var(--gp-text-muted)] leading-relaxed max-w-2xl">
                Seal examination papers inside cryptographic envelopes, require administrator-registered
                trustee quorum approvals to reconstruct release keys, enforce server-side release
                clocks, and trace suspected leaks across the question bank.
              </p>
            </div>

            {/* Interactive 4-Stage Pipeline Explorer */}
            <div className="gp-surface-card rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold text-[var(--gp-text)]">
                  Interactive Security Pipeline
                </h2>
                <span className="text-xs font-mono text-[var(--gp-text-subtle)]">
                  Select a stage to inspect guarantees
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {PIPELINE_STAGES.map((stage) => {
                  const Icon = stage.icon;
                  const active = activeStage === stage.id;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      onClick={() => setActiveStage(stage.id)}
                      className={`gp-pop-tile text-left p-3.5 rounded-xl border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gp-accent)] ${
                        active
                          ? 'bg-[var(--gp-wood-tint)] border-[var(--gp-accent)] text-[var(--gp-text)]'
                          : 'bg-[var(--gp-well)] border-[var(--gp-border)] text-[var(--gp-text-muted)] hover:text-[var(--gp-text)]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className={`font-mono text-xs font-semibold ${
                            active ? 'text-[var(--gp-accent-ink)]' : 'text-[var(--gp-text-subtle)]'
                          }`}
                        >
                          {stage.step}
                        </span>
                        <Icon
                          className={`w-4 h-4 ${
                            active ? 'text-[var(--gp-accent-ink)]' : 'text-[var(--gp-text-subtle)]'
                          }`}
                        />
                      </div>
                      <div className="text-xs font-semibold leading-snug">{stage.title}</div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-[var(--gp-border)] space-y-1.5">
                <div className="text-sm font-semibold text-[var(--gp-accent-ink)]">
                  {selectedStage.step}. {selectedStage.title}
                </div>
                <p className="text-sm text-[var(--gp-text-muted)]">{selectedStage.summary}</p>
                <p className="text-xs text-[var(--gp-text-subtle)]">{selectedStage.detail}</p>
              </div>
            </div>

            {/* Protocol Guarantees Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                {
                  label: 'Vault Cipher',
                  value: 'AES-256',
                  sub: 'Authenticated GCM seal',
                },
                {
                  label: 'Key Custody',
                  value: 'Quorum',
                  sub: 'Admin-assigned trustees',
                },
                {
                  label: 'Institutions',
                  value: 'Verified',
                  sub: 'College, University & Institute',
                },
                {
                  label: 'Question Bank',
                  value: systemStatus ? systemStatus.question_bank.toLocaleString() : '3,000',
                  sub: `${systemStatus ? systemStatus.generated_papers.toLocaleString() : '500'} manifest papers`,
                },
              ].map((stat) => (
                <div key={stat.label} className="gp-surface-card gp-pop-card rounded-xl p-4">
                  <div className="text-xs text-[var(--gp-text-subtle)]">{stat.label}</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[var(--gp-text)] tabular-nums">
                    {stat.value}
                  </div>
                  <div className="mt-1 text-xs font-medium text-[var(--gp-accent-ink)] tabular-nums">
                    {stat.sub}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Login-Only Authentication Card (Plus Offline Vault Switch) */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="gp-surface-card rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[var(--gp-wood-tint)] border border-[var(--gp-accent)]/60 flex items-center justify-center text-[var(--gp-accent-ink)]">
                    {viewMode === 'offline' ? (
                      <WifiOff className="w-5 h-5" />
                    ) : (
                      <ShieldCheck className="w-5 h-5" />
                    )}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[var(--gp-text)]">
                    {viewMode === 'offline'
                      ? 'Offline Institute Vault'
                      : viewMode === 'bootstrap'
                        ? 'Initial Administrator Setup'
                        : 'Sign In'}
                  </h2>
                </div>
                <p className="text-sm text-[var(--gp-text-muted)]">
                  {viewMode === 'offline'
                    ? 'Unlock a pre-saved offline paper at the registered time using your <= 200-byte .gpauth key and authorized password.'
                    : viewMode === 'bootstrap'
                      ? 'Configure the primary Administrator account. Trustees and Centre operators are registered inside the Administrator dashboard.'
                      : 'Sign in with credentials provisioned by your Examination Administrator.'}
                </p>
              </div>

              {viewMode === 'offline' ? (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => switchView('login')}
                    className="gp-pop-btn inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--gp-accent-ink)] hover:underline cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                  <SecureOfflineTools user={null} papers={[]} offlineOnly />
                </div>
              ) : (
                <>
                  {showBootstrapHint && (
                    <div className="gp-pop-tile rounded-xl border border-[var(--gp-accent)]/55 bg-[var(--gp-wood-tint)] p-3.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                      <span className="text-[var(--gp-text)] font-medium">
                        No Administrator configured yet.
                      </span>
                      <button
                        type="button"
                        onClick={() => switchView('bootstrap')}
                        className="gp-pop-btn px-3 py-1.5 rounded-lg bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] text-[var(--gp-accent-fg)] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        Set Up Administrator
                      </button>
                    </div>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-[var(--gp-danger)]/10 border border-[var(--gp-danger)]/40 text-[var(--gp-danger)] text-xs"
                    >
                      {error}
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4">
                    {viewMode === 'bootstrap' && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="gp-admin-name"
                          className="block text-xs font-semibold text-[var(--gp-text-muted)]"
                        >
                          Administrator Full Name
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-[var(--gp-text-subtle)] absolute left-3.5 top-3.5" />
                          <input
                            id="gp-admin-name"
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Enter administrator full name"
                            autoComplete="name"
                            required
                            disabled={loading}
                            className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl pl-10 pr-4 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)] focus:ring-1 focus:ring-[var(--gp-accent)]"
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label
                        htmlFor="gp-email"
                        className="block text-xs font-semibold text-[var(--gp-text-muted)]"
                      >
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[var(--gp-text-subtle)] absolute left-3.5 top-3.5" />
                        <input
                          id="gp-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="operator@institution.edu"
                          autoComplete="email"
                          required
                          disabled={loading}
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl pl-10 pr-4 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)] focus:ring-1 focus:ring-[var(--gp-accent)]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="gp-password"
                          className="block text-xs font-semibold text-[var(--gp-text-muted)]"
                        >
                          Password
                        </label>
                        {viewMode === 'bootstrap' && (
                          <span className="text-[11px] font-mono text-[var(--gp-text-subtle)]">
                            Min 8 characters
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <LockKeyhole className="w-4 h-4 text-[var(--gp-text-subtle)] absolute left-3.5 top-3.5" />
                        <input
                          id="gp-password"
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            viewMode === 'bootstrap'
                              ? 'Create administrator password'
                              : 'Enter your password'
                          }
                          autoComplete={
                            viewMode === 'bootstrap' ? 'new-password' : 'current-password'
                          }
                          minLength={viewMode === 'bootstrap' ? 8 : 1}
                          required
                          disabled={loading}
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl pl-10 pr-11 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)] focus:ring-1 focus:ring-[var(--gp-accent)]"
                        />
                        <button
                          type="button"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-3 top-3 text-[var(--gp-text-subtle)] hover:text-[var(--gp-text)] cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-5 h-5" />
                          ) : (
                            <Eye className="w-5 h-5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="gp-pop-btn w-full h-11 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-50 text-[var(--gp-accent-fg)] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gp-accent)]"
                    >
                      <span>
                        {loading
                          ? viewMode === 'bootstrap'
                            ? 'Configuring Administrator...'
                            : 'Authenticating...'
                          : viewMode === 'bootstrap'
                            ? 'Create Administrator & Enter'
                            : 'Sign In to Workspace'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  <div className="pt-4 border-t border-[var(--gp-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--gp-text-subtle)]">
                    <span>Trustees &amp; Centres registered by Admin</span>
                    {viewMode === 'bootstrap' ? (
                      <button
                        type="button"
                        onClick={() => switchView('login')}
                        className="text-[var(--gp-accent-ink)] hover:underline font-semibold cursor-pointer"
                      >
                        Back to Sign In
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => switchView('offline')}
                        className="text-[var(--gp-accent-ink)] hover:underline font-semibold cursor-pointer"
                      >
                        Open Offline Vault
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Below-the-Fold Vault Architecture Showcase (White & Lime Green Architectural Diagram) */}
        <section
          id="architecture"
          className="border-t border-[var(--gp-border)] bg-[var(--gp-sidebar)]"
        >
          <div className="max-w-[1440px] mx-auto px-6 py-14 grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="gp-surface-card gp-pop-card lg:col-span-6 relative rounded-2xl overflow-hidden border border-[var(--gp-border)] bg-[var(--gp-surface)] min-h-[300px] p-6 sm:p-8 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-4">
                <div className="text-xs font-mono font-semibold text-[var(--gp-accent-ink)]">
                  AES-256-GCM · GF(256) Shamir Split
                </div>
                <ShieldCheck className="w-5 h-5 text-[var(--gp-accent-ink)]" />
              </div>

              <div className="my-6 flex items-center justify-center">
                <svg
                  viewBox="0 0 420 210"
                  className="w-full max-w-[400px] h-auto"
                  role="img"
                  aria-label="GhostPaper cryptographic vault custody flow diagram"
                >
                  <rect
                    x="14"
                    y="24"
                    width="112"
                    height="66"
                    rx="14"
                    fill="var(--gp-well)"
                    stroke="var(--gp-border-strong)"
                    strokeWidth="1.5"
                  />
                  <text
                    x="70"
                    y="53"
                    textAnchor="middle"
                    fill="var(--gp-text)"
                    fontSize="12"
                    fontWeight="700"
                    fontFamily="Outfit, sans-serif"
                  >
                    Admin Seal
                  </text>
                  <text
                    x="70"
                    y="71"
                    textAnchor="middle"
                    fill="var(--gp-accent-ink)"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    AES-256-GCM
                  </text>

                  <path
                    d="M126 57 L168 57 M126 57 L168 105 M126 57 L168 153"
                    stroke="var(--gp-accent)"
                    strokeWidth="2"
                    strokeDasharray="4 4"
                    fill="none"
                  />

                  <rect
                    x="168"
                    y="22"
                    width="104"
                    height="38"
                    rx="10"
                    fill="var(--gp-wood-tint)"
                    stroke="var(--gp-accent)"
                    strokeWidth="1.5"
                  />
                  <text
                    x="220"
                    y="45"
                    textAnchor="middle"
                    fill="var(--gp-text)"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    Share #1
                  </text>

                  <rect
                    x="168"
                    y="86"
                    width="104"
                    height="38"
                    rx="10"
                    fill="var(--gp-wood-tint)"
                    stroke="var(--gp-accent)"
                    strokeWidth="1.5"
                  />
                  <text
                    x="220"
                    y="109"
                    textAnchor="middle"
                    fill="var(--gp-text)"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    Share #2
                  </text>

                  <rect
                    x="168"
                    y="150"
                    width="104"
                    height="38"
                    rx="10"
                    fill="var(--gp-wood-tint)"
                    stroke="var(--gp-accent)"
                    strokeWidth="1.5"
                  />
                  <text
                    x="220"
                    y="173"
                    textAnchor="middle"
                    fill="var(--gp-text)"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    Share #3
                  </text>

                  <path
                    d="M272 41 L306 105 M272 105 L306 105 M272 169 L306 105"
                    stroke="var(--gp-accent)"
                    strokeWidth="2"
                    fill="none"
                  />

                  <rect
                    x="306"
                    y="68"
                    width="100"
                    height="74"
                    rx="16"
                    fill="var(--gp-accent)"
                  />
                  <text
                    x="356"
                    y="100"
                    textAnchor="middle"
                    fill="var(--gp-accent-fg)"
                    fontSize="12"
                    fontWeight="700"
                    fontFamily="Outfit, sans-serif"
                  >
                    Centre
                  </text>
                  <text
                    x="356"
                    y="118"
                    textAnchor="middle"
                    fill="var(--gp-accent-fg)"
                    fontSize="10"
                    fontWeight="600"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    &le;200B Key
                  </text>
                </svg>
              </div>

              <div>
                <div className="font-display text-lg font-bold text-[var(--gp-text)]">
                  Protected Multi-Party Custody Vault
                </div>
                <p className="text-xs text-[var(--gp-text-muted)] mt-1">
                  Administrator registers every Trustee and Examination Centre; decryption occurs
                  only after quorum threshold and UTC exam time align.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-2">
                <div className="text-xs font-mono font-semibold text-[var(--gp-accent-ink)]">
                  Vault Architecture
                </div>
                <h2 className="font-display text-3xl font-bold text-[var(--gp-text)]">
                  Built to Eliminate Single-Point Compromise
                </h2>
                <p className="text-sm text-[var(--gp-text-muted)] leading-relaxed">
                  Every examination package is encrypted before assignment, guarded by distributed
                  Shamir key shares, and audited on every access attempt.
                </p>
              </div>

              <div className="space-y-4">
                {[
                  {
                    title: 'Zero Plaintext Exposure Before Release Time',
                    body: 'Administrators and trustees only see metadata and approval counts; plaintext questions decrypt exclusively for the assigned centre after UTC release time.',
                  },
                  {
                    title: 'Administrator-Controlled Account Provisioning',
                    body: 'Public self-registration is closed. Administrators register Trustees and College, University, or Institute operators inside the protected workspace.',
                  },
                  {
                    title: 'Forensic Attribution Across Question Banks',
                    body: 'Character 3–5-gram TF-IDF indexing and fuzzy matching pinpoint leaked subsets across candidate papers even when questions are reworded.',
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="gp-surface-card gp-pop-card rounded-xl p-4 space-y-1"
                  >
                    <div className="text-sm font-semibold text-[var(--gp-text)]">{item.title}</div>
                    <p className="text-xs text-[var(--gp-text-muted)] leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* End-to-End Protocol Section */}
        <section id="protocol" className="border-t border-[var(--gp-border)]">
          <div className="max-w-[1440px] mx-auto px-6 py-14 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-mono font-semibold text-[var(--gp-accent-ink)]">
                  Operational Lifecycle
                </div>
                <h2 className="font-display text-3xl font-bold text-[var(--gp-text)]">
                  Four Steps From Paper Assembly to Forensic Verification
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  switchView('login');
                  document.getElementById('access')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="gp-pop-btn px-5 py-2.5 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] text-[var(--gp-accent-fg)] text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Go to Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                {
                  num: '01. Provision & Seal',
                  desc: 'Administrators register Trustees and institution centres, assemble VTU 8th Sem or custom papers, and seal payloads with AES-256-GCM.',
                },
                {
                  num: '02. Quorum Signatures',
                  desc: 'Administrator-registered Trustees sign in and submit approval shares; duplicate or unauthorized approvals are rejected server-side.',
                },
                {
                  num: '03. Centre & Offline',
                  desc: 'Colleges, Universities, and Institutes decrypt assigned papers at release time or unlock offline vaults using <=200-byte keys.',
                },
                {
                  num: '04. Leak Attribution',
                  desc: 'If suspected questions surface, Administrators run the investigation engine to rank likely source papers and inspect audit logs.',
                },
              ].map((step) => (
                <div key={step.num} className="gp-surface-card gp-pop-card rounded-xl p-5 space-y-2">
                  <div className="font-display text-base font-bold text-[var(--gp-accent-ink)]">
                    {step.num}
                  </div>
                  <p className="text-xs text-[var(--gp-text-muted)] leading-relaxed">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--gp-border)] py-5 px-6 text-center text-xs text-[var(--gp-text-subtle)] bg-[var(--gp-sidebar)]">
        GhostPaper · Cryptographic Examination Custody &amp; Leak Traceability Platform
      </footer>
    </div>
  );
}
