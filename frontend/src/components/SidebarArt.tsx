const icons={
  dashboard:<>
    <rect x="3" y="3" width="11" height="14" rx="3" fill="#ffc568"/>
    <rect x="18" y="3" width="11" height="9" rx="3" fill="#8ed3c2"/>
    <rect x="3" y="21" width="11" height="8" rx="3" fill="#ffeecb"/>
    <rect x="18" y="16" width="11" height="13" rx="3" fill="#fc9574"/>
  </>,
  students:<>
    <path fill="#fa946e" d="M14 28q0-12 8-12t8 12Z"/>
    <circle cx="22" cy="11" r="6" fill="#ecb079"/>
    <path fill="#7bcabd" d="M2 28q0-12 10-12t10 12Z"/>
    <circle cx="12" cy="11" r="6.5" fill="#ffdc9e"/>
    <path d="M5 10Q6 1 14 4Q20 5 18 11L12 8Z" fill="#345552"/>
  </>,
  uploads:<>
    <path d="M2 26V8Q2 5 5 5H13L17 9H27Q30 9 30 12V26Z" fill="#f4a654"/>
    <rect x="2" y="11" width="28" height="17" rx="3" fill="#ffda81"/>
    <path d="M16 24v-9m-4 4 4-4 4 4" fill="none" strokeWidth="2.4"/>
  </>,
  courses:<>
    <path fill="#71bfe3" d="M2 8H30V27L16 29L2 27Z"/>
    <path d="M4 5Q11 4 16 8Q21 4 28 5V23Q20 22 16 26Q12 22 4 23ZM16 8V26"/>
    <path d="M20 5V16L23 13L26 16V4Z" fill="#fa896c"/>
  </>,
  warnings:<>
    <path fill="#ffd078" d="M16 2L29 7V15Q28 24 16 30Q4 24 3 15V7Z"/>
    <path strokeWidth="3" d="M16 10v7m0 5v.2"/>
  </>,
  institutions:<>
    <path d="M4 13H28V27H4Z"/><path d="M2 13L16 4L30 13ZM2 26H30V30H2Z" fill="#8bc9d9"/>
    <path d="M9 17v6m7-6v6m7-6v6"/><circle cx="16" cy="10" r="1" fill="#764c24"/>
  </>,
  profile:<>
    <rect x="2" y="5" width="28" height="22" rx="4" fill="#b7c9ff"/>
    <circle cx="11" cy="13" r="3.5" fill="#ffcf90"/>
    <path d="M5 23Q5 17 11 17Q17 17 17 23Z" fill="#fff7db"/>
    <path d="M20 12h6m-6 5h5m-5 5h3"/>
  </>,
  reports:<>
    <path d="M5 2H20L27 9V30H5ZM20 2V10H27"/>
    <path d="M10 14h5M10 19h12M10 24h12"/>
    <path stroke="#e78955" strokeWidth="3" d="M10 8h5"/>
  </>,
  analytics:<>
    <rect x="3" y="18" width="7" height="11" rx="2" fill="#ffcd70"/>
    <rect x="13" y="12" width="7" height="17" rx="2" fill="#84dac1"/>
    <rect x="23" y="4" width="7" height="25" rx="2" fill="#a6caff"/>
  </>,
  anomalies:<>
    <path d="M20 20L29 29" strokeWidth="6"/><path d="M20 20L29 29" stroke="#efaa67" strokeWidth="3"/>
    <circle cx="13" cy="13" r="11" fill="#ffad8c"/><path d="M13 8v6m0 4v.1" strokeWidth="2.7"/>
  </>,
  settings:<>
    <rect x="5" y="5" width="22" height="25" rx="3"/>
    <rect x="11" y="2" width="10" height="7" rx="2" fill="#f6be71"/>
    <path d="M10 18L14 22L22 14" stroke="#227869" fill="none" strokeWidth="3"/>
  </>,
  transfers:<>
    <path d="M3 6H19V2L30 10L19 17V13H3Z" fill="#8cd7c3"/>
    <path d="M29 19H13V15L2 23L13 30V26H29Z" fill="#ffcd7a"/>
  </>,
  cases:<>
    <path fill="#acbffc" d="M9 12H29V26H25V31L18 26H9Z"/>
    <path d="M2 3H24V18H12L5 23V18H2Z"/>
    <path d="M8 9h10M8 13h6"/>
  </>,
  security:<>
    <path fill="none" stroke="#89cfc4" strokeWidth="4" d="M9 15V10Q9 3 16 3T23 10V15"/>
    <rect x="4" y="13" width="24" height="17" rx="4" fill="#fec56e"/>
    <circle cx="16" cy="20" r="2" fill="#173e38"/><path d="M16 21v4"/>
  </>,
};

export type Destination=keyof typeof icons;

export function SidebarIcon({id}:{id:Destination}){
  return <svg className="rail-symbol" viewBox="0 0 32 32" stroke="#173d37" fill="#fff1ce" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {icons[id]}
  </svg>
}

export function SidebarScene(){
  return <div className="rail-scene" aria-hidden="true">
    <svg viewBox="0 0 212 93" fill="none" stroke="#0a352f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path stroke="#8dc9b6" strokeDasharray="3 5" strokeWidth="1.5" d="M10 65C14 31 68 77 58 48S26 72 95 48"/>
      <g className="rail-plane">
        <path d="M68 24L109 10L90 42L83 32Z" fill="#fff6db"/>
        <path d="M109 10L83 32L79 39L78 29Z" fill="#ffb365"/>
      </g>
      <path d="M19 29q6-2 8-10q1 8 7 10q-6 1-7 9q-2-8-8-9M190 16q4 0 6-7q1 7 5 7q-5 1-5 7q-2-6-6-7" fill="#ffce72" stroke="none"/>
      <ellipse cx="148" cy="85" rx="56" ry="5" fill="#052921" opacity=".55" stroke="none"/>
      <g className="rail-owl">
        <path d="M121 28L119 13L134 19Q146 14 160 19L176 13L174 29Q190 67 148 72Q106 69 121 28Z" fill="#6cc2a4"/>
        <path d="M148 29C125 10 107 53 148 57C189 53 171 10 148 29Z" fill="#fff0c9" stroke="none"/>
        {[135,161].map(x=><g key={x}>
          <circle cx={x} cy="37" r="12" fill="#fffdf3"/>
          <g className="rail-eyes" stroke="none"><circle cx={x} cy="39" r="6" fill="#113e36"/><circle cx={x+1} cy="37" r="2" fill="white"/></g>
        </g>)}
        <path d="M142 48L148 45L154 48L148 54Z" fill="#ffaf47"/>
      </g>
      <path d="M103 59H193V81L148 88L103 81Z" fill="#f28f56"/>
      <path d="M108 54Q136 54 148 67Q160 54 188 54V77Q162 76 148 85Q134 76 108 77ZM148 67V85" fill="#fff2cb"/>
      <path d="M118 62l20 6m-20 1 13 4m27-5 20-6m-14 11 14-4" stroke="#bd9658" strokeWidth="1.5"/>
      <path d="M114 55Q93 54 106 72Q117 70 114 55ZM182 55Q203 54 190 72Q179 70 182 55Z" fill="#429c83"/>
    </svg>
  </div>;
}
