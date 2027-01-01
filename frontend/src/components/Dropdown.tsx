import {Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import type {KeyboardEvent, ReactNode, SelectHTMLAttributes} from 'react';
import {Check, ChevronDown} from 'lucide-react';
import './dropdown.css';

type Option={value?:number|string;disabled?:boolean;children?:ReactNode};
type Props=Omit<SelectHTMLAttributes<HTMLSelectElement>,'multiple'|'size'>;
function labelText(node:ReactNode):string{
  return Children.toArray(node).map(item=>isValidElement<Option>(item)?labelText(item.props.children):String(item)).join('');
}

// The hidden select keeps native validation, FormData, reset and existing change handlers.
export function Dropdown({children,id,value,defaultValue,disabled,required,onChange,name,form,...props}:Props){
  const uid=useId();
  const button=useRef<HTMLButtonElement>(null);
  const native=useRef<HTMLSelectElement>(null);
  const menu=useRef<HTMLDivElement>(null);
  const typing=useRef({text:'',at:0});
  const [local,setLocal]=useState(defaultValue);
  const [active,highlight]=useState<number|null>(null);
  const [invalid,warn]=useState(false);
  const items=Children.toArray(children).filter(isValidElement<Option>).map(({props:p})=>{
    const label=labelText(p.children).replace(/\s+/g,' ').trim();
    return {label,value:String(p.value??label),disabled:!!p.disabled};
  });
  const enabled=items.flatMap((item,i)=>item.disabled?[]:[i]);
  const selected=items.findIndex(item=>item.value===String(value??local??''));
  const current=selected<0?enabled[0]:selected;
  const open=active!==null&&!disabled&&enabled.length>0;
  const pick=(index:number)=>{
    const field=native.current;
    if(!field||!items[index]||items[index].disabled)return;
    highlight(null);
    warn(false);
    button.current?.focus({preventScroll:true});
    if(field.selectedIndex!==index){
      field.selectedIndex=index;
      field.dispatchEvent(new Event('change',{bubbles:true}));
    }
  };
  useEffect(()=>{
    const parent=native.current?.form;
    function reset(){setLocal(defaultValue);warn(false);highlight(null)}
    parent?.addEventListener('reset',reset);
    return ()=>parent?.removeEventListener('reset',reset);
  },[defaultValue,form]);

  useLayoutEffect(()=>{
    const anchor=button.current, list=menu.current;
    if(!open||!anchor||!list)return;
    list.showPopover?.();
    function place(){
      if(!anchor||!list)return;
      const rect=anchor.getBoundingClientRect();
      const width=Math.min(innerWidth-24,Math.max(rect.width,220));
      const above=rect.top-14, below=innerHeight-rect.bottom-14;
      const up=below<Math.min(list.scrollHeight+2,310)&&above>below;
      Object.assign(list.style,{
        left:Math.max(12,Math.min(rect.left,innerWidth-width-12))+'px',width:width+'px',
        maxHeight:Math.max(0,Math.min(310,up?above:below))+'px',
        top:up?'auto':rect.bottom+6+'px',bottom:up?innerHeight-rect.top+6+'px':'auto',
        transformOrigin:up?'bottom':'top',
      });
    }
    function dismiss(e:Event){
      if(e.target instanceof Node&&!list?.contains(e.target)&&!anchor?.contains(e.target))highlight(null);
    }
    place();
    document.addEventListener('pointerdown',dismiss,true);
    document.addEventListener('focusin',dismiss,true);
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)highlight(null);
    });
    observer.observe(anchor);
    document.addEventListener('scroll',place,true);
    window.addEventListener('resize',place);
    return ()=>{
      list.hidePopover?.();
      document.removeEventListener('pointerdown',dismiss,true);
      document.removeEventListener('focusin',dismiss,true);
      observer.disconnect();
      document.removeEventListener('scroll',place,true);
      window.removeEventListener('resize',place);
    };
  },[open,items.length]);
  useLayoutEffect(()=>{
    const list=menu.current;
    if(!list||active===null)return;
    const row=list.children[active] as HTMLElement|undefined;
    if(!row)return;
    if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop-5;
    else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)
      list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight+5;
  },[active]);

  function keydown(e:KeyboardEvent<HTMLButtonElement>){
    if(e.key==='Tab'){highlight(null);return}
    if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();highlight(null);return}
    if(e.ctrlKey||e.metaKey||!enabled.length)return;
    const start=active??current;
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();
      if(open)pick(start);else highlight(enabled.includes(current)?current:enabled[0]);
      return;
    }
    if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
      e.preventDefault();
      const step=e.key==='ArrowUp'?-1:1;
      const next=Math.min(enabled.length-1,Math.max(0,enabled.indexOf(start)+step));
      highlight(e.key==='Home'?enabled[0]:e.key==='End'?enabled[enabled.length-1]:enabled[next]);
    }else if(e.key.length===1&&!e.altKey){
      e.preventDefault();
      const now=Date.now(),char=e.key.toLowerCase();
      const prefix=now-typing.current.at<650?typing.current.text:'';
      const text=prefix===char?char:prefix+char;
      typing.current={text,at:now};
      const from=text.length===1?start+1:start;
      const match=[...enabled.filter(i=>i>=from),...enabled.filter(i=>i<from)].find(i=>items[i].label.toLowerCase().startsWith(text));
      if(match!==undefined)highlight(match);
    }
  }

  return <>
    <button type="button" id={id} ref={button} className="choice-trigger" role="combobox"
      aria-expanded={open} aria-controls={open?uid:undefined} aria-required={required}
      aria-label={props['aria-label']??(name==='kind'?'Document type':undefined)}
      aria-invalid={invalid||undefined} aria-activedescendant={open?uid+'-'+active:undefined}
      disabled={disabled||!enabled.length} title={items[current]?.label}
      onClick={()=>highlight(open?null:enabled.includes(current)?current:enabled[0])} onKeyDown={keydown}>
      <span>{items[current]?.label??'No options available'}</span><ChevronDown size={16} aria-hidden="true"/>
    </button>
    <select ref={native} hidden aria-hidden="true" className="choice-field" tabIndex={-1}
      name={name} form={form} value={value} defaultValue={defaultValue} disabled={disabled} required={required}
      onInvalid={e=>{e.preventDefault();warn(true);button.current?.focus()}}
      onChange={e=>{setLocal(e.target.value);warn(false);onChange?.(e)}}>
      {children}
    </select>
    {invalid&&<small role="alert" className="choice-error">Choose an option.</small>}
    {open&&<div ref={menu} popover="manual" className="choice-menu" id={uid} role="listbox"
      aria-label={props['aria-label']??'Available choices'} onMouseDown={e=>e.preventDefault()}
      onClick={e=>{e.preventDefault();e.stopPropagation()}}>
      {items.map((item,i)=><div key={i} id={uid+'-'+i} role="option" aria-selected={i===current}
        aria-disabled={item.disabled} data-active={active===i} onClick={()=>pick(i)}>
        <span>{item.label}</span>{i===current&&<Check size={16} aria-hidden="true"/>}
      </div>)}
    </div>}
  </>;
}
