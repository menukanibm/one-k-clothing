'use client';

import { useEffect, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';

export function AuthNoticeBanner() {
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('notice') === 'google_pw_disabled') {
      setNotice(
        'Your account is now linked to Google Sign-In. For your security, password login has been disabled for this account.'
      );
      params.delete('notice');
      const nextQs = params.toString();
      const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  if (!notice) return null;

  return (
    <div
      role="status"
      className="border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 no-print"
    >
      <div className="mx-auto flex max-w-7xl items-start justify-between gap-3 sm:items-center">
        <div className="flex items-start gap-2 sm:items-center">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 sm:mt-0" />
          <span>{notice}</span>
        </div>
        <button
          type="button"
          onClick={() => setNotice('')}
          aria-label="Dismiss notice"
          className="rounded p-0.5 text-amber-800 hover:bg-amber-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
