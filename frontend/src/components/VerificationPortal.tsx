import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  QrCode,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiRequest } from '../api/client';
import type { VerificationPortalResult } from '../types/api';
import { AicteEmblem, VidyaSetuLogo } from './BrandLogo';
import { StatusBadge } from './StatusBadge';
import { ActionButton } from './ActionButton';

export function VerificationPortal({
  initialToken = '',
  onBackToLogin,
}: {
  initialToken?: string;
  onBackToLogin?: () => void;
}) {
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [verifierLabel, setVerifierLabel] = useState('External Verifier');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationPortalResult | null>(null);

  async function verifyToken(raw: string) {
    const cleaned = raw.trim();
    if (!cleaned) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await apiRequest<VerificationPortalResult>(
        `/verify/${encodeURIComponent(cleaned)}?verifier_label=${encodeURIComponent(verifierLabel)}`
      );
      setResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const cleaned = initialToken.trim();
    if (!cleaned) return;
    let cancelled = false;
    apiRequest<VerificationPortalResult>(
      `/verify/${encodeURIComponent(cleaned)}?verifier_label=${encodeURIComponent('External Verifier')}`
    )
      .then((res) => {
        if (!cancelled) {
          setResult(res.data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Verification failed.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [initialToken]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void verifyToken(tokenInput);
  }

  function handleDownloadSummary() {
    if (!result) return;
    const lines = [
      'VIDYA-SETU — ACADEMIC VERIFICATION SUMMARY',
      `Audience Scope: ${result.audience}`,
      `Expires At: ${result.expires_at}`,
      `APAAR Status Note: ${result.apaar_status_note}`,
      '--- Consented Academic Fields ---',
      ...Object.entries(result.disclosed_fields).map(([k, v]) => `${k}: ${v ?? ''}`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vidya_setu_verification_summary.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const verifyLink = tokenInput.trim()
    ? `${window.location.origin}/?verify=${encodeURIComponent(tokenInput.trim())}`
    : '';

  return (
    <div className="min-h-screen bg-[#EEF4FB] flex flex-col">
      <header className="bg-white border-b border-[#DCE6F5] px-6 py-3.5">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <VidyaSetuLogo />
          <div className="flex items-center gap-4">
            <AicteEmblem />
            {onBackToLogin && (
              <ActionButton
                variant="outline"
                size="sm"
                icon={<ArrowLeft className="h-3.5 w-3.5" />}
                onClick={onBackToLogin}
              >
                Portal Sign-In
              </ActionButton>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 py-10 space-y-6">
        <div className="vs-card p-6 sm:p-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-800 text-white flex items-center justify-center shadow-xs">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B2A6B]">Verification Portal</h1>
              <p className="text-xs text-slate-500">
                Scan or paste a student&apos;s QR verification token. External verifiers receive only consented fields.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 grid sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Verification Token (from Student QR)
              </label>
              <input
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste verification token..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Verifier Organization Label
              </label>
              <input
                value={verifierLabel}
                onChange={(e) => setVerifierLabel(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <div className="sm:col-span-2 flex items-end">
              <ActionButton
                type="submit"
                variant="primary"
                size="md"
                disabled={loading}
                className="w-full h-10"
                icon={<Search className="h-3.5 w-3.5" />}
              >
                {loading ? 'Checking' : 'Verify'}
              </ActionButton>
            </div>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <span>Demo QR Token:</span>
            <ActionButton
              variant="pill-blue"
              size="xs"
              className="font-mono"
              onClick={() => {
                setTokenInput('vidya-demo-aarav-2026');
                void verifyToken('vidya-demo-aarav-2026');
              }}
            >
              vidya-demo-aarav-2026
            </ActionButton>
          </div>

          {error && (
            <div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="mt-6 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/75 via-white to-sky-50/75 p-6 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-sm">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-slate-900">Shared Student Record</h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Consent Scope: <strong>{result.audience}</strong> • Valid until{' '}
                      {new Date(result.expires_at).toLocaleString()}
                    </p>
                  </div>
                </div>

                {verifyLink && (
                  <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-xs">
                    <QRCodeSVG value={verifyLink} size={72} />
                  </div>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                {Object.entries(result.disclosed_fields).map(([key, val]) => (
                  <div key={key} className="rounded-xl bg-white border border-[#DCE6F5] px-4 py-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {key.replace(/_/g, ' ')}
                    </div>
                    <div className="mt-1 font-bold text-slate-900">
                      {key.includes('status') ? <StatusBadge status={String(val)} /> : String(val ?? '—')}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex-1 min-w-[240px] rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-700 shrink-0" />
                  <span>{result.apaar_status_note}</span>
                </div>
                <ActionButton
                  variant="primary"
                  size="md"
                  icon={<Download className="h-3.5 w-3.5" />}
                  onClick={handleDownloadSummary}
                >
                  Download Summary
                </ActionButton>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
