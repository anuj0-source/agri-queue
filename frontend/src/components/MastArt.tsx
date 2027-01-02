export function MailBird(){
  return <svg className="mail-bird" aria-hidden="true" viewBox="0 0 206 60" fill="none" stroke="#174c43" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 43C41 52 73 20 53 15S48 59 121 31" stroke="#77a79c" strokeWidth="1.5" strokeDasharray="4 6"/>
    <path d="M87 11q0 7 7 7-7 0-7 7 0-7-7-7 7 0 7-7ZM28 17v6m-3-3h6" fill="#ffc765" stroke="#ce8b3f" strokeWidth="1.3"/>
    <g className="mail-flight">
      <path d="M153 25Q140 9 116 10L131 26" fill="#58ad9b"/>
      <path d="M123 32L108 29L115 37L109 44L131 40Q152 53 166 33Q175 11 155 13Q146 13 140 25Z" fill="#8cd6ba"/>
      <path d="M137 42Q150 44 155 30Q159 25 167 29Q162 46 137 42" stroke="none" fill="#fffbe4"/>
      <path className="mail-wing" d="M147 29Q129 17 113 19Q121 32 133 32L126 34Q139 41 147 29Z" fill="#43a28c"/>
      <circle cx="159" cy="21" r="2.2" fill="#164039"/>
      <path d="M167 22L178 26L167 30Z" fill="#ffae48"/>
      <g transform="rotate(12 178 26)">
        <rect x="173" y="26" width="26" height="19" rx="3" fill="#ffeab1"/>
        <path d="M174 28L186 37L198 28" fill="#fffaf0"/>
        <path d="M174 44L182 35M190 35L198 44"/>
      </g>
    </g>
  </svg>;
}

export function GoldenBell(){
  return <svg aria-hidden="true" className="golden-bell" viewBox="0 0 36 36" fill="#ffca60" stroke="#18473d" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
    <circle cx="18" cy="6" r="3" fill="#ee9955"/>
    <circle cx="18" cy="28" r="5" fill="#f2a34d"/>
    <path d="M5 24Q8 22 8 16C8 2 28 2 28 16Q28 22 31 24Z"/>
    <rect x="4" y="23" width="28" height="5" rx="2.5" fill="#ffae54"/>
    <path d="M12 15q0-4 4-5" fill="none" stroke="#fff7cf" strokeWidth="2.5"/>
  </svg>;
}
