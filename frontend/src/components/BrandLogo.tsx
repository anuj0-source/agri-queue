export function VidyaSetuLogo({
  light = false,
  size = 'md',
  iconOnly = false,
}: {
  light?: boolean;
  size?: 'sm' | 'md' | 'lg';
  iconOnly?: boolean;
}) {
  const iconSize = size === 'lg' ? 'h-11 w-11' : size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const titleClass =
    size === 'lg' ? 'text-xl font-extrabold' : size === 'sm' ? 'text-base font-bold' : 'text-lg font-extrabold';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <svg
        viewBox="0 0 48 48"
        className={`${iconSize} shrink-0`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="vsGrad" x1="4" y1="6" x2="44" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="55%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#0D9488" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="44" height="44" rx="12" fill={light ? 'rgba(255,255,255,0.14)' : '#EFF6FF'} />
        {/* Open book wings */}
        <path
          d="M10 23C14.5 21 19.5 22 24 25.5C28.5 22 33.5 21 38 23V35C33.5 33 28.5 34 24 37.5C19.5 34 14.5 33 10 35V23Z"
          fill="url(#vsGrad)"
          opacity="0.92"
        />
        {/* Bridge / graduation cap */}
        <path d="M24 10L37 15.5L24 21L11 15.5L24 10Z" fill={light ? '#FFFFFF' : '#1E3A8A'} />
        <path
          d="M17 18.5V22.5C17 24.2 20.1 25.5 24 25.5C27.9 25.5 31 24.2 31 22.5V18.5"
          stroke={light ? '#BAE6FD' : '#2563EB'}
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle cx="37" cy="20" r="1.7" fill="#F59E0B" />
      </svg>
      {!iconOnly && (
        <div>
          <div
            className={`${titleClass} tracking-tight leading-none ${
              light ? 'text-white' : 'text-[#0B2A6B]'
            }`}
          >
            VIDYA-SETU
          </div>
          <div
            className={`text-[10px] font-medium tracking-wide mt-0.5 ${
              light ? 'text-sky-200' : 'text-slate-500'
            }`}
          >
            One Academic Identity. One Trusted Record.
          </div>
        </div>
      )}
    </div>
  );
}

export function AicteEmblem() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-10 w-10 rounded-full bg-gradient-to-br from-amber-400 via-amber-500 to-orange-600 p-0.5 shadow-sm shrink-0">
        <div className="h-full w-full rounded-full bg-[#0B2A6B] flex items-center justify-center border border-amber-300/70">
          <span className="text-[10px] font-extrabold tracking-tighter text-amber-300">AICTE</span>
        </div>
      </div>
      <div className="hidden md:block leading-tight">
        <div className="text-[11px] font-bold text-slate-900">All India Council for Technical Education</div>
        <div className="text-[10px] text-slate-500">Ministry of Education • Government of India</div>
      </div>
    </div>
  );
}
