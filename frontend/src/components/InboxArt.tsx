export function InboxArt({quiet=false}:{quiet?:boolean}){
  return <svg className="inbox-art" viewBox="0 0 160 94" fill="none" stroke="#1c4942"
    strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <ellipse cx="85" cy="84" rx="48" ry="5" fill="#164a41" opacity=".12" stroke="none"/>
    <path stroke="#629789" strokeDasharray="3 5" strokeWidth="1.6" d="M3 72Q44 88 35 65C29 51 13 80 61 74M109 69Q149 80 157 51"/>
    <path fill="#ffcd66" strokeWidth="1.7" d="M31 10Q31 20 41 20Q31 20 31 30Q31 20 21 20Q31 20 31 10ZM136 49Q136 56 143 56Q136 56 136 63Q136 56 129 56Q136 56 136 49Z"/>
    <g className={quiet?'bell-rest':'bell-ring'}>
      <circle cx="80" cy="17" r="8" fill="#ed9153"/>
      <circle cx="80" cy="71" r="11" fill="#ed9153"/>
      <path d="M45 63Q53 58 53 43C53 9 107 9 107 43Q107 58 115 63Z" fill="#ffca60"/>
      <path d="M62 36q3-8 13-10" stroke="#fff0ac" strokeWidth="4"/>
      <rect x="41" y="62" width="78" height="10" rx="5" fill="#ffae50"/>
      <path d="M59 53h5m32 0h5" stroke="#ef8660" strokeWidth="4"/>
      {quiet?<path d="M63 45q4 6 9 0m16 0q4 6 9 0M78 53h4"/>:<>
        <path d="M68 43v4m24-4v4" strokeWidth="4"/>
        <path d="M75 50q5 8 10 0"/>
      </>}
    </g>
    {quiet?<path d="M111 27h8l-8 8h8m5-25h12l-12 12h12"/>:<>
      <path d="M45 38q0-7 6-12M37 40q-1-11 7-19"/>
      <g className="inbox-letter">
        <rect x="102" y="15" width="40" height="27" rx="5" fill="#fffdf1"/>
        <path d="M104 40l15-14h6l15 14" fill="#b0e4cd"/>
        <path d="M103 18l16 13q3 2 6 0l16-13" fill="#77cbb1"/>
      </g>
    </>}
  </svg>
}
