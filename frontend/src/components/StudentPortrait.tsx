const hairstyles = [
  'M18 35Q9 17 23 16Q29 4 44 9Q64 4 65 23Q66 31 59 37L55 25Q43 32 30 22L23 35Z',
  'M17 39Q9 13 33 10Q59 3 65 26L61 42L55 32Q46 28 42 19Q36 31 23 33L21 42Z',
  'M19 38Q9 33 14 23Q9 12 23 14Q27 3 38 9Q48 1 55 11Q67 9 65 21Q74 29 60 38L56 27Q48 30 45 23Q37 30 30 25L23 32L22 38Z',
  'M18 38Q11 12 39 12Q67 11 62 38L56 35Q49 33 38 22Q35 29 23 32L22 39Z',
  'M18 38Q12 22 23 14L18 8Q29 11 38 8Q59 2 59 16Q68 20 61 38L56 35L54 22Q43 29 29 26L23 35Z',
  'M17 38Q12 8 40 8Q69 8 63 38L58 40L54 29H42L39 21L37 29H25L22 41Z',
  'M19 38Q8 23 23 15Q23 5 40 9Q59 6 62 20Q68 26 60 39L57 32Q55 24 51 23Q42 34 25 28L23 38Z',
  'M17 39C1 11 38 3 42 11C64 5 73 29 60 40L55 31Q45 27 42 19Q35 31 24 32L22 39Z',
];
const complexions=['#d68d5e','#ffcca0','#9f6046','#ebae7c','#b9744d'];
const shirts=['#498b83','#ef916a','#649acf','#bd87b6','#eeb453','#719b72'];
const hairColours=['#263443','#4b302a','#27232e','#563c38'];

const feminine = [1,3,5,7];
const masculine = [0,2,4,6];
const neutralHair = 'M18 39Q8 29 16 20Q15 10 29 11Q40 3 51 11Q65 12 64 25Q69 32 61 40L55 29Q43 32 36 23Q31 31 24 29L21 39Z';

export function StudentPortrait({index,gender}:{index:number;gender?:string|null}){
  const value=gender?.trim().toLowerCase();
  const styles=value==='female'||value==='f'?feminine:value==='male'||value==='m'?masculine:null;
  // Staff accounts have no gender field. Keep their existing artwork.
  const style=gender===undefined?index%hairstyles.length:styles?.[index%styles.length];
  const longHair=style!==undefined && feminine.includes(style);
  const smile=index%3===0;
  const skin=complexions[(index*3)%complexions.length];
  const shirt=shirts[index%shirts.length];
  const hair=hairColours[(index+Math.floor(index/8))%hairColours.length];
  const glasses=index%3===1;
  return <svg aria-hidden="true" viewBox="0 0 80 80" className="student-portrait"
    stroke="#302932" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill={skin}>
    <g className="portrait-pose">
      {longHair&&<path fill={hair} d="M17 32Q15 10 40 12Q65 10 64 34L69 64Q40 78 11 65Z"/>}
      {style===3&&<circle cx="45" cy="13" r="11" fill={hair}/>}
      {style===7&&[16,64].map(x=><circle key={x} cx={x} cy="46" r="12" fill={hair}/>)}
      <path fill={shirt} d="M6 89Q6 63 31 61H49Q74 63 74 89Z"/>
      <path d="M33 51V62Q40 73 47 62V51Z"/>
      {!longHair?<path fill="#fffaec" d="M32 60L40 68L30 73L25 63ZM48 60L40 68L50 73L55 63Z"/>:
        <path d="M27 63Q40 82 53 63" fill="none" stroke="#fff6dc" strokeWidth="3"/>}
      <path d="M23 35C13 27 12 46 24 46M57 35C67 27 68 46 56 46"/>
      <path d="M20 32Q20 13 40 13Q60 13 60 32L58 44C55 65 25 65 22 44Z"/>
      <path d={style===undefined?neutralHair:hairstyles[style]} fill={hair}/>
      <path d="M27 34Q30 32 34 34M46 34Q50 32 53 34" fill="none"/>
      <g className="portrait-eyes" fill="#251f25" stroke="none">
        <ellipse cx="31" cy="40" rx="2.1" ry="2.8"/><ellipse cx="49" cy="40" rx="2.1" ry="2.8"/>
      </g>
      {glasses&&<g fill="none"><circle cx="30" cy="40" r="7"/><circle cx="50" cy="40" r="7"/><path d="M37 39Q40 37 43 39M23 39L19 37M57 39L61 37"/></g>}
      <path d="M40 41L39 45H41" fill="none" stroke="#813f34" strokeWidth="1.2"/>
      <path d={smile?'M34 49Q40 57 46 49Z':'M36 50Q40 53 44 50'} fill={smile?'#fff':'none'}/>
      {longHair&&<path d="M19 46v2M61 46v2" stroke="#ffce6a" strokeWidth="3"/>}
    </g>
  </svg>;
}
