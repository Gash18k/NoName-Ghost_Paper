import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../utils/useTheme';

export function ThemeToggleButton() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="gp-pop-btn h-9 w-9 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-well)] hover:border-[var(--gp-accent)] text-[var(--gp-text)] flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gp-accent)]"
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-[var(--gp-accent-ink)]" />
      ) : (
        <Moon className="w-4 h-4 text-[var(--gp-accent-ink)]" />
      )}
    </button>
  );
}
