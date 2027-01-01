export function MetricArt({kind,utilisation}:{kind:string;utilisation:number}){
  return <svg className="metric-art" aria-hidden="true" viewBox="0 0 72 64" stroke="#194741" strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round" fill="#fff7db">
    <circle cx="36" cy="32" r="29" fill="var(--tint)" stroke="none"/>
    <ellipse cx="36" cy="56" rx="25" ry="3" fill="#184736" opacity=".13" stroke="none"/>
    {kind==='Users'&&<>
      <path fill="#57b79c" d="M11 55Q12 33 36 33T61 55Z"/>
      <path fill="#ffd071" d="M25 34L36 49L47 34Z"/>
      <circle cx="36" cy="26" r="15" fill="#ffcf99"/>
      <path d="M31 27v2m10-2v2m-8 5q3 3 6 0" fill="none"/>
      <path fill="#184c48" d="M17 14V26Q36 17 55 26V14Z"/>
      <path fill="#398577" d="M5 14L36 4L67 14L36 23Z"/>
      <path d="M36 14L12 17V32" fill="none"/>
      <path d="M9 36Q12 20 15 36Z" fill="#ffbb4e"/>
    </>}
    {kind==='Armchair'&&<>
      <path d="M21 33L17 56M51 33L55 56M26 21V36M46 21V36" strokeWidth="4"/>
      <rect x="15" y="8" width="42" height="23" rx="7" fill="#ffb454"/>
      <path d="M22 15h26" stroke="#fff2be" strokeWidth="3"/>
      <path fill="#ffd980" d="M16 34H56L62 43Q63 47 57 47H15Q9 47 10 43Z"/>
      <path d="M12 42H60" stroke="#c47d38"/>
    </>}
    {kind==='Building2'&&<>
      <path fill="#95c9dc" d="M10 26H62V53H10Z"/>
      <path d="M5 54H67M7 26H65M36 18V4"/>
      <path fill="#f69661" d="M36 4l15 4-15 5Z"/>
      <path d="M23 25H49V54H23Z"/>
      <path fill="#459387" d="M17 27L36 14L55 27ZM31 54V43a5 5 0 0 1 10 0V54Z"/>
      <circle cx="36" cy="32" r="2"/>
      <path d="M16 33v5m40-5v5M16 43v5m40-5v5"/>
    </>}
    {kind==='BookOpen'&&<>
      <path fill="#79b7ce" d="M5 17H67V52L36 57L5 52Z"/>
      <path d="M10 10Q26 9 36 17Q46 9 62 10V45Q48 44 36 51Q24 44 10 45ZM36 17V51"/>
      <path d="M17 22l12 3m-12 5 12 3m14-8 12-3m-12 11 12-3" stroke="#658478"/>
      <path fill="#f89561" d="M46 12V25L50 21L54 24V10Z"/>
    </>}
    {kind==='Gauge'&&<>
      <path fill="#fffaf0" d="M7 47a29 29 0 0 1 58 0v4H7Z"/>
      <path fill="none" strokeWidth="6" stroke="#4cba99" d="M14 44A22 22 0 0 1 36 25"/>
      <path stroke="#ffbe55" strokeWidth="6" d="M42 26Q48 28 51 32"/>
      <path stroke="#ed8360" strokeWidth="6" d="M55 37L58 44"/>
      <g transform={'rotate('+(Math.max(0,Math.min(100,utilisation))*1.8-90)+' 36 45)'}>
        <path fill="#17483d" d="M33 45L36 24L39 45Z"/>
      </g>
      <circle cx="36" cy="45" r="4" fill="#ffc15d"/>
    </>}
  </svg>
}
