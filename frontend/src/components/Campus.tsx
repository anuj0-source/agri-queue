// Decorative architectural print for the sign-in page.
const repeat = (n: number) => Array.from({length:n}, (_, i) => i);

function Tree({x, y, scale = 1, color = '#184d43'}: {x:number;y:number;scale?:number;color?:string}) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path fill={color} d="M-3-17C-37-15-36-43-31-61C-35-77-19-103-16-119Q-3-158 5-144C15-134 17-104 24-93C29-77 38-60 32-44Q39-14 4-17Z"/>
    <path d="M0 0V-119M0-46L18-72M0-64L-18-86M0-84L11-102M0-32L-20-56" fill="none" stroke="#a5bf9d" strokeWidth="2"/>
    <path d="M-2 0v-36" stroke="#153e37" strokeWidth="5"/>
  </g>
}

export function Campus({illustrated=false}:{illustrated?:boolean}) {
  return <svg width={illustrated?800:undefined} height={illustrated?530:undefined} className={illustrated?'scene-college':'campus'} viewBox="0 0 800 530" fill="none" aria-hidden="true">
    <defs>
      <pattern id="hatch" patternUnits="userSpaceOnUse" width="4" height="4"><path d="M0 4L4 0" stroke="#174d42" opacity=".28"/></pattern>
      <pattern id="stone" patternUnits="userSpaceOnUse" width="26" height="15"><path d="M0 0H26M0 7H26M6 0V7M19 7V15" stroke="#567667" opacity=".22"/></pattern>
      <g id="arch">
        <path d="M0 0v-42a16 16 0 0 1 32 0V0" fill="#24554a"/>
        <path d="M0 0v-42q0-16 16-16q-10 5-10 16V0" fill="#123d35"/>
        <path d="M-3-41a19 19 0 0 1 38 0M-6-40h11m22 0h11M16-55V0M4-36h27M4-20h27" stroke="#90ab91" strokeWidth="1.6"/>
      </g>
      <g id="wing">
        <path d="M0 0H312V157H0Z" fill="#e6dec2"/>
        <path d="M0 0H312V157H0Z" fill="url(#stone)"/>
        <path d="M-10 0L18-39H310V0Z" fill="#639487"/>
        {repeat(36).map(i=><path key={i} d={`M${19+i*8}-39l-23 38`} stroke="#376f62"/>)}
        <path d="M-7 0H312M0 76H312M0 152H312" stroke="#174d42" strokeWidth="7"/>
        <path d="M0 6H312M0 81H312M0 145H312" stroke="#608e7c" strokeWidth="3"/>
        {repeat(6).map(i=><g key={i} transform={`translate(${i*51+10} 70)`}>
          <use href="#arch"/><use href="#arch" y="73"/>
          <path d="M-8-62v61m0 12v63" stroke="#a2ad91" strokeWidth="3"/>
        </g>)}
      </g>
      <g id="bird"><path d="M-15 0Q-5-1 0 6Q4-5 16-7" stroke="#204e42" strokeWidth="2.4" strokeLinecap="round"/></g>
    </defs>
    {!illustrated&&<>
    <circle cx="545" cy="188" r="113" fill="#edb36b"/>
    <path d="M122 154h153m-197 9h135M512 104h170m-128 9h177M35 238h136m350-61h163" stroke="#fbf5df" strokeWidth="4"/>
    <use href="#bird" x="260" y="87"/><use href="#bird" x="218" y="109"/><use href="#bird" x="190" y="76"/>
    </>}
    <path d="M0 265Q110 180 251 259T480 238Q650 150 800 210V492H0Z" fill="#bfd2ba"/>
    <path d="M0 310Q193 229 390 308T800 238V441H0Z" fill="#92b7a3"/>
    {repeat(22).map(i=><circle key={i} cx={i*40} cy={310+Math.sin(i)*14} r="37" fill="#759e88"/>)}
    <use href="#wing" x="47" y="275"/><use href="#wing" transform="translate(753 275) scale(-1 1)"/>
    <path d="M326 310V174H474V310Z" fill="#eae1c5" stroke="#174d42" strokeWidth="4"/>
    <path d="M423 177H471V300H423Z" fill="url(#hatch)"/>
    <path d="M317 171H483L462 151H338ZM337 140Q336 91 400 61Q464 91 463 140Z" fill="#347567"/>
    <path d="M400 61Q359 96 359 140M400 61Q381 87 381 140M400 61Q421 96 421 140M400 61Q442 92 442 140" stroke="#93b7a0" strokeWidth="3"/>
    <path d="M400 63V30M330 143H470M317 172H483M324 262H476" stroke="#184b40" strokeWidth="6"/>
    <circle cx="400" cy="54" r="8" fill="#184b40"/>
    <path d="M337 149H463" stroke="#d2bf91" strokeWidth="6"/>
    <circle cx="400" cy="218" r="32" fill="#faf0d4" stroke="#174d42" strokeWidth="5"/>
    {repeat(12).map(i=><path key={i} d="M400 190v5" transform={`rotate(${i*30} 400 218)`} stroke="#174d42" strokeWidth="2"/>)}
    {illustrated&&<path className="clock-second" stroke="#dc6f38" strokeWidth="2.6" d="M400 225V193"/>}
    <path d="M387 209L400 218L416 205" stroke="#174d42" strokeWidth="4"/>
    <path d="M345 187v63M455 187v63" stroke="#174d42" strokeWidth="9"/>
    <path d="M284 319L400 254L516 319V433H284Z" fill="#eee5c9"/>
    <path d="M284 319L400 254L516 319V433H284Z" fill="url(#stone)"/>
    <path d="M270 320L400 250L530 320H270Z" fill="#faf0d4" stroke="#174d42" strokeWidth="7" strokeLinejoin="round"/>
    <path d="M304 311L400 261L496 311Z" fill="url(#hatch)" stroke="#52806d" strokeWidth="2"/>
    <circle cx="400" cy="293" r="12" fill="#327362"/>
    <path d="M283 330H516" stroke="#477664" strokeWidth="5"/>
    {repeat(3).map(i=><use key={i} href="#arch" transform={`translate(${304+i*70} 431) scale(1.62)`}/>)}
    {repeat(4).map(i=><path key={i} d={`M${291+i*72} 334v96`} stroke="#74927d" strokeWidth="5"/>)}
    <path d="M0 432H800V530H0Z" fill="#77a08b"/>
    <path d="M0 443H800M0 460H800M0 468H800M0 501H800M0 506H800" stroke="#416f62" strokeWidth="2"/>
    <path d="M294 431H506L672 530H128Z" fill="#e5dabe"/>
    {repeat(5).map(i=><path key={i} d={`M${282-i*9} ${433+i*6}h${236+i*18}`} stroke="#24564b" strokeWidth="4"/>)}
    <Tree x={85} y={446} scale={1.72} color="#437e69"/><Tree x={180} y={444} scale={1.05}/>
    <Tree x={732} y={452} scale={1.85}/><Tree x={639} y={439} scale={1.14} color="#427860"/>
    <Tree x={25} y={475} scale={2.38}/><Tree x={786} y={469} scale={1.58} color="#396f5b"/>
    {[0,1].map(side=><g key={side} transform={side?'translate(800 0) scale(-1 1)':''}>
      <path d="M0 455Q40 415 75 453Q110 431 145 460Q180 440 230 470L0 520Z" fill="#366956"/>
      <path d="M0 475Q30 434 85 467Q128 452 166 478Q210 462 255 486L0 530Z" fill="#17483d"/>
      <path d="M0 501L279 474L95 530H0Z" fill="#103e34"/>
    </g>)}
  </svg>;
}
