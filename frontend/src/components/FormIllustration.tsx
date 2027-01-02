export type FormScene='enrol'|'edit'|'course'|'intake'|'campus'|'contact'|'correction';

function Enrol(){
  return <>
    <g transform="rotate(-8 58 65)">
      <rect x="37" y="29" width="41" height="26" rx="11" fill="#ffbc5d"/>
      <rect x="15" y="63" width="87" height="35" rx="7" fill="#39877b"/>
      <rect x="22" y="39" width="73" height="64" rx="16" fill="#60bc9d"/>
      <rect x="30" y="72" width="56" height="25" rx="7" fill="#ffc05d"/>
      <path d="M31 80H85M40 80v6M35 55q0-7 10-7"/>
    </g>
    <g className="badge-swing">
      <rect x="72" y="26" width="111" height="73" rx="10" fill="#fffdf3"/>
      <path fill="#82c9dd" d="M72 48V36Q72 26 82 26H173Q183 26 183 36V48Z"/>
      <rect x="116" y="16" width="22" height="21" rx="5" fill="#ffd067"/>
      <path d="M122 23h10M132 62h38m-38 10h26m-26 10h32"/>
      <path fill="#4b9985" d="M85 88q1-15 18-15t17 15Z"/>
      <circle cx="103" cy="66" r="13" fill="#f7b883"/>
      <path fill="#244442" d="M90 66Q86 49 102 51Q119 49 116 66L107 59Q102 64 90 66Z"/>
      <path d="M99 67v1m8-1v1m-6 5q2 2 4 0" strokeWidth="1.8"/>
    </g>
    <circle cx="176" cy="90" r="16" fill="#257969"/><path d="M169 90h14m-7-7v14" stroke="white" strokeWidth="3.5"/>
  </>;
}

function Edit(){
  return <>
    <g transform="rotate(-6 97 60)">
      <rect x="38" y="17" width="114" height="85" rx="9" fill="#f8bd6f"/>
      <rect x="44" y="13" width="114" height="84" rx="8" fill="#fffef3"/>
      {[29,48,67,86].map(y=><path key={y} d={'M37 '+y+'h15'} strokeWidth="4"/>)}
      <circle cx="78" cy="43" r="13" fill="#b5ddda"/>
      <circle cx="78" cy="39" r="4" fill="#428576"/>
      <path d="M70 51q8-11 16 0" fill="#428576"/>
      <path d="M101 38h43m-43 10h26M65 65h58M65 78h19" stroke="#83a4a2"/>
      <path d="M90 81q8-14 10-5t9-3q-2 11 8 6" stroke="#258472"/>
    </g>
    <g className="writing">
      <path d="M113 82L122 60L171 11Q177 5 185 13T187 26L138 75Z" fill="#ffbe56"/>
      <path d="M113 82L122 60L138 75Z" fill="#fff2ce"/>
      <path d="M113 82L117 73L122 79Z" fill="#18453f"/>
      <path d="M130 67L173 24M160 22l16 15"/>
      <path fill="#ff8b7a" d="M166 16L172 10Q179 5 186 13Q193 20 187 26L182 32Z"/>
    </g>
  </>;
}

function Course(){
  return <>
    <path d="M23 68Q66 63 105 84Q147 62 187 68L199 98Q149 96 105 109Q61 96 11 98Z" fill="#54789b"/>
    <path d="M36 58Q73 57 105 81Q137 57 174 58L185 90Q148 86 105 103Q62 86 25 90ZM105 81V103" fill="#fffbe8"/>
    <path stroke="#a2b8bc" d="M45 69q26 0 45 12m-48-3q20 0 34 7m51-5q18-10 39-11m-29 16q16-7 32-7"/>
    <g className="rocket-lift">
      <path fill="#ffb945" d="M96 57Q93 72 105 84Q117 72 114 57Z"/>
      <path fill="#f38562" d="M91 37Q72 43 76 65L95 55H115L134 65Q138 43 119 37Z"/>
      <path fill="#fffaf0" d="M94 60Q83 31 105 10Q127 31 116 60Z"/>
      <path fill="#f38562" d="M93 28Q97 17 105 10Q113 17 117 28Z"/>
      <circle cx="105" cy="42" r="7" fill="#80d2dd"/>
    </g>
  </>;
}

function Intake(){
  return <>
    {[0,1,2].map(i=><g transform={'translate('+(12+63*i)+' '+(i===1?12:25)+')'} key={i}>
      <g className="seat-rise" style={{animationDelay:i*100+'ms'}}>
        <path d="M11 53L7 75M47 53L51 75M15 28V51M43 28V51" strokeWidth="4"/>
        <rect x="4" y="8" width="50" height="33" rx="8" fill={i===1?'#ffbd59':'#76bdac'}/>
        <path d="M9 45H49L57 55Q59 62 52 62H6Q-1 62 1 55Z" fill={i===1?'#ffdd89':'#b7e5cf'}/>
        <path d="M3 55H55"/>
        {i===1?<path d="M21 25l5 6 11-13" strokeWidth="4"/>:<path d="M14 17H44" stroke="#def6e7"/>}
      </g>
    </g>)}
  </>;
}

function Campus(){
  return <>
    <path fill="#91c5de" d="M19 49L30 31H180L191 49V98H19Z"/>
    <path fill="#fff1c8" d="M22 50H188V98H22Z"/>
    {[32,54,141,163].map(x=><path key={x} transform={'translate('+x+' 60)'} d="M0 29V7a7 7 0 0 1 14 0V29ZM0 17H14" fill="#65a99e"/>)}
    <path d="M71 48H139V99H71ZM105 29V5" fill="#ffdf9e"/>
    <path className="campus-flag" d="M105 6q11-5 27 1l-6 6 6 7q-12-6-27 0Z" fill="#ff8b5b"/>
    <path d="M60 52L105 24L150 52Z" fill="#438a7a"/>
    <circle cx="105" cy="41" r="5" fill="#ffeab6"/>
    <path d="M83 61v35m44-35v35" strokeWidth="6"/>
    <path d="M94 98V75a11 11 0 0 1 22 0V98ZM105 76V98" fill="#4e958c"/>
    <path d="M63 105v-7h84v7Z" fill="#fff6db"/>
    {[18,192].map(x=><g key={x} transform={'translate('+x+' 92)'}><ellipse rx="12" ry="22" cy="-12" fill="#8ac685"/><path d="M0 11V-20"/></g>)}
  </>;
}

function Contact(){
  return <>
    <path fill="#f5b757" d="M114 68H129V105H114ZM98 103H145"/>
    <path d="M68 79V38Q68 14 94 14H153Q179 14 179 39V79Z" fill="#77beaf"/>
    <path d="M68 79V38Q68 14 94 14Q119 14 119 38V79Z" fill="#2f6d66"/>
    <path d="M149 51V8H179V23H149" fill="#ff8861"/><circle cx="149" cy="52" r="5" fill="#ffda85"/>
    <g className="letter-float">
      <rect x="19" y="45" width="86" height="54" rx="6" fill="#fff8e6"/>
      <path d="M21 96L57 68H69L103 96M20 48L57 78Q62 82 67 78L104 48" fill="#ffdb95"/>
      <circle cx="62" cy="76" r="7" fill="#f38b62"/>
    </g>
  </>;
}

function Correction(){
  return <>
    <path d="M41 11H115L137 33V104H41Z" fill="#fffdf1"/>
    <path d="M115 11V33H137Z" fill="#ffbf72"/>
    <path d="M55 31H96M55 46H114M55 88H104" stroke="#779e97"/>
    <path d="M55 61L66 72M55 72L66 61" stroke="#d76449" strokeWidth="4"/>
    <g className="lens-scan">
      <path d="M143 75L173 100" strokeWidth="16"/><path d="M143 75L173 100" stroke="#fdaf64" strokeWidth="10"/>
      <circle cx="121" cy="57" r="33" fill="#87c6dc"/>
      <circle cx="121" cy="57" r="26" fill="#e6f9f2"/>
      <path d="M110 58L118 66L134 48" strokeWidth="5" stroke="#258673"/>
      <path d="M102 54Q104 44 112 41" stroke="white" strokeWidth="5"/>
    </g>
  </>;
}

const scenes={enrol:Enrol,edit:Edit,course:Course,intake:Intake,campus:Campus,contact:Contact,correction:Correction};

export function FormIllustration({scene}:{scene:FormScene}){
  const Picture=scenes[scene];
  return <svg className="form-art" viewBox="0 0 210 116" aria-hidden="true" stroke="#214941" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="105" cy="103" rx="92" ry="6" fill="#194c3c" opacity=".12" stroke="none"/>
    <circle cx="104" cy="61" r="53" fill="var(--art-disc)" stroke="none"/>
    <Picture/>
    <path fill="#ffd365" strokeWidth="1.6" d="M16 14Q16 22 24 22Q16 22 16 30Q16 22 8 22Q16 22 16 14ZM194 41Q194 47 200 47Q194 47 194 53Q194 47 188 47Q194 47 194 41Z"/>
  </svg>;
}
