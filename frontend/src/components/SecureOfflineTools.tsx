import React, { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Download,
  Eye,
  EyeOff,
  FileKey2,
  HardDriveDownload,
  LockKeyhole,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  secureApi,
  type SecurePaper,
  type SecureUser,
} from '../services/secureApi';
import {
  clearAllOfflineData,
  getSavedOfflineToken,
  listSavedOfflineVaults,
  MAX_OFFLINE_TOKEN_BYTES,
  parseOfflineTokenString,
  removeOfflineVault,
  saveOfflineToken,
  saveOfflineVault,
  unlockOfflineVaultPaper,
  utf8ByteLength,
  type OfflineDecryptedPaper,
  type OfflineVaultRecord,
} from '../utils/offlineVault';

interface Props {
  user: SecureUser | null;
  papers: SecurePaper[];
  offlineOnly?: boolean;
}

export function SecureOfflineTools({ user, papers, offlineOnly = false }: Props) {
  const scopeCentreId = user?.role === 'centre' ? user.centre_id : null;

  const [browserOffline, setBrowserOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const isOffline = offlineOnly || browserOffline || simulatedOffline;

  // Online Preparation State
  const [paperId, setPaperId] = useState<string>('');
  const [sealPassword, setSealPassword] = useState<string>('');
  const [showSealPassword, setShowSealPassword] = useState<boolean>(false);

  // Saved Offline Vaults & Unlock State
  const [vaults, setVaults] = useState<OfflineVaultRecord[]>(() =>
    listSavedOfflineVaults(scopeCentreId)
  );
  const [selectedVaultId, setSelectedVaultId] = useState<string>(() => {
    const initial = listSavedOfflineVaults(scopeCentreId);
    return initial[0]?.paper_id ?? '';
  });
  const [tokenInput, setTokenInput] = useState<string>(() => {
    const initial = listSavedOfflineVaults(scopeCentreId);
    const firstId = initial[0]?.paper_id;
    return firstId ? getSavedOfflineToken(firstId) ?? '' : '';
  });
  const [unlockPassword, setUnlockPassword] = useState<string>('');
  const [showUnlockPassword, setShowUnlockPassword] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [unlockedPaper, setUnlockedPaper] = useState<OfflineDecryptedPaper | null>(null);

  const [busy, setBusy] = useState<boolean>(false);
  const [message, setMessage] = useState<string>('');
  const [error, setError] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleOnline = () => setBrowserOffline(false);
    const handleOffline = () => setBrowserOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const updated = listSavedOfflineVaults(scopeCentreId);
    setVaults(updated);
    if (!selectedVaultId && updated[0]) {
      setSelectedVaultId(updated[0].paper_id);
      setTokenInput(getSavedOfflineToken(updated[0].paper_id) ?? '');
    }
  }, [scopeCentreId, selectedVaultId]);

  const selectedPaper = papers.find((p) => p.paper_id === paperId) ?? null;
  const selectedVault = vaults.find((v) => v.paper_id === selectedVaultId) ?? vaults[0] ?? null;

  const tokenBytes = utf8ByteLength(tokenInput.trim());
  const tokenWithinLimit = tokenBytes > 0 && tokenBytes <= MAX_OFFLINE_TOKEN_BYTES;

  let parsedTokenPreview: ReturnType<typeof parseOfflineTokenString> | null = null;
  if (tokenInput.trim()) {
    try {
      parsedTokenPreview = parseOfflineTokenString(tokenInput);
    } catch {
      parsedTokenPreview = null;
    }
  }

  function refreshVaultList(preferredPaperId?: string) {
    const nextVaults = listSavedOfflineVaults(scopeCentreId);
    setVaults(nextVaults);
    const targetId = preferredPaperId || selectedVaultId || nextVaults[0]?.paper_id || '';
    if (targetId && nextVaults.some((v) => v.paper_id === targetId)) {
      setSelectedVaultId(targetId);
      const savedTok = getSavedOfflineToken(targetId);
      if (savedTok) setTokenInput(savedTok);
    } else if (nextVaults[0]) {
      setSelectedVaultId(nextVaults[0].paper_id);
      const savedTok = getSavedOfflineToken(nextVaults[0].paper_id);
      setTokenInput(savedTok ?? '');
    } else {
      setSelectedVaultId('');
    }
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveOfflinePackage(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      if (isOffline) {
        throw new Error('Reconnect to the server before preparing a new offline package.');
      }
      if (!paperId) {
        throw new Error('Select an examination paper first.');
      }
      if (!sealPassword) {
        throw new Error('Enter your authorized password to encrypt the offline vault.');
      }

      const bundle = await secureApi.prepareOfflinePackage(paperId, sealPassword);
      const bytes = utf8ByteLength(bundle.token);
      if (bytes > MAX_OFFLINE_TOKEN_BYTES) {
        throw new Error('Generated authorization token exceeded 200 bytes.');
      }

      saveOfflineVault(bundle.vault);
      saveOfflineToken(bundle.paper_id, bundle.token);
      setSealPassword('');
      setTokenInput(bundle.token);
      setUnlockedPaper(null);
      refreshVaultList(bundle.paper_id);
      setMessage(
        `Encrypted offline vault saved locally for ${bundle.centre_id} with a ${bytes}-byte authorization key (<= 200 bytes). Access remains locked until ${new Date(bundle.vault.release_time).toLocaleString()}.`
      );
    });
  }

  async function handleGenerateTokenOnly() {
    await run(async () => {
      if (isOffline) {
        throw new Error('Reconnect to the server before generating a new token.');
      }
      if (!paperId) {
        throw new Error('Select an examination paper first.');
      }

      const result = await secureApi.issueOfflineToken(paperId);
      const bytes = utf8ByteLength(result.token);
      if (bytes > MAX_OFFLINE_TOKEN_BYTES || bytes !== result.total_bytes) {
        throw new Error('Invalid token byte budget.');
      }

      saveOfflineToken(result.paper_id, result.token);
      setTokenInput(result.token);
      setMessage(
        `Compact ${bytes}-byte HMAC-SHA256 authorization token issued and cached (strictly <= 200 bytes).`
      );
    });
  }

  function handleDownloadTokenFile() {
    setError('');
    setMessage('');
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      setError('Generate or load a <= 200-byte authorization token first.');
      return;
    }
    const bytes = utf8ByteLength(trimmed);
    if (bytes > MAX_OFFLINE_TOKEN_BYTES) {
      setError(`Cannot export: ${bytes} bytes exceeds the 200-byte limit.`);
      return;
    }

    const blob = new Blob([trimmed], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const filenameId = parsedTokenPreview?.paperId || selectedVault?.paper_id || 'ghostpaper';
    link.download = `${filenameId}.gpauth`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setMessage(`Downloaded ${filenameId}.gpauth (${bytes} bytes UTF-8).`);
  }

  async function handleUploadTokenFile(event: React.ChangeEvent<HTMLInputElement>) {
    setError('');
    setMessage('');
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (file.size > MAX_OFFLINE_TOKEN_BYTES + 4) {
      setError(
        `File "${file.name}" rejected (${file.size} bytes): authorization files must not exceed 200 bytes.`
      );
      return;
    }

    const text = (await file.text()).trim();
    const bytes = utf8ByteLength(text);
    if (bytes > MAX_OFFLINE_TOKEN_BYTES) {
      setError(
        `File "${file.name}" rejected (${bytes} bytes): exceeds the 200-byte limit.`
      );
      return;
    }

    try {
      const parsed = parseOfflineTokenString(text);
      setTokenInput(parsed.raw);
      if (vaults.some((v) => v.paper_id === parsed.paperId)) {
        setSelectedVaultId(parsed.paperId);
      }
      setMessage(`Loaded ${file.name} (${parsed.bytes} / 200 bytes) for ${parsed.paperId}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid authorization file.');
    }
  }

  function handleLoadCachedToken() {
    setError('');
    setMessage('');
    if (!selectedVault) {
      setError('No saved offline paper selected.');
      return;
    }
    const cached = getSavedOfflineToken(selectedVault.paper_id);
    if (!cached) {
      setError(
        `No cached <= 200-byte token found for ${selectedVault.paper_id}. Upload .gpauth or paste token.`
      );
      return;
    }
    setTokenInput(cached);
    setMessage(
      `Loaded cached authorization token (${utf8ByteLength(cached)} / 200 bytes) for ${selectedVault.paper_id}.`
    );
  }

  async function handleUnlockOffline(event: React.FormEvent) {
    event.preventDefault();
    setUnlockedPaper(null);
    await run(async () => {
      if (!selectedVault) {
        throw new Error(
          'No offline encrypted paper found on this device. Save a package while online first.'
        );
      }
      const decrypted = await unlockOfflineVaultPaper({
        vault: selectedVault,
        tokenString: tokenInput,
        authorizedPassword: unlockPassword,
        nowMs: Date.now(),
      });
      setUnlockPassword('');
      setUnlockedPaper(decrypted);
      setMessage(
        `Paper ${decrypted.paper_id} unlocked offline at registered exam window using <= 200-byte authorization key and verified password.`
      );
    });
  }

  async function handleVerifyOnServer() {
    await run(async () => {
      if (isOffline) {
        throw new Error('Server verification requires an active connection.');
      }
      const targetPaperId = selectedVault?.paper_id || parsedTokenPreview?.paperId || paperId;
      if (!targetPaperId || !tokenInput.trim()) {
        throw new Error('Select a paper and provide the <= 200-byte authorization token.');
      }
      const res = await secureApi.verifyOfflineToken(targetPaperId, tokenInput.trim());
      if (!res.valid) {
        throw new Error('Server rejected the offline authorization token.');
      }
      setMessage(`Server verified ${targetPaperId} token for centre ${res.centre_id} successfully.`);
    });
  }

  function handleSelectVault(nextPaperId: string) {
    setSelectedVaultId(nextPaperId);
    setUnlockedPaper(null);
    setError('');
    setMessage('');
    const cached = getSavedOfflineToken(nextPaperId);
    setTokenInput(cached ?? '');
  }

  function handleRemoveVault(targetPaperId: string) {
    removeOfflineVault(targetPaperId);
    if (unlockedPaper?.paper_id === targetPaperId) {
      setUnlockedPaper(null);
    }
    refreshVaultList();
    setMessage(`Removed offline vault ${targetPaperId} from this device.`);
  }

  function handleClearAllOffline() {
    clearAllOfflineData(scopeCentreId);
    setVaults([]);
    setSelectedVaultId('');
    setTokenInput('');
    setUnlockedPaper(null);
    setError('');
    setMessage('All offline vaults and cached tokens removed from this device.');
  }

  const releaseMs = selectedVault ? Date.parse(selectedVault.release_time) : 0;
  const releaseGateOpen = selectedVault ? nowMs >= releaseMs : false;
  const remainingSec = selectedVault ? Math.max(0, Math.ceil((releaseMs - nowMs) / 1000)) : 0;

  return (
    <section className="space-y-6">
      {/* Header & Connectivity Switch */}
      <div className="gp-surface-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--gp-wood-tint)] border border-[var(--gp-accent)]/45 flex items-center justify-center text-[var(--gp-accent-ink)]">
              {isOffline ? <WifiOff className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-[var(--gp-text)]">
                Offline Examination Access &amp; Sealed Vault
              </h2>
              <p className="text-xs font-mono text-[var(--gp-text-subtle)]">
                AES-256-GCM Local Vault · Authorization Key &le; 200 UTF-8 Bytes · Registered Time
                Gate
              </p>
            </div>
          </div>

          {!offlineOnly && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setSimulatedOffline((prev) => !prev);
                setError('');
                setMessage('');
              }}
              className={`gp-pop-btn px-4 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                isOffline
                  ? 'bg-[var(--gp-warn)]/15 border-[var(--gp-warn)]/45 text-[var(--gp-warn)]'
                  : 'bg-[var(--gp-well)] border-[var(--gp-border)] text-[var(--gp-text)] hover:border-[var(--gp-accent)]'
              }`}
            >
              {isOffline ? (
                <WifiOff className="w-4 h-4 text-[var(--gp-warn)]" />
              ) : (
                <Wifi className="w-4 h-4 text-[var(--gp-accent-ink)]" />
              )}
              <span>
                {browserOffline
                  ? 'Browser Offline Detected'
                  : simulatedOffline
                    ? 'Exit Offline Mode'
                    : 'Simulate Offline Mode'}
              </span>
            </button>
          )}
        </div>

        <div
          className={`p-3.5 rounded-xl border text-xs font-medium ${
            isOffline
              ? 'bg-[var(--gp-warn)]/12 border-[var(--gp-warn)]/35 text-[var(--gp-warn)]'
              : 'bg-[var(--gp-success)]/12 border-[var(--gp-success)]/35 text-[var(--gp-success)]'
          }`}
        >
          {isOffline
            ? 'Offline mode active — saved vaults can be unlocked locally at the registered examination time using your <= 200-byte .gpauth key and authorized password.'
            : 'Connected to server — prepare and save encrypted offline packages for institutes without internet, or test offline unlocking below.'}
        </div>
      </div>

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

      {/* Part 1: Prepare & Save Encrypted Offline Vault (Online) */}
      {!offlineOnly && user && (
        <form
          onSubmit={handleSaveOfflinePackage}
          className="gp-surface-card rounded-2xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-[var(--gp-text)]">
                1. Prepare &amp; Save Offline Vault (Pre-Exam Sync)
              </h3>
              <p className="text-xs text-[var(--gp-text-subtle)] mt-0.5">
                Encrypts an approved paper (3/3 trustees) for offline storage and issues a
                &le;200-byte authorization file bound to your account password and scheduled time.
              </p>
            </div>
            <HardDriveDownload className="w-5 h-5 text-[var(--gp-accent-ink)]" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
              <span>Examination Paper</span>
              <select
                value={paperId}
                onChange={(e) => setPaperId(e.target.value)}
                disabled={busy}
                className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
              >
                <option value="">Select examination paper</option>
                {papers.map((p) => (
                  <option key={p.paper_id} value={p.paper_id}>
                    {p.paper_id} · {p.subject_code ? `[${p.subject_code}] ` : ''}
                    {p.subject} · {p.centre_id} · {p.approval_count}/3 approvals
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1.5">
              <label
                htmlFor="offline-seal-password"
                className="block text-xs font-semibold text-[var(--gp-text-muted)]"
              >
                Authorized Account Password (Required to Seal Vault)
              </label>
              <div className="relative">
                <LockKeyhole className="w-4 h-4 text-[var(--gp-text-subtle)] absolute left-3.5 top-3.5" />
                <input
                  id="offline-seal-password"
                  type={showSealPassword ? 'text' : 'password'}
                  value={sealPassword}
                  onChange={(e) => setSealPassword(e.target.value)}
                  placeholder="Confirm your login password"
                  disabled={busy || isOffline}
                  className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl pl-10 pr-11 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                />
                <button
                  type="button"
                  aria-label={showSealPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowSealPassword((prev) => !prev)}
                  className="absolute right-3 top-3 text-[var(--gp-text-subtle)] hover:text-[var(--gp-text)] cursor-pointer"
                >
                  {showSealPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>
          </div>

          {selectedPaper && (
            <div className="rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-semibold text-[var(--gp-text)]">
                  {selectedPaper.subject_code ? `[${selectedPaper.subject_code}] ` : ''}
                  {selectedPaper.subject}
                </div>
                <div className="text-[var(--gp-text-subtle)] font-mono">
                  Centre: {selectedPaper.centre_id} · Scheduled:{' '}
                  {new Date(selectedPaper.release_time).toLocaleString()}
                </div>
              </div>
              <span
                className={`font-mono font-semibold ${
                  selectedPaper.approval_count >= 3
                    ? 'text-[var(--gp-success)]'
                    : 'text-[var(--gp-warn)]'
                }`}
              >
                {selectedPaper.approval_count}/3 Trustee Approvals
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={busy || isOffline || !paperId || !sealPassword}
              className="gp-pop-btn px-4 py-2.5 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <HardDriveDownload className="w-4 h-4" />
              <span>Save Offline Vault &amp; &le;200B Key</span>
            </button>

            <button
              type="button"
              disabled={busy || isOffline || !paperId}
              onClick={() => void handleGenerateTokenOnly()}
              className="gp-pop-btn px-4 py-2.5 rounded-xl border border-[var(--gp-accent)]/50 bg-[var(--gp-wood-tint)] hover:border-[var(--gp-accent)] text-[var(--gp-text)] text-xs font-semibold disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Generate &le;200B Token Only
            </button>
          </div>
        </form>
      )}

      {/* Part 2: Offline Unlock & Paper Access (Works Without Internet) */}
      <div className="gp-surface-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--gp-text)]">
              {offlineOnly
                ? 'Offline Institute Vault Unlock'
                : '2. Access Saved Paper Offline (No Internet Required)'}
            </h3>
            <p className="text-xs text-[var(--gp-text-subtle)] mt-0.5">
              Requires saved local vault, &le;200-byte authorization file, registered exam time, and
              authorized password.
            </p>
          </div>

          {vaults.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleClearAllOffline}
              className="px-3 py-1.5 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-well)] text-[var(--gp-text-subtle)] hover:text-[var(--gp-danger)] hover:border-[var(--gp-danger)]/50 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Device Vaults</span>
            </button>
          )}
        </div>

        {vaults.length === 0 ? (
          <div className="rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-[var(--gp-text-muted)]">
              No offline paper vaults saved on this device yet.
            </p>
            <p className="text-xs text-[var(--gp-text-subtle)]">
              {offlineOnly
                ? 'Connect once and sign in as an Administrator or Examination Centre to prepare and save an encrypted offline package before exam day.'
                : 'Select an approved paper above, enter your password, and click "Save Offline Vault & <=200B Key" while online.'}
            </p>
          </div>
        ) : (
          <form onSubmit={handleUnlockOffline} className="space-y-5">
            {/* Saved Vault Selector + Registered Time Gate */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <label className="block space-y-1.5 text-xs font-semibold text-[var(--gp-text-muted)]">
                <span>Saved Offline Paper Vault ({vaults.length} stored)</span>
                <select
                  value={selectedVault?.paper_id ?? ''}
                  onChange={(e) => handleSelectVault(e.target.value)}
                  className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl px-3.5 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                >
                  {vaults.map((v) => (
                    <option key={v.paper_id} value={v.paper_id}>
                      {v.paper_id} · {v.subject_code ? `[${v.subject_code}] ` : ''}
                      {v.subject} · {v.centre_id}
                    </option>
                  ))}
                </select>
              </label>

              {selectedVault && (
                <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="text-[var(--gp-text-subtle)] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
                      <span>Registered Unlock Time</span>
                    </div>
                    <div className="font-mono font-semibold text-[var(--gp-text)] tabular-nums">
                      {new Date(selectedVault.release_time).toLocaleString()}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-mono font-bold ${
                        releaseGateOpen ? 'text-[var(--gp-success)]' : 'text-[var(--gp-warn)]'
                      }`}
                    >
                      {releaseGateOpen ? 'Time Gate Open' : `Locked (${remainingSec}s)`}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveVault(selectedVault.paper_id)}
                      className="text-[11px] text-[var(--gp-text-subtle)] hover:text-[var(--gp-danger)] underline mt-0.5 cursor-pointer"
                    >
                      Remove Vault
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* <= 200-Byte Authorization Token Input & File Budget Meter */}
            <div className="gp-pop-tile rounded-xl bg-[var(--gp-well)] border border-[var(--gp-border)] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gp-text)]">
                  <FileKey2 className="w-4 h-4 text-[var(--gp-accent-ink)]" />
                  <span>Authorization Token / .gpauth File (Strict Max 200 Bytes)</span>
                </div>
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    tokenBytes === 0
                      ? 'text-[var(--gp-text-subtle)]'
                      : tokenBytes <= MAX_OFFLINE_TOKEN_BYTES
                        ? 'text-[var(--gp-success)]'
                        : 'text-[var(--gp-danger)]'
                  }`}
                >
                  {tokenBytes} / {MAX_OFFLINE_TOKEN_BYTES} bytes{' '}
                  {tokenBytes > MAX_OFFLINE_TOKEN_BYTES ? '(Exceeds Limit)' : ''}
                </span>
              </div>

              <div className="h-2 bg-[var(--gp-elevated)] rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    tokenBytes > MAX_OFFLINE_TOKEN_BYTES
                      ? 'bg-[var(--gp-danger)]'
                      : 'bg-[var(--gp-accent)]'
                  }`}
                  style={{
                    width: `${Math.min(100, (tokenBytes / MAX_OFFLINE_TOKEN_BYTES) * 100)}%`,
                  }}
                />
              </div>

              <input
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste <= 200-byte authorization token or load/upload .gpauth file"
                className="w-full h-11 bg-[var(--gp-surface)] border border-[var(--gp-border)] rounded-xl px-3.5 font-mono text-xs text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
              />

              <input
                ref={fileInputRef}
                type="file"
                accept=".gpauth,.txt"
                onChange={(e) => void handleUploadTokenFile(e)}
                className="hidden"
              />

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleLoadCachedToken}
                  className="gp-pop-btn px-3.5 py-2 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-surface)] hover:border-[var(--gp-accent)] text-[var(--gp-text)] text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Load Cached Token
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="gp-pop-btn px-3.5 py-2 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-surface)] hover:border-[var(--gp-accent)] text-[var(--gp-text)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
                  <span>Upload .gpauth (&le;200 B)</span>
                </button>

                <button
                  type="button"
                  disabled={!tokenWithinLimit}
                  onClick={handleDownloadTokenFile}
                  className="gp-pop-btn px-3.5 py-2 rounded-lg border border-[var(--gp-accent)]/50 bg-[var(--gp-wood-tint)] hover:border-[var(--gp-accent)] disabled:opacity-40 text-[var(--gp-text)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
                  <span>Download .gpauth ({tokenBytes} B)</span>
                </button>

                {!offlineOnly && (
                  <button
                    type="button"
                    disabled={busy || isOffline || !tokenWithinLimit}
                    onClick={() => void handleVerifyOnServer()}
                    className="gp-pop-btn px-3.5 py-2 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-surface)] hover:border-[var(--gp-success)] disabled:opacity-40 text-[var(--gp-text-muted)] text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Verify on Server
                  </button>
                )}
              </div>

              {parsedTokenPreview && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--gp-border)] text-[11px]">
                  <div>
                    <div className="text-[var(--gp-text-subtle)]">Protocol</div>
                    <div className="font-mono font-semibold text-[var(--gp-accent-ink)]">
                      {parsedTokenPreview.version} · HMAC-SHA256
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--gp-text-subtle)]">Bound Paper</div>
                    <div className="font-mono font-semibold text-[var(--gp-text)]">
                      {parsedTokenPreview.paperId}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--gp-text-subtle)]">Bound Centre</div>
                    <div className="font-mono font-semibold text-[var(--gp-text)]">
                      {parsedTokenPreview.centreId}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--gp-text-subtle)]">Payload Size</div>
                    <div className="font-mono font-semibold text-[var(--gp-success)] tabular-nums">
                      {parsedTokenPreview.bytes} / 200 B
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Authorized Password + Unlock Action */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-8 space-y-1.5">
                <label
                  htmlFor="offline-unlock-password"
                  className="block text-xs font-semibold text-[var(--gp-text-muted)]"
                >
                  Authorized Password (Required to Decrypt Offline Vault)
                </label>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 text-[var(--gp-text-subtle)] absolute left-3.5 top-3.5" />
                  <input
                    id="offline-unlock-password"
                    type={showUnlockPassword ? 'text' : 'password'}
                    value={unlockPassword}
                    onChange={(e) => setUnlockPassword(e.target.value)}
                    placeholder="Enter the authorized account password used to seal this vault"
                    required
                    disabled={busy}
                    className="w-full h-11 bg-[var(--gp-well)] border border-[var(--gp-border)] rounded-xl pl-10 pr-11 text-sm text-[var(--gp-text)] placeholder:text-[var(--gp-text-subtle)] outline-none focus:border-[var(--gp-accent)]"
                  />
                  <button
                    type="button"
                    aria-label={showUnlockPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowUnlockPassword((prev) => !prev)}
                    className="absolute right-3 top-3 text-[var(--gp-text-subtle)] hover:text-[var(--gp-text)] cursor-pointer"
                  >
                    {showUnlockPassword ? (
                      <EyeOff className="w-5 h-5" />
                    ) : (
                      <Eye className="w-5 h-5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="md:col-span-4">
                <button
                  type="submit"
                  disabled={busy || !selectedVault || !tokenInput.trim() || !unlockPassword}
                  className="gp-pop-btn w-full h-11 px-5 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] disabled:opacity-45 text-[var(--gp-accent-fg)] text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Unlock className="w-4 h-4" />
                  <span>
                    {releaseGateOpen ? 'Unlock Paper Offline' : 'Attempt Offline Unlock'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Decrypted Offline Paper Viewer */}
      {unlockedPaper && (
        <div className="gp-surface-card rounded-2xl p-6 space-y-4 border-[var(--gp-accent)]/50">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gp-border)] pb-4">
            <div>
              <h3 className="font-display text-2xl font-bold text-[var(--gp-text)]">
                {unlockedPaper.subject_code ? `[${unlockedPaper.subject_code}] ` : ''}
                {unlockedPaper.subject}
              </h3>
              <p className="font-mono text-xs text-[var(--gp-success)] mt-1">
                {unlockedPaper.paper_id} · Centre {unlockedPaper.centre_id} ·{' '}
                {unlockedPaper.questions.length} Questions Unlocked Offline
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUnlockedPaper(null)}
              className="px-4 py-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-well)] text-xs font-semibold text-[var(--gp-text)] hover:border-[var(--gp-accent)] cursor-pointer"
            >
              Lock Paper View
            </button>
          </div>

          <ol className="list-decimal pl-6 space-y-2 text-sm text-[var(--gp-text-muted)]">
            {unlockedPaper.questions.map((question, idx) => (
              <li key={idx} className="gp-pop-row rounded-lg px-2.5 py-1.5 leading-relaxed">
                {question}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
