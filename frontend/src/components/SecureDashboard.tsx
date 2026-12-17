import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PhoneCall,
  Radio,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { HelplineBanner } from './HelplineBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { SecureAdminTools } from './SecureAdminTools';
import { SecureOfflineTools } from './SecureOfflineTools';
import { ThemeToggleButton } from './ThemeToggleButton';
import {
  secureApi,
  type AdminTrusteeRecord,
  type CentreRecord,
  type GeneratedPaper,
  type HelplineConfig,
  type InstitutionType,
  type OverviewResponse,
  type SecurePaper,
  type SecureUser,
  type UserRole,
  type VtuModelPaper,
  type VtuSubject,
} from '../services/secureApi';

type WorkspaceSection =
  | 'overview'
  | 'papers'
  | 'quorum'
  | 'centres'
  | 'retrieval'
  | 'offline'
  | 'investigation'
  | 'audit-logs';

interface Props {
  user: SecureUser;
  onSignOut: () => void;
}

const SECTION_LABELS: Record<WorkspaceSection, string> = {
  overview: 'Command Overview',
  papers: 'VTU 8th Sem & Sealed Papers',
  quorum: 'Trustee Quorum',
  centres: 'Exam Centres',
  retrieval: 'Centre Retrieval & Offline',
  offline: 'Offline Institute Access',
  investigation: 'Leak Investigation',
  'audit-logs': 'Security Audit Logs',
};

export function SecureDashboard({ user, onSignOut }: Props) {
  const defaultSection: WorkspaceSection =
    user.role === 'trustee' ? 'quorum' : user.role === 'centre' ? 'retrieval' : 'overview';

  const [section, setSection] = useState<WorkspaceSection>(defaultSection);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [papers, setPapers] = useState<SecurePaper[]>([]);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [vtuSubjects, setVtuSubjects] = useState<VtuSubject[]>([]);
  const [vtuPapers, setVtuPapers] = useState<VtuModelPaper[]>([]);
  const [generated, setGenerated] = useState<GeneratedPaper[]>([]);
  const [centres, setCentres] = useState<CentreRecord[]>([]);

  // Helpline state & Admin editor
  const [helpline, setHelpline] = useState<HelplineConfig | null>(null);
  const [helplineEditorOpen, setHelplineEditorOpen] = useState(false);
  const [hlTitle, setHlTitle] = useState('');
  const [hlPhone, setHlPhone] = useState('');
  const [hlEmail, setHlEmail] = useState('');
  const [hlHours, setHlHours] = useState('');
  const [hlNotes, setHlNotes] = useState('');

  // Create paper form state
  const [createMode, setCreateMode] = useState<'vtu' | 'generated' | 'custom'>('vtu');
  const [vtuPaperId, setVtuPaperId] = useState('VTU-18CS81-SET1');
  const [generatedId, setGeneratedId] = useState('P001');
  const [centreId, setCentreId] = useState('C001');
  const [subjectCode, setSubjectCode] = useState('18CS81');
  const [subject, setSubject] = useState('Internet of Things');
  const [delay, setDelay] = useState(0);
  const [customQuestionsText, setCustomQuestionsText] = useState('');

  // Register new centre form state (Admin)
  const [newInstName, setNewInstName] = useState('');
  const [newInstType, setNewInstType] = useState<InstitutionType>('College');
  const [newCentreCode, setNewCentreCode] = useState('');
  const [centreSearch, setCentreSearch] = useState('');

  // Admin: Registered trustees & Trustee registration form
  const [registeredTrustees, setRegisteredTrustees] = useState<AdminTrusteeRecord[]>([]);
  const [trusteeName, setTrusteeName] = useState('');
  const [trusteeEmail, setTrusteeEmail] = useState('');
  const [trusteePassword, setTrusteePassword] = useState('');

  // Admin: Provision Centre or Co-Admin login account
  const [provRole, setProvRole] = useState<'centre' | 'admin'>('centre');
  const [provName, setProvName] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provPassword, setProvPassword] = useState('');
  const [provInstType, setProvInstType] = useState<InstitutionType>('College');
  const [provInstName, setProvInstName] = useState('');
  const [provCentreCode, setProvCentreCode] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const [released, setReleased] = useState<{
    paper_id: string;
    centre_id: string;
    subject_code?: string;
    subject: string;
    questions: string[];
  } | null>(null);

  const [approvalDetails, setApprovalDetails] = useState<{
    paper_id: string;
    status: string;
    approval_count: number;
    required_approvals: number;
    threshold_reached: boolean;
    approvals: Array<{ trustee_id: number; approved_at: string }>;
  } | null>(null);

  const requestVersion = useRef(0);
  const actionBusy = useRef(false);

  const syncHelplineFields = useCallback((cfg: HelplineConfig) => {
    setHelpline(cfg);
    setHlTitle(cfg.institution_title);
    setHlPhone(cfg.phone);
    setHlEmail(cfg.email);
    setHlHours(cfg.hours);
    setHlNotes(cfg.notes);
  }, []);

  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    const [papersRes, overviewRes, helpRes, cenRes, trusteeRes] = await Promise.all([
      secureApi.listPapers(),
      secureApi.overview(),
      secureApi.getHelpline(),
      user.role === 'admin' || user.role === 'trustee'
        ? secureApi.listCentres('', 200)
        : Promise.resolve(null),
      user.role === 'admin' ? secureApi.listTrustees() : Promise.resolve(null),
    ]);
    if (version !== requestVersion.current) return;
    setPapers(papersRes.papers);
    setOverview(overviewRes);
    setHelpline(helpRes.helpline);
    if (cenRes) {
      setCentres(cenRes.centres);
    }
    if (trusteeRes) {
      setRegisteredTrustees(trusteeRes.trustees);
    }
    setLastSync(new Date());
  }, [user.role]);

  async function run(action: () => Promise<void>) {
    actionBusy.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      actionBusy.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    void run(async () => {
      const [helpRes, vtuSubRes] = await Promise.all([
        secureApi.getHelpline(),
        secureApi.getVtuSubjects(),
      ]);
      syncHelplineFields(helpRes.helpline);
      setVtuSubjects(vtuSubRes.subjects);

      await refresh();

      if (user.role === 'admin') {
        const genRes = await secureApi.generatedPapers();
        setVtuPapers(genRes.vtu_papers ?? []);
        setGenerated(genRes.papers ?? []);
        if (genRes.vtu_papers?.length > 0) {
          const first = genRes.vtu_papers[0];
          setVtuPaperId(first.paper_id);
          setSubjectCode(first.subject_code);
          setSubject(first.subject_name);
        }
      }
    });
  }, [user.user_id, user.role, refresh, syncHelplineFields]);

  useEffect(() => {
    let pending = false;
    const timer = window.setInterval(async () => {
      if (actionBusy.current || pending || document.hidden) return;
      pending = true;
      try {
        await refresh();
      } catch {
        // Ignore background refresh error
      } finally {
        pending = false;
      }
    }, 6000);
    return () => {
      window.clearInterval(timer);
      ++requestVersion.current;
    };
  }, [refresh]);

  function handleSelectVtuPaper(paperId: string) {
    setVtuPaperId(paperId);
    const meta = vtuPapers.find((p) => p.paper_id === paperId);
    if (meta) {
      setSubjectCode(meta.subject_code);
      setSubject(meta.subject_name);
    }
  }

  function handlePickVtuSubject(code: string) {
    setSubjectCode(code);
    const found = vtuSubjects.find((s) => s.code === code);
    if (found) {
      setSubject(found.name);
    }
  }

  async function handleSaveHelpline(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      const res = await secureApi.updateHelpline({
        institution_title: hlTitle.trim(),
        phone: hlPhone.trim(),
        email: hlEmail.trim(),
        hours: hlHours.trim(),
        notes: hlNotes.trim(),
      });
      syncHelplineFields(res.helpline);
      setHelplineEditorOpen(false);
      setMessage('College examination helpline details saved and published to the top banner.');
    });
  }

  async function handleCreatePaper(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      const releaseTime = new Date(Date.now() + Math.max(0, delay) * 60000).toISOString();
      if (createMode === 'vtu') {
        const res = await secureApi.createGeneratedPaper({
          generated_paper_id: vtuPaperId,
          centre_id: centreId.trim().toUpperCase(),
          subject_code: subjectCode.trim().toUpperCase(),
          subject: subject.trim(),
          release_time: releaseTime,
        });
        setMessage(
          `Encrypted VTU model paper ${vtuPaperId} (${res.subject_code || subjectCode}) assigned as ${res.paper_id} (${res.question_count} questions).`
        );
      } else if (createMode === 'generated') {
        const res = await secureApi.createGeneratedPaper({
          generated_paper_id: generatedId,
          centre_id: centreId.trim().toUpperCase(),
          subject_code: subjectCode.trim().toUpperCase(),
          subject: subject.trim(),
          release_time: releaseTime,
        });
        setMessage(
          `Encrypted manifest paper ${generatedId} assigned as ${res.paper_id} (${res.question_count} questions).`
        );
      } else {
        const questions = customQuestionsText
          .split(/\r?\n/)
          .map((q) => q.trim())
          .filter(Boolean);
        const res = await secureApi.createCustomPaper({
          centre_id: centreId.trim().toUpperCase(),
          subject_code: subjectCode.trim().toUpperCase(),
          subject: subject.trim(),
          questions,
          release_time: releaseTime,
        });
        setMessage(
          `Encrypted custom paper created: ${res.paper_id} (${res.question_count} questions).`
        );
        setCustomQuestionsText('');
      }
      await refresh();
    });
  }

  async function handleApprove(paperId: string) {
    await run(async () => {
      const res = await secureApi.approvePaper(paperId);
      setMessage(
        `Approval share submitted by Trustee ${res.trustee_id}. Quorum status: ${res.approvals}/3.`
      );
      await refresh();
    });
  }

  async function handleRetrieve(paperId: string) {
    setReleased(null);
    await run(async () => {
      const res = await secureApi.retrievePaper(paperId);
      setReleased(res.paper);
      setMessage(`Paper ${paperId} decrypted successfully with ${res.approval_count}/3 approvals.`);
      await refresh();
    });
  }

  async function handleViewApprovals(paperId: string) {
    await run(async () => {
      const res = await secureApi.approvalStatus(paperId);
      setApprovalDetails(res);
    });
  }

  async function handleRegisterCentre(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      const res = await secureApi.registerCentre({
        institution_name: newInstName.trim(),
        institution_type: newInstType,
        ...(newCentreCode.trim() ? { centre_id: newCentreCode.trim().toUpperCase() } : {}),
      });
      setNewInstName('');
      setNewCentreCode('');
      setCentreId(res.centre.centre_id);
      setMessage(
        `Registered examination centre ${res.centre.centre_id} for ${res.centre.institution_name} (${res.centre.institution_type}).`
      );
      const cenRes = await secureApi.listCentres(centreSearch, 200);
      setCentres(cenRes.centres);
      await refresh();
    });
  }

  async function handleRegisterTrustee(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      const res = await secureApi.registerTrustee({
        name: trusteeName.trim(),
        email: trusteeEmail.trim(),
        password: trusteePassword,
      });
      setTrusteeName('');
      setTrusteeEmail('');
      setTrusteePassword('');
      setMessage(
        `Registered Trustee ${res.trustee.name} (${res.trustee.email}). They can now sign in from the login portal.`
      );
      await refresh();
    });
  }

  async function handleProvisionAccount(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      const cleanCode = provCentreCode.trim().toUpperCase();
      const created = await secureApi.provisionAccount({
        name: provName.trim(),
        email: provEmail.trim(),
        password: provPassword,
        role: provRole as UserRole,
        ...(provRole === 'centre'
          ? {
              institution_name: provInstName.trim(),
              institution_type: provInstType,
              ...(cleanCode ? { centre_id: cleanCode } : {}),
            }
          : {}),
      });
      setProvName('');
      setProvEmail('');
      setProvPassword('');
      setProvInstName('');
      setProvCentreCode('');
      setMessage(
        `Provisioned ${created.user.role} login for ${created.user.email}${
          created.user.centre_id ? ` (${created.user.centre_id})` : ''
        }.`
      );
      await refresh();
    });
  }

  const selectedVtuMeta = vtuPapers.find((p) => p.paper_id === vtuPaperId);

  const navItems: Array<{
    id: WorkspaceSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, visible: true },
    { id: 'papers', label: 'VTU & Sealed Papers', icon: FileText, visible: true },
    { id: 'quorum', label: 'Trustee Quorum', icon: Users, visible: true },
    {
      id: 'centres',
      label: 'Exam Centres',
      icon: Building2,
      visible: user.role === 'admin' || user.role === 'trustee',
    },
    {
      id: 'retrieval',
      label: 'Centre & Release',
      icon: Radio,
      visible: user.role === 'centre' || user.role === 'admin',
    },
    {
      id: 'offline',
      label: 'Offline Access',
      icon: WifiOff,
      visible: user.role === 'centre' || user.role === 'admin',
    },
    {
      id: 'investigation',
      label: 'Leak Investigation',
      icon: Search,
      visible: user.role === 'admin',
    },
    {
      id: 'audit-logs',
      label: 'Audit Logs',
      icon: Activity,
      visible: user.role === 'admin',
    },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full w-[260px] bg-[var(--gp-sidebar)] border-r border-[var(--gp-border)]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--gp-border)] shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[var(--gp-accent)] flex items-center justify-center text-[var(--gp-accent-fg)] shrink-0">
            <Shield className="w-4 h-4 stroke-[2.25]" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-[var(--gp-text)] whitespace-nowrap">
            GhostPaper
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-lg text-[var(--gp-text-subtle)] hover:text-[var(--gp-text)]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Workspace sections" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileMenuOpen(false);
                }}
                aria-current={active ? 'page' : undefined}
                className={`gp-pop-nav w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--gp-wood-tint)] text-[var(--gp-accent-ink)] font-semibold border border-[var(--gp-accent)]/50'
                    : 'text-[var(--gp-text-muted)] font-medium hover:text-[var(--gp-text)] hover:bg-[var(--gp-elevated)] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'quorum' && (overview?.metrics.pending_quorum ?? 0) > 0 && (
                  <span className="font-mono text-xs text-[var(--gp-warn)] tabular-nums">
                    {overview?.metrics.pending_quorum}
                  </span>
                )}
              </button>
            );
          })}
      </nav>

      <div className="p-4 border-t border-[var(--gp-border)] bg-[var(--gp-well)] space-y-1">
        <div className="text-xs font-semibold text-[var(--gp-text)] truncate">{user.name}</div>
        <div className="text-xs font-mono text-[var(--gp-accent-ink)] truncate">
          {user.role.toUpperCase()}
          {user.centre_id ? ` · ${user.centre_id}` : ''}
        </div>
        {user.institution_name && (
          <div className="text-[11px] text-[var(--gp-text-muted)] truncate">
            {user.institution_name} ({user.institution_type})
          </div>
        )}
        <div className="text-[11px] text-[var(--gp-text-subtle)] truncate">{user.email}</div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen gp-obsidian-grid text-[var(--gp-text)] flex">
      <aside className="hidden lg:block shrink-0">{sidebarContent}</aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bordered College Examination Helpline Strip */}
        <HelplineBanner
          helpline={helpline}
          canEdit={user.role === 'admin'}
          onEditClick={() => setHelplineEditorOpen((prev) => !prev)}
        />

        {/* Workspace Top Bar with Top-Right Dark/Light Theme Switcher & App Install */}
        <header className="h-16 bg-[var(--gp-sidebar)]/95 border-b border-[var(--gp-border)] px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-[var(--gp-text-subtle)] hover:text-[var(--gp-text)] cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[var(--gp-text-subtle)] hidden sm:inline whitespace-nowrap">
                GhostPaper
              </span>
              <span className="text-[var(--gp-border-strong)] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display text-base font-bold text-[var(--gp-text)] truncate">
                {SECTION_LABELS[section]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              disabled={busy}
              onClick={() => void run(refresh)}
              className="gp-pop-btn h-9 px-3 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-xs font-semibold text-[var(--gp-text)] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
              <span className="hidden sm:inline">Sync</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={onSignOut}
              className="gp-pop-btn h-9 px-3 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-danger)]/70 text-xs font-semibold text-[var(--gp-text)] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>

            <ThemeToggleButton />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {/* Expandable Admin College Helpline Editor */}
          {helplineEditorOpen && user.role === 'admin' && (
            <form
              onSubmit={handleSaveHelpline}
              className="gp-surface-card rounded-2xl p-6 border-[var(--gp-accent)]/50 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <PhoneCall className="w-5 h-5 text-[var(--gp-accent-ink)]" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--gp-text)]">
                      College Examination Helpline Details
                    </h2>
                    <p className="text-xs text-[var(--gp-text-subtle)]">
                      Fill your college or university support phone, email, and exam-day hours to
                      display in the bordered top strip.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setHelplineEditorOpen(false)}
                  className="text-xs text-[var(--gp-text-subtle)] hover:text-[var(--gp-text)] cursor-pointer"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <label className="block space-y-1 text-xs font-semibold text-[var(--gp-text-muted)]">
                  <span>College / Desk Name</span>
                  <input
                    type="text"
                    value={hlTitle}
                    onChange={(e) => setHlTitle(e.target.value)}
                    placeholder="e.g. VTU Exam Control Desk"
                    maxLength={120}
                    className="w-full h-10 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                  />
                </label>

                <label className="block space-y-1 text-xs font-semibold text-[var(--gp-text-muted)]">
                  <span>Helpline Phone</span>
                  <input
                    type="text"
                    value={hlPhone}
                    onChange={(e) => setHlPhone(e.target.value)}
                    placeholder="e.g. +91-80-2345-6789"
                    maxLength={40}
                    className="w-full h-10 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3 font-mono text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                  />
                </label>

                <label className="block space-y-1 text-xs font-semibold text-[var(--gp-text-muted)]">
                  <span>Helpline Email</span>
                  <input
                    type="email"
                    value={hlEmail}
                    onChange={(e) => setHlEmail(e.target.value)}
                    placeholder="examcell@college.edu"
                    maxLength={160}
                    className="w-full h-10 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                  />
                </label>

                <label className="block space-y-1 text-xs font-semibold text-[var(--gp-text-muted)]">
                  <span>Support Hours</span>
                  <input
                    type="text"
                    value={hlHours}
                    onChange={(e) => setHlHours(e.target.value)}
                    placeholder="e.g. 07:30 AM – 06:00 PM IST"
                    maxLength={80}
                    className="w-full h-10 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs font-semibold text-[var(--gp-text-muted)]">
                <span>Additional Exam Centre Note (Optional)</span>
                <input
                  type="text"
                  value={hlNotes}
                  onChange={(e) => setHlNotes(e.target.value)}
                  placeholder="Emergency chief superintendent escalation note"
                  maxLength={240}
                  className="w-full h-10 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                />
              </label>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setHelplineEditorOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-well)] text-xs font-semibold text-[var(--gp-text-muted)] hover:text-[var(--gp-text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] text-xs font-semibold cursor-pointer"
                >
                  Save College Helpline
                </button>
              </div>
            </form>
          )}

          {error && (
            <div
              role="alert"
              className="bg-[var(--gp-danger)]/10 border border-[var(--gp-danger)]/40 text-[var(--gp-danger)] rounded-xl p-4 text-xs"
            >
              {error}
            </div>
          )}

          {message && (
            <div className="bg-[var(--gp-success)]/10 border border-[var(--gp-success)]/35 text-[var(--gp-success)] rounded-xl p-4 text-xs">
              {message}
            </div>
          )}

          {/* OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  ['Visible Papers', overview?.metrics.visible_papers ?? papers.length, 'Assigned scope'],
                  ['Locked Custody', overview?.metrics.locked_papers ?? 0, 'Awaiting release'],
                  ['Ready to Unlock', overview?.metrics.ready_to_release ?? 0, 'Quorum verified'],
                  ['Released Papers', overview?.metrics.released_papers ?? 0, 'Decrypted by centre'],
                ].map(([label, val, sub]) => (
                  <div key={String(label)} className="gp-surface-card gp-pop-card rounded-2xl p-5">
                    <div className="text-xs text-[var(--gp-text-subtle)]">{label}</div>
                    <div className="font-mono text-3xl font-bold text-[var(--gp-text)] mt-1.5 tabular-nums">
                      {val}
                    </div>
                    <div className="text-xs text-[var(--gp-accent-ink)] mt-1">{sub}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                <section className="xl:col-span-6 gp-surface-card rounded-2xl p-6 space-y-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[var(--gp-text)]">
                        Custody &amp; Release Pipeline
                      </h2>
                      <p className="text-xs text-[var(--gp-text-subtle)] mt-0.5">
                        Cryptographic sealing, quorum approval progress, and centre release status
                      </p>
                    </div>
                    <KeyRound className="w-5 h-5 text-[var(--gp-accent-ink)]" />
                  </div>

                  <div className="space-y-3">
                    <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-[var(--gp-text)]">
                          Papers Awaiting Quorum
                        </div>
                        <div className="text-[var(--gp-text-subtle)] mt-0.5">
                          Sealed envelopes requiring additional trustee verification
                        </div>
                      </div>
                      <span className="font-mono text-xl font-bold text-[var(--gp-warn)] tabular-nums">
                        {overview?.metrics.pending_quorum ?? 0}
                      </span>
                    </div>

                    <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-[var(--gp-text)]">
                          Quorum Met &amp; Scheduled
                        </div>
                        <div className="text-[var(--gp-text-subtle)] mt-0.5">
                          Threshold verified; awaiting centre retrieval window
                        </div>
                      </div>
                      <span className="font-mono text-xl font-bold text-[var(--gp-success)] tabular-nums">
                        {overview?.metrics.ready_to_release ?? 0}
                      </span>
                    </div>

                    <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-[var(--gp-text)]">
                          Decrypted by Centres
                        </div>
                        <div className="text-[var(--gp-text-subtle)] mt-0.5">
                          Papers released at assigned examination centres
                        </div>
                      </div>
                      <span className="font-mono text-xl font-bold text-[var(--gp-accent-ink)] tabular-nums">
                        {overview?.metrics.released_papers ?? 0}
                      </span>
                    </div>
                  </div>
                </section>

                <section className="xl:col-span-6 gp-surface-card rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[var(--gp-text)]">
                        VTU 8th Sem &amp; Examination Operations
                      </h2>
                      <p className="text-xs text-[var(--gp-text-subtle)] mt-0.5">
                        Model paper catalogue, question bank, and registered colleges
                      </p>
                    </div>
                    <ShieldCheck className="w-5 h-5 text-[var(--gp-accent-ink)]" />
                  </div>

                  <div className="grid grid-cols-2 gap-3.5 text-xs">
                    <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4">
                      <div className="text-[var(--gp-text-subtle)]">VTU 8th Sem Sets</div>
                      <div className="font-mono text-xl font-bold text-[var(--gp-accent-ink)] mt-1 tabular-nums">
                        {vtuPapers.length || vtuSubjects.length || 14}
                      </div>
                      <div className="text-[11px] text-[var(--gp-text-subtle)] mt-0.5">
                        2018 · 2021 · 2022 Schemes
                      </div>
                    </div>
                    <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4">
                      <div className="text-[var(--gp-text-subtle)]">Manifest Bank Papers</div>
                      <div className="font-mono text-xl font-bold text-[var(--gp-text)] mt-1 tabular-nums">
                        {overview?.metrics.generated_catalogue_size.toLocaleString() ?? '500'}
                      </div>
                      <div className="text-[11px] text-[var(--gp-text-subtle)] mt-0.5">
                        {overview?.metrics.question_bank_size.toLocaleString() ?? '3,000'} items
                      </div>
                    </div>
                    <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4">
                      <div className="text-[var(--gp-text-subtle)]">Institution Centres</div>
                      <div className="font-mono text-xl font-bold text-[var(--gp-success)] mt-1 tabular-nums">
                        {overview?.metrics.registered_centres.toLocaleString() ?? '500'}
                      </div>
                      <div className="text-[11px] text-[var(--gp-text-subtle)] mt-0.5">
                        {overview?.metrics.institution_centres ?? 0} custom colleges added
                      </div>
                    </div>
                    {user.role === 'admin' ? (
                      <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4">
                        <div className="text-[var(--gp-text-subtle)]">Audit Events</div>
                        <div className="font-mono text-xl font-bold text-[var(--gp-text)] mt-1 tabular-nums">
                          {overview?.metrics.audit_events ?? 0}
                        </div>
                      </div>
                    ) : (
                      <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4">
                        <div className="text-[var(--gp-text-subtle)]">Active Workspace</div>
                        <div className="font-mono text-xl font-bold text-[var(--gp-text)] mt-1 uppercase">
                          {user.role}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSection('papers')}
                      className="gp-pop-btn px-4 py-2 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] text-[var(--gp-accent-fg)] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Manage VTU &amp; Sealed Papers
                    </button>
                    {user.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => setSection('quorum')}
                        className="gp-pop-btn px-4 py-2 rounded-xl border border-[var(--gp-accent)]/50 bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-xs font-semibold text-[var(--gp-accent-ink)] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Register &amp; Manage Trustees
                      </button>
                    )}
                    {user.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => setHelplineEditorOpen(true)}
                        className="gp-pop-btn px-4 py-2 rounded-xl border border-[var(--gp-accent)]/50 bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-xs font-semibold text-[var(--gp-accent-ink)] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Configure College Helpline
                      </button>
                    )}
                    {(user.role === 'admin' || user.role === 'trustee') && (
                      <button
                        type="button"
                        onClick={() => setSection('centres')}
                        className="gp-pop-btn px-4 py-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-xs font-semibold text-[var(--gp-text)] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Manage Institution Centres
                      </button>
                    )}
                    {(user.role === 'admin' || user.role === 'centre') && (
                      <button
                        type="button"
                        onClick={() => setSection('offline')}
                        className="gp-pop-btn px-4 py-2 rounded-xl border border-[var(--gp-accent)]/50 bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-xs font-semibold text-[var(--gp-accent-ink)] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open Offline Access
                      </button>
                    )}
                    {user.role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => setSection('investigation')}
                        className="gp-pop-btn px-4 py-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-xs font-semibold text-[var(--gp-text)] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open Leak Investigator
                      </button>
                    )}
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ENCRYPTED PAPERS, TRUSTEE QUORUM & ADMIN TRUSTEE REGISTRATION */}
          {(section === 'papers' || section === 'quorum' || section === 'retrieval') && (
            <div className="space-y-6">
              {section === 'quorum' && user.role === 'admin' && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                  <form
                    onSubmit={handleRegisterTrustee}
                    className="xl:col-span-5 gp-surface-card rounded-2xl p-6 space-y-4"
                  >
                    <div className="flex items-center gap-2.5">
                      <UserPlus className="w-5 h-5 text-[var(--gp-accent-ink)]" />
                      <div>
                        <h2 className="font-display text-lg font-bold text-[var(--gp-text)]">
                          Register Trustee Account
                        </h2>
                        <p className="text-xs text-[var(--gp-text-subtle)]">
                          Only Administrators can register Trustees. Trustees sign in using these
                          credentials on the login page.
                        </p>
                      </div>
                    </div>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Trustee Full Name</span>
                      <input
                        type="text"
                        value={trusteeName}
                        onChange={(e) => setTrusteeName(e.target.value)}
                        placeholder="Enter trustee full name"
                        minLength={2}
                        maxLength={100}
                        required
                        disabled={busy}
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Trustee Email</span>
                      <input
                        type="email"
                        value={trusteeEmail}
                        onChange={(e) => setTrusteeEmail(e.target.value)}
                        placeholder="trustee@university.edu"
                        maxLength={254}
                        required
                        disabled={busy}
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Trustee Password (Min 8 characters)</span>
                      <input
                        type="password"
                        value={trusteePassword}
                        onChange={(e) => setTrusteePassword(e.target.value)}
                        placeholder="Assign a strong password"
                        minLength={8}
                        maxLength={1024}
                        required
                        disabled={busy}
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="gp-pop-btn w-full h-11 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] text-xs font-semibold cursor-pointer"
                    >
                      Register Trustee
                    </button>
                  </form>

                  <section className="xl:col-span-7 gp-surface-card rounded-2xl p-6 space-y-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[var(--gp-text)]">
                        Registered Trustees ({registeredTrustees.length})
                      </h2>
                      <p className="text-xs text-[var(--gp-text-subtle)] mt-0.5">
                        Verified key-custody trustees provisioned by the Administrator
                      </p>
                    </div>

                    <div className="overflow-auto max-h-[300px] rounded-xl border border-[var(--gp-border)]">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-[var(--gp-well)] text-[var(--gp-text-subtle)] sticky top-0 border-b border-[var(--gp-border)]">
                          <tr>
                            <th className="p-3 font-semibold">Custody Key</th>
                            <th className="p-3 font-semibold">Name</th>
                            <th className="p-3 font-semibold">Email</th>
                            <th className="p-3 font-semibold text-right">Registered</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--gp-border)]">
                          {registeredTrustees.map((t) => (
                            <tr key={t.user_id} className="gp-pop-row">
                              <td className="p-3 font-mono font-semibold text-[var(--gp-accent-ink)] whitespace-nowrap">
                                Share #{t.trustee_id ?? '—'}
                              </td>
                              <td className="p-3 font-medium text-[var(--gp-text)]">{t.name}</td>
                              <td className="p-3 font-mono text-[var(--gp-text-muted)]">
                                {t.email}
                              </td>
                              <td className="p-3 font-mono text-[var(--gp-text-subtle)] text-right whitespace-nowrap tabular-nums">
                                {new Date(t.created_at).toLocaleDateString()}
                              </td>
                            </tr>
                          ))}
                          {registeredTrustees.length === 0 && (
                            <tr>
                              <td colSpan={4} className="p-6 text-center text-[var(--gp-text-subtle)]">
                                No trustees registered yet. Use the form on the left to add a trustee.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              )}

              {section === 'papers' && user.role === 'admin' && (
                <form
                  onSubmit={handleCreatePaper}
                  className="gp-surface-card rounded-2xl p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-bold text-[var(--gp-text)]">
                        Create &amp; Seal VTU 8th Sem Examination Paper
                      </h2>
                      <p className="text-xs text-[var(--gp-text-subtle)] mt-1">
                        Encrypt authentic VTU 8th Semester model papers or custom questions with
                        AES-256-GCM and distribute Shamir shares to the trustee quorum.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 p-1 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl">
                      <button
                        type="button"
                        onClick={() => setCreateMode('vtu')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          createMode === 'vtu'
                            ? 'bg-[var(--gp-accent)] text-[var(--gp-accent-fg)]'
                            : 'text-[var(--gp-text-muted)] hover:text-[var(--gp-text)]'
                        }`}
                      >
                        VTU 8th Sem Model Papers ({vtuPapers.length || 14})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateMode('generated')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          createMode === 'generated'
                            ? 'bg-[var(--gp-accent)] text-[var(--gp-accent-fg)]'
                            : 'text-[var(--gp-text-muted)] hover:text-[var(--gp-text)]'
                        }`}
                      >
                        Manifest Bank (500)
                      </button>
                      <button
                        type="button"
                        onClick={() => setCreateMode('custom')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          createMode === 'custom'
                            ? 'bg-[var(--gp-accent)] text-[var(--gp-accent-fg)]'
                            : 'text-[var(--gp-text-muted)] hover:text-[var(--gp-text)]'
                        }`}
                      >
                        Custom Questions
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
                    {createMode === 'vtu' && (
                      <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)] lg:col-span-2">
                        <span>VTU 8th Sem Model Paper</span>
                        <select
                          value={vtuPaperId}
                          onChange={(e) => handleSelectVtuPaper(e.target.value)}
                          required
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                        >
                          {vtuPapers.map((p) => (
                            <option key={p.paper_id} value={p.paper_id}>
                              {p.subject_code} · {p.subject_name} ({p.branch} · {p.scheme})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {createMode === 'generated' && (
                      <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                        <span>Manifest Paper</span>
                        <select
                          value={generatedId}
                          onChange={(e) => setGeneratedId(e.target.value)}
                          required
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                        >
                          {generated.map((p) => (
                            <option key={p.paper_id} value={p.paper_id}>
                              {p.paper_id} · {p.question_count} Qs · {p.total_marks} marks
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Subject Code (VTU)</span>
                      <input
                        list="vtu-subject-codes"
                        value={subjectCode}
                        onChange={(e) => handlePickVtuSubject(e.target.value.toUpperCase())}
                        placeholder="18CS81"
                        maxLength={24}
                        required
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 font-mono text-sm text-[var(--gp-accent-ink)] outline-none focus:border-[var(--gp-accent)]"
                      />
                      <datalist id="vtu-subject-codes">
                        {vtuSubjects.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.name} ({s.branch} · {s.scheme})
                          </option>
                        ))}
                      </datalist>
                    </label>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Subject Name</span>
                      <input
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        required
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Examination Centre</span>
                      <div className="relative">
                        <Building2 className="w-4 h-4 text-[var(--gp-text-subtle)] absolute left-3 top-3.5" />
                        <input
                          list="centres-datalist"
                          value={centreId}
                          onChange={(e) => setCentreId(e.target.value.toUpperCase())}
                          required
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl pl-9 pr-3 font-mono text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                        />
                        <datalist id="centres-datalist">
                          {centres.map((c) => (
                            <option key={c.centre_id} value={c.centre_id}>
                              {c.custom
                                ? `${c.institution_name} (${c.institution_type})`
                                : c.centre_name}
                            </option>
                          ))}
                        </datalist>
                      </div>
                    </label>

                    {createMode !== 'vtu' && (
                      <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                        <span>Release Delay (minutes)</span>
                        <input
                          type="number"
                          min="0"
                          max="1440"
                          value={delay}
                          onChange={(e) => setDelay(Number(e.target.value))}
                          required
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 font-mono text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                        />
                      </label>
                    )}
                  </div>

                  {createMode === 'vtu' && (
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                      <div className="md:col-span-3 rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] px-4 py-3 text-xs text-[var(--gp-text-muted)] flex flex-wrap items-center gap-x-5 gap-y-1.5">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[var(--gp-accent-ink)]">
                          <BookOpen className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
                          <span>{selectedVtuMeta?.paper_id ?? vtuPaperId}</span>
                        </span>
                        <span>
                          Branch:{' '}
                          <strong className="text-[var(--gp-text)]">
                            {selectedVtuMeta?.branch ?? 'CSE / ISE'}
                          </strong>
                        </span>
                        <span>
                          Scheme:{' '}
                          <strong className="text-[var(--gp-text)]">
                            {selectedVtuMeta?.scheme ?? '2018 CBCS'}
                          </strong>
                        </span>
                        <span>
                          Questions:{' '}
                          <strong className="font-mono text-[var(--gp-text)]">
                            {selectedVtuMeta?.question_count ?? 15} (Modules 1–5 ·{' '}
                            {selectedVtuMeta?.total_marks ?? 100} Marks)
                          </strong>
                        </span>
                        <span className="text-[var(--gp-text-subtle)]">
                          Source: {selectedVtuMeta?.source ?? 'VTU Model Question Paper Repository'}
                        </span>
                      </div>

                      <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                        <span>Release Delay (minutes)</span>
                        <input
                          type="number"
                          min="0"
                          max="1440"
                          value={delay}
                          onChange={(e) => setDelay(Number(e.target.value))}
                          required
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 font-mono text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                        />
                      </label>
                    </div>
                  )}

                  {createMode === 'custom' && (
                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Examination Questions (one question per line)</span>
                      <textarea
                        rows={5}
                        value={customQuestionsText}
                        onChange={(e) => setCustomQuestionsText(e.target.value)}
                        placeholder="Module 1: Explain VTU 8th semester syllabus topic..."
                        required
                        className="w-full bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl p-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>
                  )}

                  <button
                    type="submit"
                    disabled={
                      busy ||
                      (createMode === 'vtu' && vtuPapers.length === 0) ||
                      (createMode === 'generated' && generated.length === 0)
                    }
                    className="gp-pop-btn px-5 py-2.5 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Encrypt and Assign Paper
                  </button>
                </form>
              )}

              {/* Live Paper Ledger */}
              <section className="gp-surface-card rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[var(--gp-text)]">
                      {user.role === 'centre'
                        ? `Assigned Papers for ${user.centre_id}`
                        : 'Sealed Examination Papers'}
                    </h2>
                    <p className="text-xs text-[var(--gp-text-subtle)] mt-0.5 tabular-nums">
                      {lastSync
                        ? `Last synchronized at ${lastSync.toLocaleTimeString()} · Auto-sync active`
                        : 'Connecting to backend...'}
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[var(--gp-border)]">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-[var(--gp-well)] text-[var(--gp-text-subtle)] border-b border-[var(--gp-border)]">
                      <tr>
                        {[
                          'Paper ID',
                          'Code & Subject',
                          'Centre',
                          'Release Window',
                          'Quorum',
                          'Status',
                          'Actions',
                        ].map((label) => (
                          <th key={label} className="p-3.5 font-semibold whitespace-nowrap">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--gp-border)]">
                      {papers.map((p) => {
                        const releaseReached = Date.parse(p.release_time) <= Date.now();
                        return (
                          <tr key={p.paper_id} className="gp-pop-row">
                            <td className="p-3.5 font-mono font-semibold text-[var(--gp-text)] whitespace-nowrap">
                              {p.paper_id}
                            </td>
                            <td className="p-3.5 text-[var(--gp-text-muted)]">
                              {p.subject_code && (
                                <span className="font-mono font-semibold text-[var(--gp-accent-ink)] mr-2">
                                  [{p.subject_code}]
                                </span>
                              )}
                              <span>{p.subject}</span>
                            </td>
                            <td className="p-3.5">
                              <div className="font-mono text-[var(--gp-text)] whitespace-nowrap">
                                {p.centre_id}
                              </div>
                              {p.institution_name && (
                                <div className="text-[11px] text-[var(--gp-text-subtle)] whitespace-nowrap">
                                  {p.institution_name} · {p.institution_type}
                                </div>
                              )}
                            </td>
                            <td className="p-3.5 font-mono text-[var(--gp-text-muted)] whitespace-nowrap tabular-nums">
                              {new Date(p.release_time).toLocaleString()}
                            </td>
                            <td className="p-3.5 font-mono font-semibold whitespace-nowrap tabular-nums">
                              <span
                                className={
                                  p.approval_count >= 3
                                    ? 'text-[var(--gp-success)]'
                                    : 'text-[var(--gp-warn)]'
                                }
                              >
                                {p.approval_count}/3
                              </span>
                            </td>
                            <td className="p-3.5 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1.5 font-semibold ${
                                  p.status === 'RELEASED'
                                    ? 'text-[var(--gp-success)]'
                                    : 'text-[var(--gp-warn)]'
                                }`}
                              >
                                {p.status === 'RELEASED' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5" />
                                )}
                                <span>{p.status}</span>
                              </span>
                            </td>
                            <td className="p-3.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleViewApprovals(p.paper_id)}
                                  className="gp-pop-btn px-3 py-1.5 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-[var(--gp-text)] font-semibold whitespace-nowrap cursor-pointer"
                                >
                                  Quorum Details
                                </button>

                                {user.role === 'trustee' && p.status === 'LOCKED' && (
                                  <button
                                    type="button"
                                    disabled={busy || Boolean(p.approved_by_me)}
                                    onClick={() => void handleApprove(p.paper_id)}
                                    className="gp-pop-btn px-3 py-1.5 rounded-lg bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] font-semibold whitespace-nowrap cursor-pointer"
                                  >
                                    {p.approved_by_me ? 'Signed' : 'Approve Share'}
                                  </button>
                                )}

                                {user.role === 'centre' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleRetrieve(p.paper_id)}
                                    className="gp-pop-btn px-3 py-1.5 rounded-lg bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] font-semibold whitespace-nowrap cursor-pointer"
                                  >
                                    {p.approval_count < 3
                                      ? 'Attempt Unlock (Needs 3/3)'
                                      : !releaseReached
                                        ? 'Attempt Unlock (Scheduled)'
                                        : 'Decrypt & Retrieve'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {papers.length === 0 && (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-[var(--gp-text-subtle)]">
                            {user.role === 'admin'
                              ? 'No encrypted papers yet. Create one using the form above.'
                              : 'No examination papers currently assigned in your scope.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Quorum Details Drawer */}
              {approvalDetails && (
                <section className="gp-surface-card rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-bold text-[var(--gp-text)]">
                        Trustee Quorum Breakdown · {approvalDetails.paper_id}
                      </h3>
                      <p className="text-xs text-[var(--gp-text-subtle)] mt-0.5 tabular-nums">
                        {approvalDetails.approval_count} of {approvalDetails.required_approvals}{' '}
                        required approvals recorded · Status: {approvalDetails.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setApprovalDetails(null)}
                      className="text-xs text-[var(--gp-text-subtle)] hover:text-[var(--gp-text)] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>

                  {approvalDetails.approvals.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {approvalDetails.approvals.map((record, idx) => (
                        <div
                          key={record.trustee_id}
                          className="gp-pop-card rounded-xl p-4 border bg-[var(--gp-success)]/10 border-[var(--gp-success)]/40"
                        >
                          <div className="font-mono text-xs font-bold text-[var(--gp-text)]">
                            Quorum Share #{idx + 1}
                          </div>
                          <div className="text-xs font-semibold mt-1 text-[var(--gp-success)]">
                            Verified &amp; Recorded
                          </div>
                          <div className="font-mono text-[11px] text-[var(--gp-text-subtle)] mt-1 tabular-nums">
                            {new Date(record.approved_at).toLocaleTimeString()}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl p-4 border bg-[var(--gp-well)] border-[var(--gp-border)] text-xs text-[var(--gp-text-subtle)]">
                      No trustee approvals recorded yet for this examination paper.
                    </div>
                  )}
                </section>
              )}

              {/* Decrypted Paper Viewer */}
              {released && user.role === 'centre' && (
                <section className="gp-surface-card rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gp-border)] pb-4">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-[var(--gp-text)]">
                        {released.subject_code ? `[${released.subject_code}] ` : ''}
                        {released.subject}
                      </h2>
                      <p className="font-mono text-xs text-[var(--gp-success)] mt-1">
                        {released.paper_id} · Centre {released.centre_id} ·{' '}
                        {released.questions.length} Questions Decrypted
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReleased(null)}
                      className="px-4 py-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-well)] text-xs font-semibold text-[var(--gp-text)] hover:border-[var(--gp-accent)] cursor-pointer"
                    >
                      Close Paper
                    </button>
                  </div>

                  <ol className="list-decimal pl-6 space-y-2 text-sm text-[var(--gp-text-muted)]">
                    {released.questions.map((question, idx) => (
                      <li key={idx} className="gp-pop-row rounded-lg px-2.5 py-1.5 leading-relaxed">
                        {question}
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {section === 'retrieval' && (user.role === 'centre' || user.role === 'admin') && (
                <SecureOfflineTools user={user} papers={papers} />
              )}
            </div>
          )}

          {/* DEDICATED OFFLINE INSTITUTE ACCESS */}
          {section === 'offline' && (user.role === 'centre' || user.role === 'admin') && (
            <SecureOfflineTools user={user} papers={papers} />
          )}

          {/* EXAM CENTRES */}
          {section === 'centres' && (user.role === 'admin' || user.role === 'trustee') && (
            <div className="space-y-6">
              {user.role === 'admin' && (
                <form
                  onSubmit={handleRegisterCentre}
                  className="gp-surface-card rounded-2xl p-6 space-y-5"
                >
                  <div>
                    <h2 className="font-display text-xl font-bold text-[var(--gp-text)]">
                      Register Examination Centre
                    </h2>
                    <p className="text-xs text-[var(--gp-text-subtle)] mt-1">
                      Register examination centres for a College, University, or Institute.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Institution Type</span>
                      <select
                        value={newInstType}
                        onChange={(e) => setNewInstType(e.target.value as InstitutionType)}
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                      >
                        <option value="College">College</option>
                        <option value="University">University</option>
                        <option value="Institute">Institute</option>
                      </select>
                    </label>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>{newInstType} Name</span>
                      <input
                        type="text"
                        value={newInstName}
                        onChange={(e) => setNewInstName(e.target.value)}
                        placeholder={`e.g. National ${newInstType} of Engineering`}
                        minLength={2}
                        maxLength={120}
                        required
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Centre Code (Optional)</span>
                      <input
                        type="text"
                        value={newCentreCode}
                        onChange={(e) => setNewCentreCode(e.target.value.toUpperCase())}
                        placeholder="Auto-assigned if blank"
                        maxLength={32}
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 font-mono text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="gp-pop-btn px-5 py-2.5 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Add Examination Centre
                  </button>
                </form>
              )}

              {user.role === 'admin' && (
                <form
                  onSubmit={handleProvisionAccount}
                  className="gp-surface-card rounded-2xl p-6 space-y-5"
                >
                  <div>
                    <h2 className="font-display text-xl font-bold text-[var(--gp-text)]">
                      Provision Examination Centre or Administrator Login
                    </h2>
                    <p className="text-xs text-[var(--gp-text-subtle)] mt-1">
                      Issue sign-in credentials for College, University, or Institute examination
                      operators (login-only portal).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Account Role</span>
                      <select
                        value={provRole}
                        onChange={(e) => setProvRole(e.target.value as 'centre' | 'admin')}
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                      >
                        <option value="centre">Examination Centre Operator</option>
                        <option value="admin">Co-Administrator</option>
                      </select>
                    </label>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Operator Full Name</span>
                      <input
                        type="text"
                        value={provName}
                        onChange={(e) => setProvName(e.target.value)}
                        placeholder="Full name"
                        minLength={2}
                        maxLength={100}
                        required
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Login Email</span>
                      <input
                        type="email"
                        value={provEmail}
                        onChange={(e) => setProvEmail(e.target.value)}
                        placeholder="centre@college.edu"
                        maxLength={254}
                        required
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>

                    <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                      <span>Password (Min 8 chars)</span>
                      <input
                        type="password"
                        value={provPassword}
                        onChange={(e) => setProvPassword(e.target.value)}
                        placeholder="Strong password"
                        minLength={8}
                        maxLength={1024}
                        required
                        className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                      />
                    </label>
                  </div>

                  {provRole === 'centre' && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                        <span>Institution Type</span>
                        <select
                          value={provInstType}
                          onChange={(e) => setProvInstType(e.target.value as InstitutionType)}
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                        >
                          <option value="College">College</option>
                          <option value="University">University</option>
                          <option value="Institute">Institute</option>
                        </select>
                      </label>

                      <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                        <span>{provInstType} Name</span>
                        <input
                          type="text"
                          value={provInstName}
                          onChange={(e) => setProvInstName(e.target.value)}
                          placeholder={`Enter ${provInstType.toLowerCase()} name`}
                          minLength={2}
                          maxLength={120}
                          required
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                        />
                      </label>

                      <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                        <span>Centre Code (Optional)</span>
                        <input
                          type="text"
                          value={provCentreCode}
                          onChange={(e) => setProvCentreCode(e.target.value.toUpperCase())}
                          placeholder="Auto-assigned if blank"
                          maxLength={32}
                          className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 font-mono text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                        />
                      </label>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="gp-pop-btn px-5 py-2.5 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Provision Login Account
                  </button>
                </form>
              )}

              <section className="gp-surface-card rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[var(--gp-text)]">
                      Registered Colleges, Universities &amp; Institutes
                    </h2>
                    <p className="text-xs text-[var(--gp-text-subtle)] mt-0.5">
                      Custom institution centres appear first in the directory
                    </p>
                  </div>
                  <input
                    type="search"
                    value={centreSearch}
                    onChange={(e) => setCentreSearch(e.target.value)}
                    placeholder="Search institution or code..."
                    className="h-9 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-lg px-3 text-xs text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                  />
                </div>

                <div className="overflow-auto max-h-[460px] rounded-xl border border-[var(--gp-border)]">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-[var(--gp-well)] text-[var(--gp-text-subtle)] sticky top-0 border-b border-[var(--gp-border)]">
                      <tr>
                        <th className="p-3 font-semibold">Centre Code</th>
                        <th className="p-3 font-semibold">Institution</th>
                        <th className="p-3 font-semibold">Type</th>
                        <th className="p-3 font-semibold">Assigned Papers</th>
                        {user.role === 'admin' && <th className="p-3 font-semibold">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--gp-border)]">
                      {centres
                        .filter((c) => {
                          const q = centreSearch.trim().toLowerCase();
                          if (!q) return true;
                          return `${c.centre_id} ${c.institution_name} ${c.institution_type}`
                            .toLowerCase()
                            .includes(q);
                        })
                        .map((c) => (
                          <tr key={c.centre_id} className="gp-pop-row">
                            <td className="p-3 font-mono font-semibold text-[var(--gp-accent-ink)] whitespace-nowrap">
                              {c.centre_id}
                            </td>
                            <td className="p-3 text-[var(--gp-text)] font-medium">
                              {c.institution_name}
                            </td>
                            <td className="p-3 text-[var(--gp-text-muted)] whitespace-nowrap">
                              {c.institution_type}
                            </td>
                            <td className="p-3 font-mono text-[var(--gp-text)] tabular-nums">
                              {c.assigned_papers}
                            </td>
                            {user.role === 'admin' && (
                              <td className="p-3 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCentreId(c.centre_id);
                                    setSection('papers');
                                  }}
                                  className="gp-pop-btn px-3 py-1 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-[var(--gp-text)] font-semibold cursor-pointer"
                                >
                                  Assign Paper
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* LEAK INVESTIGATION */}
          {section === 'investigation' && user.role === 'admin' && (
            <SecureAdminTools mode="investigation" />
          )}

          {/* AUDIT LOGS */}
          {section === 'audit-logs' && user.role === 'admin' && <SecureAdminTools mode="audit" />}
        </main>
      </div>
    </div>
  );
}
