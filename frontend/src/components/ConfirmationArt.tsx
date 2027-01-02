type Tone = 'send' | 'approve' | 'danger';

function Emblem({tone}:{tone:Tone}) {
  if (tone==='danger') return <g>
    <path fill="#ff9b70" d="M0-26Q12-19 25-18V-1Q25 16 0 27Q-25 16-25-1V-18Q-12-19 0-26Z"/>
    <path d="M0-11V3M0 11v.5" strokeWidth="5"/>
  </g>;
  if (tone==='approve') return <g>
    <rect x="-21" y="-22" width="42" height="48" rx="5" fill="#ffbc61"/>
    <rect x="-16" y="-16" width="32" height="36" rx="3" fill="#fffcf0" strokeWidth="1.6"/>
    <rect x="-10" y="-26" width="20" height="12" rx="4" fill="#63c5a2"/>
    <path d="M-9 2L-3 9L10-4" stroke="#11725e" strokeWidth="5"/>
  </g>;
  return <g>
    <rect x="-32" y="-19" width="64" height="42" rx="5" fill="#ffcd74"/>
    <path d="M-30 20L-8 1M30 20L8 1"/>
    <path fill="#ffefbb" d="M-31-16L-4 4Q0 7 4 4L31-16Q30-19 27-19H-27Q-30-19-31-16Z"/>
    <circle cy="4" r="6" fill="#fa8862"/>
  </g>;
}

export function ConfirmationArt({tone}:{tone:Tone}) {
  return <svg viewBox="0 0 400 158" fill="none" aria-hidden="true" className="confirm-art"
    stroke="#18463e" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="200" cy="90" r="75" fill="var(--halo)" stroke="none"/>
    <path stroke="var(--trail)" strokeWidth="1.6" strokeDasharray="4 6"
      d="M10 98C61 109 106 37 74 46S97 118 145 89M247 88C288 98 330 72 313 59S307 120 390 85"/>
    <g fill="#ffcb65" strokeWidth="1.7" className="confirm-spark">
      <path d="M120 22Q120 34 132 34Q120 34 120 46Q120 34 108 34Q120 34 120 22Z"/>
      <path d="M280 36Q280 46 290 46Q280 46 280 56Q280 46 270 46Q280 46 280 36Z"/>
      <circle cx="102" cy="62" r="3"/><circle cx="295" cy="82" r="3"/>
    </g>
    <path d="M146 163Q146 76 200 76T254 163" fill="#348673"/>
    <path d="M162 163Q162 85 200 84T238 163" fill="#fff0c9"/>
    <g className="confirm-owl">
      <path d="M155 63L153 35L171 44Q200 32 229 44L247 35L245 63C264 130 136 130 155 63Z" fill="#62b69c"/>
      <path d="M200 59C187 42 157 50 158 74C160 113 240 113 242 74C243 50 213 42 200 59Z" fill="#fff1ce" stroke="none"/>
      {[180,220].map(x=><g key={x}>
        <circle cx={x} cy="71" r="18" fill="#fffdf3" strokeWidth="3"/>
        <g className="confirm-eye" stroke="none">
          <ellipse cx={x} cy="71" rx="8" ry="9" fill="#163e38"/>
          <circle cx={x-2} cy="68" r="2.7" fill="white"/>
        </g>
        <ellipse cx={x} cy="94" rx="6" ry="2.5" fill="#fb9d77" stroke="none"/>
      </g>)}
      <path d="M198 70Q200 67 202 70M154 68H162M238 68H246"/>
      <path fill="#ffba50" d="M193 85Q200 78 207 85L200 93Z"/>
      <g transform="rotate(-6 200 29)">
        <path fill="#143d36" d="M167 30V48Q200 37 233 48V30Z"/>
        <path fill="#27695e" d="M142 26L200 6L258 26L200 43Z"/>
        <path d="M200 26L151 31V49" stroke="#efa73d"/>
        <circle cx="200" cy="26" r="3.5" fill="#ffd371" strokeWidth="1.6"/>
        <path fill="#ffbf53" strokeWidth="1.7" d="M151 45Q156 47 156 60H146Q146 47 151 45Z"/>
      </g>
    </g>
    <g transform="translate(200 128)">
      <Emblem tone={tone}/>
      <path d="M-49-24Q-61-5-35 6Q-17 9-21-4Q-24-12-37-14M49-24Q61-5 35 6Q17 9 21-4Q24-12 37-14" fill="#50ae94"/>
    </g>
  </svg>;
}
