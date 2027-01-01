import { useId, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Check, Send, TriangleAlert, X } from 'lucide-react';
import { ConfirmationArt } from './ConfirmationArt';
import { ActionButton } from './ActionButton';
import './confirmation.css';

type Confirmation = {
  title: string;
  description: string;
  action: string;
  tone: 'send' | 'approve' | 'danger';
};

export function useConfirmation() {
  const id=useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const resolver = useRef<((accepted: boolean) => void) | null>(null);
  const [options, setOptions] = useState<Confirmation>();

  function ask(options: Confirmation) {
    const element = dialog.current;
    if (!element || resolver.current) return Promise.resolve(false);
    flushSync(() => setOptions(options));
    return new Promise<boolean>(resolve => {
      resolver.current = resolve;
      element.returnValue = '';
      element.showModal();
      element.querySelector<HTMLButtonElement>('.confirm-cancel')?.focus();
    });
  }

  const Icon = options?.tone === 'danger' ? TriangleAlert : options?.tone === 'approve' ? Check : Send;
  const confirmation = createPortal(
    <dialog ref={dialog} className="confirm-dialog" data-tone={options?.tone}
      aria-labelledby={id+"-title"} aria-describedby={id+"-description"}
      onKeyDown={event=>{if(event.key==='Escape')event.stopPropagation()}}
      onClick={event => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      onClose={event => {
        resolver.current?.(event.currentTarget.returnValue === 'accept');
        resolver.current = null;
      }}>
      <form method="dialog">
        <header>
          {options && <ConfirmationArt tone={options.tone}/>}
          <button type="submit" value="cancel" aria-label="Close dialog"><X size={19}/></button>
        </header>
        <h2 id={id+"-title"}>{options?.title}</h2>
        <p id={id+"-description"}>{options?.description}</p>
        <footer>
          <ActionButton type="submit" className="confirm-cancel" variant="outline" value="cancel">Cancel</ActionButton>
          <ActionButton type="submit" value="accept" icon={<Icon size={16} aria-hidden="true"/>}>{options?.action}</ActionButton>
        </footer>
      </form>
    </dialog>, document.body
  );
  return { ask, confirmation };
}
