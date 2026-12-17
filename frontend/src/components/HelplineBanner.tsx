import React from 'react';
import { Clock, Edit3, Mail, PhoneCall } from 'lucide-react';
import type { HelplineConfig } from '../services/secureApi';

interface Props {
  helpline: HelplineConfig | null;
  canEdit?: boolean;
  onEditClick?: () => void;
}

export function HelplineBanner({ helpline, canEdit = false, onEditClick }: Props) {
  const hasContact = Boolean(
    helpline &&
      (helpline.institution_title.trim() ||
        helpline.phone.trim() ||
        helpline.email.trim() ||
        helpline.hours.trim() ||
        helpline.notes.trim())
  );

  return (
    <div
      aria-label="College Examination Helpline"
      className="bg-[var(--gp-sidebar)] border-b border-[var(--gp-border)] px-4 sm:px-6 py-2"
    >
      <div className="gp-pop-tile max-w-[1440px] mx-auto rounded-lg border border-[var(--gp-border)] bg-[var(--gp-surface)] px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--gp-accent-ink)] whitespace-nowrap">
            <PhoneCall className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
            <span>EXAM HELPLINE</span>
          </span>

          {hasContact && helpline ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--gp-text-muted)]">
              {helpline.institution_title && (
                <span className="font-semibold text-[var(--gp-text)]">
                  {helpline.institution_title}
                </span>
              )}
              {helpline.phone && (
                <a
                  href={`tel:${helpline.phone.replace(/\s+/g, '')}`}
                  className="inline-flex items-center gap-1 font-mono text-[var(--gp-text)] hover:text-[var(--gp-accent-ink)] transition-colors"
                >
                  <span>{helpline.phone}</span>
                </a>
              )}
              {helpline.email && (
                <a
                  href={`mailto:${helpline.email}`}
                  className="inline-flex items-center gap-1 font-mono text-[var(--gp-accent-ink)] hover:underline"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{helpline.email}</span>
                </a>
              )}
              {helpline.hours && (
                <span className="inline-flex items-center gap-1 text-[var(--gp-text-subtle)]">
                  <Clock className="w-3.5 h-3.5 text-[var(--gp-accent-ink)]" />
                  <span>{helpline.hours}</span>
                </span>
              )}
              {helpline.notes && (
                <span className="text-[var(--gp-text-subtle)] hidden xl:inline">
                  · {helpline.notes}
                </span>
              )}
            </div>
          ) : (
            <span className="text-[var(--gp-text-subtle)]">
              Awaiting college configuration — phone, email &amp; duty hours can be filled by the
              administering college or university.
            </span>
          )}
        </div>

        {canEdit && onEditClick && (
          <button
            type="button"
            onClick={onEditClick}
            className="gp-pop-btn px-2.5 py-1 rounded-md bg-[var(--gp-accent)] hover:bg-[var(--gp-accent-hover)] text-[var(--gp-accent-fg)] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Edit3 className="w-3 h-3" />
            <span>{hasContact ? 'Edit Helpline' : 'Fill Helpline'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
