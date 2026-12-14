import React, { useEffect, useState } from 'react';
import { SecureLoginView } from './components/SecureLoginView';
import { SecureDashboard } from './components/SecureDashboard';
import {
  secureApi,
  getSecureToken,
  setSecureToken,
  type SecureUser,
} from './services/secureApi';

export default function SecureApp() {
  const [user, setUser] = useState<SecureUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    function sessionExpired() {
      setSecureToken(null);
      setUser(null);
    }

    window.addEventListener('ghostpaper-session-expired', sessionExpired);

    function trackPopHighlight(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const card = target.closest('.gp-pop-card, .gp-pop-tile');
      if (!(card instanceof HTMLElement)) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--gp-hx', `${Math.round(event.clientX - rect.left)}px`);
      card.style.setProperty('--gp-hy', `${Math.round(event.clientY - rect.top)}px`);
    }

    document.addEventListener('pointermove', trackPopHighlight, { passive: true });

    async function restoreSession() {
      try {
        if (getSecureToken()) {
          const currentUser = await secureApi.me();
          if (active) {
            setUser(currentUser);
          }
        }
      } catch {
        setSecureToken(null);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void restoreSession();

    return () => {
      active = false;
      window.removeEventListener('ghostpaper-session-expired', sessionExpired);
      document.removeEventListener('pointermove', trackPopHighlight);
    };
  }, []);

  async function signOut() {
    try {
      await secureApi.logout();
    } catch {
      console.warn('Local session cleared.');
    } finally {
      setSecureToken(null);
      setUser(null);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen gp-obsidian-grid text-[var(--gp-text)] flex items-center justify-center text-sm">
        Initializing GhostPaper workspace...
      </div>
    );
  }

  if (!user) {
    return <SecureLoginView onAuthenticated={setUser} />;
  }

  return <SecureDashboard key={user.user_id} user={user} onSignOut={signOut} />;
}
