import {useState} from 'react';
import {Pause, Play} from 'lucide-react';
import {Campus} from './Campus';
import './campusScene.css';

function Graduate(){
  return <g stroke="#163f39" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="134" cy="308" rx="115" ry="9" fill="#275446" opacity=".17" stroke="none"/>
    <path fill="#f6ab54" d="M48 284H217V306H48Q32 295 48 284Z"/>
    <path fill="#fff5d9" d="M67 288H217Q212 294 217 302H67Z"/>
    <path fill="#48a698" d="M62 262H226Q237 273 226 284H62Z"/>
    <path fill="#fffae9" d="M62 266H204V280H62Q67 273 62 266Z"/>
    <path d="M82 273H171M192 295H106" stroke="#c9c1a6" strokeWidth="2"/>
    <path fill="#ee754d" d="M184 273H199V299L192 294L184 299Z"/>
    <path className="owl-wave" fill="#318c7a" d="M99 212Q69 215 47 180Q36 165 33 182Q28 221 65 236Q81 243 95 234Z"/>
    <path fill="#50ac94" d="M85 173C56 212 66 261 135 261C207 261 206 208 181 173Z"/>
    <path fill="#fff1c7" d="M96 248Q94 186 134 191T173 248Q136 270 96 248Z"/>
    <path d="M115 227l5 4 5-4m12 0 5 4 5-4m-20 12 5 4 5-4" stroke="#d09953" fill="none"/>
    <path fill="#318c7a" d="M182 193Q207 201 199 243Q171 238 168 208"/>
    {[102,145].map(x=><path key={x} transform={'translate('+x+' 252)'} fill="#ffab47" d="M0 11Q0-4 8 2Q13-3 17 2Q26-3 26 11Z"/>)}
    <g className="owl-head">
      <path fill="#54b79c" d="M70 145L68 108L94 123Q133 107 175 123L202 108L198 147C226 239 41 237 70 145Z"/>
      <path fill="#fff4d5" stroke="none" d="M135 142C118 116 72 129 75 165C78 221 191 219 195 165C196 129 150 116 135 142Z"/>
      {[106,164].map(x=><g key={x}>
        <circle cx={x} cy="159" r="26" fill="#fffef0" strokeWidth="4"/>
        <g className="owl-blink">
          <circle cx={x-3} cy="159" r="12" fill="#153d39" stroke="none"/>
          <circle cx={x-6} cy="154" r="4" fill="white" stroke="none"/>
        </g>
        <ellipse cx={x} cy="191" rx="9" ry="4" fill="#fb9772" stroke="none"/>
      </g>)}
      <path d="M132 157q3-4 6 0M70 154h9m112 0h8"/>
      <path fill="#ffae44" d="M125 178Q135 166 145 178L135 190Z"/>
      <g transform="rotate(7 135 110)">
        <path fill="#143d3a" d="M87 93V119Q136 103 184 119V93Z"/>
        <path fill="#245952" d="M51 86L135 58L219 86L135 111Z"/>
        <path stroke="#ffce68" d="M135 85L76 94V122" fill="none"/>
        <circle cx="135" cy="85" r="5" fill="#ffca60"/>
        <path className="owl-tassel" fill="#ffbd52" d="M76 116Q83 118 83 140H69Q69 118 76 116Z"/>
      </g>
    </g>
  </g>
}

export function CampusScene(){
  const [paused,toggle]=useState(()=>localStorage.getItem('campus-paused')==='yes');
  return <>
    <svg aria-hidden="true" viewBox="0 0 600 320" className={'campus-scene'+(paused?' still':'')}>
      <defs>
        <g id="college-cloud" fill="#fffef5" stroke="#629d8f" strokeWidth="2">
          <path d="M0 30Q-1 14 15 16C17 2 31 4 37 10C46-11 78-5 79 15Q99 11 102 30Z"/>
          <path d="M16 37H65m8 0h9" strokeLinecap="round"/>
        </g>
        <linearGradient id="campus-fade"><stop stopColor="white" stopOpacity="0"/><stop offset=".25" stopColor="white"/></linearGradient>
        <mask id="college-edge"><rect width="600" height="320" fill="url(#campus-fade)"/></mask>
      </defs>
      <g className="campus-sun">
        <circle cx="490" cy="111" r="65" fill="#ffcf75" stroke="#e59b47" strokeWidth="2"/>
        {Array.from({length:12},(_,i)=><path key={i} d="M490 36V26" stroke="#e59b47" strokeWidth="4" strokeLinecap="round" transform={'rotate('+30*i+' 490 111)'}/>)}
      </g>
      <g className="campus-clouds"><use href="#college-cloud" x="465" y="85"/><use href="#college-cloud" x="60" y="20"/></g>
      <g className="campus-flock" fill="none" stroke="#245951" strokeWidth="2.8" strokeLinecap="round">
        <path d="M239 66q10-4 17 6q4-13 16-13m-9-18q8-3 12 4q4-8 11-8m-8 49q7-4 13 2q2-7 11-8"/>
      </g>
      <g mask="url(#college-edge)">
        <g transform="translate(114 2) scale(.65)"><Campus illustrated/></g>
      </g>
      <Graduate/>
    </svg>
    <button type="button" className="scene-control" title={paused?'Play animation':'Pause animation'}
      aria-label={paused?'Play animation':'Pause animation'} onClick={()=>{
        localStorage.setItem('campus-paused',paused?'no':'yes');toggle(!paused);
      }}>{paused?<Play size={14}/>:<Pause size={14}/>}</button>
  </>
}
