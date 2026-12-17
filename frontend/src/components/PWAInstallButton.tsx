import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../utils/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="gp-pop-btn h-9 px-2.5 sm:px-3 rounded-lg border border-[var(--gp-accent)]/50 bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-[var(--gp-text)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
        <span className="sm:hidden">Install</span>
        <span className="hidden sm:inline">Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="gp-pop-btn h-9 px-2.5 sm:px-3 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-[var(--gp-text-muted)] hover:text-[var(--gp-text)] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Smartphone className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
        <span className="sm:hidden">App</span>
        <span className="hidden sm:inline">{isIOS ? 'Install on iOS' : 'Get App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-6 space-y-4 text-[var(--gp-text)] shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-bold">Install GhostPaper App</h3>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowGuide(false)}
                className="p-1 rounded-lg text-[var(--gp-text-muted)] hover:text-[var(--gp-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-[var(--gp-text-muted)] leading-relaxed">
                1. Tap the <strong className="text-[var(--gp-text)]">Share</strong> button in
                Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-[var(--gp-text)]">Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-xs text-[var(--gp-text-muted)] leading-relaxed">
                Open your browser menu or address bar install icon and choose{' '}
                <strong className="text-[var(--gp-text)]">Install GhostPaper</strong> to run it as
                a standalone desktop or mobile app with offline vault support.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-10 rounded-xl bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] text-[var(--gp-accent-fg)] text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
