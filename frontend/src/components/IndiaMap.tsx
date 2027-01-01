import {useState} from 'react';
import regions from './indiaPaths.json';
import './indiaMap.css';

// Representative label positions in the projected map coordinate system.
const centres:Record<string,[number,number]>={
 AN:[468,513], AP:[212,439], AR:[504,193], AS:[491,227], BR:[348,246],
 CH:[174,141], CT:[294,328], DH:[106,353], DL:[180,184], GA:[123,444],
 GJ:[81,302], HR:[174,172], HP:[204,115], JK:[149,79], JH:[341,286],
 KA:[158,465], KL:[167,540], LA:[194,64], LD:[97,545], MP:[212,292],
 MH:[155,368], MN:[490,261], ML:[455,247], MZ:[472,282], NL:[498,241],
 OD:[334,344], PY:[230,537], PB:[164,137], RJ:[127,226], SK:[392,204],
 TN:[208,530], TG:[225,401], TR:[452,278], UP:[254,225], UT:[220,154], WB:[383,285]
};
const small=['LD','CH','PY','DH','DL','AN','GA','SK'];
const palette=['#f9f4d9','#c5e4bd','#78cfab','#39aa91','#147666','#06493f'];
const stops=['No data','0','Up to 25%','25–50%','50–75%','75–100%'];
type Reading={value:number;count:number};

function Scenery(){
  return <svg className="atlas-scene" viewBox="0 0 1000 540" aria-hidden="true" fill="none" stroke="#346963" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <g id="atlas-cloud"><path fill="#fffef3" d="M0 27Q-2 16 10 15C9 3 25 -4 34 9C44 -14 76 -4 75 15Q93 12 96 27Z"/><path d="M11 33H49m7 0h8"/></g>
      <path id="atlas-waves" d="M0 0q7 7 14 0q7 7 14 0q7 7 14 0" stroke="#76b8ae"/>
    </defs>
    <g className="atlas-sky">
      <circle cx="782" cy="78" r="34" fill="#ffd078" stroke="#cb813d"/>
      <path stroke="#cb813d" d="M782 34v-9m-31 22-7-7m-5 36h-10m84-29 7-7m6 36h9"/>
      <use href="#atlas-cloud" x="750" y="78"/>
      <use href="#atlas-cloud" transform="translate(247 107) scale(.72)"/>
    </g>
    <path d="M637 106q8-5 15 4q2-11 13-11m-4-13q6-4 11 2q3-7 9-7M171 335q6-4 11 3q4-8 11-7" />
    <path strokeDasharray="4 7" d="M850 305c29 28 81 37 78 7c-3-30-65 45-147 28" opacity=".6"/>
    <g className="atlas-plane"><path fill="#ffb778" d="M817 263l55 14-21 8-8 19z"/><path fill="#fff9e3" d="M817 263l34 22-8 19 1-16z"/></g>
    <g transform="translate(190 394)"><g className="atlas-boat">
      <path fill="#f49761" d="M0 0h75L62 15H14Z"/>
      <path d="M36 0v-65l15 6-15 4" fill="#f49761"/>
      <path fill="#fffbed" d="M30-48L6-6h24ZM42-47q21 13 25 41H42Z"/>
    </g><use href="#atlas-waves" x="-3" y="16"/><use href="#atlas-waves" x="39" y="16"/></g>
    {[[96,368],[283,472],[111,460],[692,443],[710,383],[290,377],[233,64],[866,147],[552,490]].map(([x,y])=>
      <use key={x} href="#atlas-waves" x={x} y={y}/>)}
  </svg>
}

export function IndiaMap({readings,area,pick,metric,peak}:{
  readings:Map<string,Reading>;area:string;pick:(name:string)=>void;metric:string;peak:number
}){
  const [hover,setHover]=useState('');
  const active=hover||area;
  const current=readings.get(active);
  const feature=regions.find(r=>r.name===active);
  function colour(name:string){
    const item=readings.get(name);
    return palette[!item?.count?0:!item.value?1:1+Math.ceil(4*item.value/peak)];
  }
  return <div className="atlas-water">
    <Scenery/>
    <svg className="atlas-map" viewBox="0 0 570 640" aria-label="India by state and union territory" role="group">
      <g className="atlas-land">
        {regions.map(({name,code,path})=>{
          const item=readings.get(name)!;
          const [x,y]=centres[code];
          const toggle=()=>pick(area===name?'':name);
          return <g key={code} role="button" tabIndex={0} aria-pressed={area===name}
            aria-label={name+' · '+(item.count?item.value+' '+metric:'No data')}
            onMouseEnter={()=>setHover(name)} onMouseLeave={()=>setHover('')}
            onFocus={()=>setHover(name)} onBlur={()=>setHover('')}
            onClick={()=>{toggle();setHover('')}}
            onKeyDown={event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();toggle()}}}>
            <path d={path} fill={colour(name)} fillRule="evenodd"/>
            {small.includes(code)&&<circle cx={x} cy={y} r="8" fill="transparent" stroke="none"/>}
          </g>
        })}
      </g>
      {feature&&<path className="atlas-highlight" d={feature.path} fillRule="evenodd"/>}
      <g pointerEvents="none">
        {regions.map(({code,name})=>{
          const item=readings.get(name)!;
          if(!item.count&&active!==name&&!small.includes(code))return null;
          const [x,y]=centres[code];
          const label=item.value.toLocaleString('en-IN',{notation:'compact',maximumFractionDigits:1});
          const width=Math.max(31,12+label.length*10);
          return <g key={code} transform={'translate('+x+' '+y+')'}>
            {item.count&&!small.includes(code)?<g className="atlas-marker" key={metric}>
              <rect x={-width/2} y="-14" width={width} height="28" rx="14" fill={active===name?'#ffb96b':'#fffef4'} stroke="#164f46" strokeWidth="2"/>
              <text textAnchor="middle" y="6" fontWeight="750" fontSize="17" fill="#123e37">{label}</text>
            </g>:<circle r={active===name?8:4} fill={active===name?'#ed8e43':colour(name)} stroke="#23574e" strokeWidth="1.5"/>}
          </g>
        })}
      </g>
    </svg>
    <div className="atlas-readout">
      <span>{active||'All India'}</span>
      <strong>{active&&!current?.count?'No data':(current?.value??0).toLocaleString('en-IN')}</strong>
      <small>{metric}</small>
    </div>
    <div className="atlas-key">
      <div><span>Low</span><span>Peak {peak.toLocaleString('en-IN')}</span></div>
      <div>{palette.slice(2).map((background,i)=><i key={background} style={{background}} title={stops[i+2]}/>)}</div>
      <div>{palette.slice(0,2).map((background,i)=><span key={background}><b style={{background}}/>{stops[i]}</span>)}</div>
    </div>
    <a className="atlas-source" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
  </div>;
}
