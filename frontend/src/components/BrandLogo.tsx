export function VidyaSetuLogo({ compact = false }: {compact?: boolean}) {
  return <div className="wordmark" aria-label="Vidya Setu">
    <svg width="38" height="38" viewBox="0 0 40 40" fill="currentColor" aria-hidden>
      <path d="M2 10l16 8v18L2 28zM38 10l-16 8v18l16-8z"/>
      <path d="M8 3l10 5v6L8 9zm24 0L22 8v6l10-5z" fill="#c48043"/>
    </svg>
    {!compact && <span>Vidya Setu</span>}
  </div>;
}
