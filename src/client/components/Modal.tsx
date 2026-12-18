import { type ReactNode, useEffect, useId, useRef } from 'react';
import { MissIcon } from '../icons/index.ts';
import './Modal.css';

export interface ModalProps {
  open: boolean;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  onClose?: () => void;
  dismissible?: boolean;
}

export function Modal({ open, title, children, actions, onClose, dismissible = true }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="cc-modal"
      aria-labelledby={titleId}
      onCancel={dismissible ? undefined : (event) => event.preventDefault()}
      onClose={() => {
        if (open) onClose?.();
      }}
    >
      <div className="cc-modal__panel">
        <div className="cc-modal__head">
          <h2 id={titleId} className="cc-modal__title">
            {title}
          </h2>
          {dismissible ? (
            <button
              type="button"
              className="cc-icon-button cc-modal__close"
              aria-label="Close"
              onClick={() => ref.current?.close()}
            >
              <MissIcon />
            </button>
          ) : null}
        </div>
        <div className="cc-modal__body">{children}</div>
        {actions ? <div className="cc-modal__actions">{actions}</div> : null}
      </div>
    </dialog>
  );
}
