import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Mail,
  Radio,
  Search,
  Shield,
  ShieldCheck,
  User,
  UserPlus,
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
  type InstitutionType,
  type SecureUser,
  type SystemStatusResponse,
  type UserRole,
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
      'No single administrator or trustee can reconstruct the decryption key alone.',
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

const VAULT_HERO_IMAGE = '/src/assets/images/walnut_pewter_vault_1797267204517.jpg';

export function SecureLoginView({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register' | 'offline'>('login');
  const [activeStage, setActiveStage] = useState<string>('seal');
  const [imageError, setImageError] = useState(false);

  const [helpline, setHelpline] = useState<HelplineConfig | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);

  // Shared & Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Create Account fields
  const [name, setName] = useState('');
  const [role, setRole] = useState<UserRole>('admin');
  const [centreCode, setCentreCode] = useState<string>('');
  const [institutionName, setInstitutionName] = useState<string>('');
  const [institutionType, setInstitutionType] = useState<InstitutionType>('College');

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

        if (!auth.hasRegisteredUsers) {
          setMode('register');
        }
      })
      .catch(() => {
        // Keep form interactive even if status fetch fails transiently
      });
    return () => {
      active = false;
    };
  }, []);

  function switchMode(nextMode: 'login' | 'register' | 'offline') {
    setMode(nextMode);
    setError('');
  }

  function jumpToCreateAccount() {
    setMode('register');
    setError('');
    document.getElementById('access')?.scrollIntoView({ behavior: 'smooth' });
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (mode === 'register') {
        const cleanCode = centreCode.trim().toUpperCase();
        const user = await secureApi.register({
          name: name.trim(),
          email: email.trim(),
          password,
          role,
          ...(role === 'centre'
            ? {
                institution_name: institutionName.trim(),
                institution_type: institutionType,
                ...(cleanCode ? { centre_id: cleanCode } : {}),
              }
            : {}),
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

  return (
    <div className="min-h-screen gp-obsidian-grid text-[var(--gp-text)] flex flex-col">
      {/* Top Bordered College Helpline Strip */}
      <HelplineBanner helpline={helpline} />

      {/* 3-Zone Top Navigation Bar with Top-Right Dark/Light Mode Changer & App Install */}
      <header className="sticky top-0 z-30 border-b border-[var(--gp-border)] bg-[var(--gp-canvas)]/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#access"
            className="font-display text-xl font-bold tracking-tight text-[var(--gp-text)] whitespace-nowrap shrink-0"
          >
            GhostPaper
          </a>

          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--gp-text-muted)]"
          >
            <a
              href="#access"
              className="gp-pop-link whitespace-nowrap shrink-0"
            >
              Access Portal
            </a>
            <a
              href="#architecture"
              className="gp-pop-link whitespace-nowrap shrink-0"
            >
              Vault Architecture
            </a>
            <a
              href="#protocol"
              className="gp-pop-link whitespace-nowrap shrink-0"
            >
              Release Protocol
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={jumpToCreateAccount}
              className="gp-pop-btn px-4 py-2 rounded-lg bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] text-[var(--gp-accent-fg)] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gp-accent)]"
            >
              Create Account
            </button>
            <ThemeToggleButton />
          </div>
        </div>
      </header>

      {/* Hero Split: Protocol Showcase + Login / Create Account / Offline Vault */}
      <main className="flex-1">
        <section
          id="access"
          className="max-w-[1440px] mx-auto px-6 py-10 lg:py-14 grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch"
        >
          {/* Left Column: Interactive Pipeline & Protocol Guarantees */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-8">
            <div className="space-y-5">
              <div className="text-xs font-mono text-[var(--gp-accent)] tracking-wide">
                Cryptographic Examination Custody · AES-256-GCM · Shamir Quorum
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[var(--gp-text)] leading-[1.12] max-w-2xl">
                Zero-Leak Examination Delivery &amp; Distributed Key Custody
              </h1>

              <p className="text-base text-[var(--gp-text-muted)] leading-relaxed max-w-2xl">
                Seal examination papers inside cryptographic envelopes, require independent trustee
                quorum approvals to reconstruct release keys, enforce server-side release clocks,
                and trace suspected leaks across the question bank.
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
                          ? 'bg-[var(--gp-elevated)] border-[var(--gp-accent)] text-[var(--gp-text)]'
                          : 'bg-[var(--gp-well)] border-[var(--gp-border)] text-[var(--gp-text-muted)] hover:text-[var(--gp-text)]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className={`font-mono text-xs font-semibold ${
                            active ? 'text-[var(--gp-accent)]' : 'text-[var(--gp-text-subtle)]'
                          }`}
                        >
                          {stage.step}
                        </span>
                        <Icon
                          className={`w-4 h-4 ${
                            active ? 'text-[var(--gp-accent)]' : 'text-[var(--gp-text-subtle)]'
                          }`}
                        />
                      </div>
                      <div className="text-xs font-semibold leading-snug">{stage.title}</div>
                    </button>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-[var(--gp-border)] space-y-1.5">
                <div className="text-sm font-semibold text-[var(--gp-accent)]">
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
                  sub: 'Distributed trustee release',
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
                  <div className="mt-1 text-xs text-[var(--gp-accent)] tabular-nums">
                    {stat.sub}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Sign In, Create Account & Offline Vault Section */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="gp-surface-card rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[var(--gp-wood-tint)] border border-[var(--gp-accent)]/45 flex items-center justify-center text-[var(--gp-accent)]">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[var(--gp-text)]">
                    {mode === 'register'
                      ? 'Create Account'
                      : mode === 'offline'
                        ? 'Offline Vault'
                        : 'Sign In'}
                  </h2>
                </div>
                <p className="text-sm text-[var(--gp-text-muted)]">
                  {mode === 'offline'
                    ? 'Unlock a pre-saved offline paper at the registered time using your <= 200-byte .gpauth key and authorized password.'
                    : !authStatus?.hasRegisteredUsers && mode === 'register'
                      ? 'No accounts registered yet. Create your first Administrator, Trustee, or Centre account to begin.'
                      : mode === 'register'
                        ? 'Provision a role-scoped account directly on the GhostPaper backend.'
                        : 'Authenticate with your registered GhostPaper credentials.'}
                </p>
              </div>

              {/* Segmented Switch: Sign In | Create Account | Offline Vault */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-3 gap-1 p-1 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => switchMode('login')}
                  className={`gp-pop-btn h-10 px-2 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-[var(--gp-accent)] text-[var(--gp-accent-fg)]'
                      : 'text-[var(--gp-text-muted)] hover:text-[var(--gp-text)]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>Sign In</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => switchMode('register')}
                  className={`gp-pop-btn h-10 px-2 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-[var(--gp-accent)] text-[var(--gp-accent-fg)]'
                      : 'text-[var(--gp-text-muted)] hover:text-[var(--gp-text)]'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>Create Account</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'offline'}
                  onClick={() => switchMode('offline')}
                  className={`gp-pop-btn h-10 px-2 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    mode === 'offline'
                      ? 'bg-[var(--gp-accent)] text-[var(--gp-accent-fg)]'
                      : 'text-[var(--gp-text-muted)] hover:text-[var(--gp-text)]'
                  }`}
                >
                  <WifiOff className="w-3.5 h-3.5 shrink-0" />
                  <span>Offline Vault</span>
                </button>
              </div>

              {mode === 'offline' ? (
                <SecureOfflineTools user={null} papers={[]} offlineOnly />
              ) : (
                <>
                  {error && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-[var(--gp-danger)]/10 border border-[var(--gp-danger)]/40 text-[var(--gp-danger)] text-xs"
                    >
                      {error}
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4">
                    {mode === 'register' && (
                      <>
                        <div className="space-y-1.5">
                          <label
                            htmlFor="gp-name"
                            className="block text-xs font-semibold text-[var(--gp-text-muted)]"
                          >
                            Full Name
                          </label>
                          <div className="relative">
                            <User className="w-4 h-4 text-[var(--gp-text-subtle)] absolute left-3.5 top-3.5" />
                            <input
                              id="gp-name"
                              type="text"
                              value={name}
                              onChange={(e) => setName(e.target.value)}
                              placeholder="Enter your full name"
                              autoComplete="name"
                              required
                              disabled={loading}
                              className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl pl-10 pr-4 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)] focus:ring-1 focus:ring-[var(--gp-accent)]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div className={`space-y-1.5 ${role === 'centre' ? '' : 'sm:col-span-2'}`}>
                            <label
                              htmlFor="gp-role"
                              className="block text-xs font-semibold text-[var(--gp-text-muted)]"
                            >
                              Account Role
                            </label>
                            <select
                              id="gp-role"
                              value={role}
                              onChange={(e) => setRole(e.target.value as UserRole)}
                              disabled={loading}
                              className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)] focus:ring-1 focus:ring-[var(--gp-accent)]"
                            >
                              <option value="admin">Administrator</option>
                              <option value="trustee">Trustee</option>
                              <option value="centre">Examination Centre</option>
                            </select>
                          </div>

                          {role === 'centre' && (
                            <div className="space-y-1.5">
                              <label
                                htmlFor="gp-institution-type"
                                className="block text-xs font-semibold text-[var(--gp-text-muted)]"
                              >
                                Institution Type
                              </label>
                              <select
                                id="gp-institution-type"
                                value={institutionType}
                                onChange={(e) =>
                                  setInstitutionType(e.target.value as InstitutionType)
                                }
                                disabled={loading}
                                className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)] focus:ring-1 focus:ring-[var(--gp-accent)]"
                              >
                                <option value="College">College</option>
                                <option value="University">University</option>
                                <option value="Institute">Institute</option>
                              </select>
                            </div>
                          )}
                        </div>

                        {role === 'centre' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div className="space-y-1.5">
                              <label
                                htmlFor="gp-institution-name"
                                className="block text-xs font-semibold text-[var(--gp-text-muted)]"
                              >
                                {institutionType} Name
                              </label>
                              <div className="relative">
                                <Building2 className="w-4 h-4 text-[var(--gp-text-subtle)] absolute left-3.5 top-3.5" />
                                <input
                                  id="gp-institution-name"
                                  type="text"
                                  value={institutionName}
                                  onChange={(e) => setInstitutionName(e.target.value)}
                                  placeholder={`Enter ${institutionType.toLowerCase()} name`}
                                  minLength={2}
                                  maxLength={120}
                                  required
                                  disabled={loading}
                                  className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl pl-10 pr-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)] focus:ring-1 focus:ring-[var(--gp-accent)]"
                                />
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <label
                                htmlFor="gp-centre-id"
                                className="block text-xs font-semibold text-[var(--gp-text-muted)]"
                              >
                                Centre Code (Optional)
                              </label>
                              <input
                                id="gp-centre-id"
                                type="text"
                                value={centreCode}
                                onChange={(e) => setCentreCode(e.target.value.toUpperCase())}
                                placeholder="Auto-assigned if blank"
                                maxLength={32}
                                disabled={loading}
                                className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 font-mono text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)] focus:ring-1 focus:ring-[var(--gp-accent)]"
                              />
                            </div>
                          </div>
                        )}
                      </>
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
                        {mode === 'register' && (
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
                            mode === 'register' ? 'Create a strong password' : 'Enter your password'
                          }
                          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                          minLength={mode === 'register' ? 8 : 1}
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
                          ? mode === 'register'
                            ? 'Provisioning Account...'
                            : 'Authenticating...'
                          : mode === 'register'
                            ? 'Create Account & Enter'
                            : 'Sign In to Workspace'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>

                  <div className="pt-4 border-t border-[var(--gp-border)] flex items-center justify-between text-xs text-[var(--gp-text-subtle)]">
                    <span>Scrypt Password Hash · Bearer Auth</span>
                    <button
                      type="button"
                      onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                      className="text-[var(--gp-accent)] hover:underline font-medium cursor-pointer"
                    >
                      {mode === 'login' ? 'Need an account?' : 'Already registered?'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Below-the-Fold Vault Architecture Showcase (Walnut Wood & Brushed Silver) */}
        <section
          id="architecture"
          className="border-t border-[var(--gp-border)] bg-[var(--gp-sidebar)]"
        >
          <div className="max-w-[1440px] mx-auto px-6 py-14 grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="gp-surface-card gp-pop-card group lg:col-span-6 relative rounded-2xl overflow-hidden border border-[var(--gp-border)] bg-[var(--gp-surface)] min-h-[280px]">
              {!imageError ? (
                <img
                  src={VAULT_HERO_IMAGE}
                  alt="Warm walnut wood and brushed silver cryptographic examination vault"
                  referrerPolicy="no-referrer"
                  onError={() => setImageError(true)}
                  className="w-full h-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.025]"
                />
              ) : (
                <div className="w-full h-full min-h-[280px] flex flex-col items-center justify-center gap-3 p-8 bg-gradient-to-br from-[#2B2723] via-[#201D1A] to-[#161412]">
                  <Shield className="w-12 h-12 text-[#C98A4B]" />
                  <div className="font-display text-lg font-semibold text-[#F4F1EC]">
                    GhostPaper Cryptographic Vault
                  </div>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent pointer-events-none" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                <div>
                  <div className="text-xs font-mono text-[#E2E8F0]">
                    Hardware-Independent Key Splitting
                  </div>
                  <div className="font-display text-lg font-semibold text-white mt-0.5">
                    Protected Multi-Party Custody Vault
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-2">
                <div className="text-xs font-mono text-[var(--gp-accent)]">Vault Architecture</div>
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
                    title: 'Strict Role Governance Across All Endpoints',
                    body: 'Administrators seal papers and configure the college helpline, Trustees authorize multi-party key reconstruction, and College, University, or Institute Centres retrieve assigned papers.',
                  },
                  {
                    title: 'Forensic Attribution Across Question Banks',
                    body: 'Character 3–5-gram TF-IDF indexing and fuzzy matching pinpoint leaked subsets across candidate papers even when questions are reworded.',
                  },
                ].map((item) => (
                  <div key={item.title} className="gp-surface-card gp-pop-card rounded-xl p-4 space-y-1">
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
                <div className="text-xs font-mono text-[var(--gp-accent)]">
                  Operational Lifecycle
                </div>
                <h2 className="font-display text-3xl font-bold text-[var(--gp-text)]">
                  Four Steps From Paper Assembly to Forensic Verification
                </h2>
              </div>
              <button
                type="button"
                onClick={jumpToCreateAccount}
                className="gp-pop-btn px-5 py-2.5 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] text-[var(--gp-accent-fg)] text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Register Your Role</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                {
                  num: '01. Provision & Seal',
                  desc: 'Administrators assemble and assign examination papers to any verified institution centre and seal payloads with AES-256-GCM.',
                },
                {
                  num: '02. Quorum Signatures',
                  desc: 'Independent Trustees sign in and submit approval shares; duplicate or unauthorized approvals are rejected server-side.',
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
                  <div className="font-display text-base font-bold text-[var(--gp-accent)]">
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
