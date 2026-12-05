import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";

const PROMPT_FOOT_STYLE: CSSProperties = {
  borderTop: 0,
  background: "#fff",
};

const FOCUSABLE ="button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

const DIALOG_STYLE: CSSProperties = {
  border: 0,
  padding: 0,
  background: "transparent",
  margin: "auto",
  width: "min(480px, calc(100vw - 32px))",
  maxWidth: "calc(100vw - 32px)",
};

type BackdropClick = {
  onPointerDown: (event: PointerEvent<HTMLDialogElement>) => void;
  onClick: (event: MouseEvent<HTMLDialogElement>) => void;
};

function useBackdropClick(onBackdropClick: () => void): BackdropClick {
  const pressedOnBackdrop = useRef(false);

  return {
    onPointerDown: (event) => {
      pressedOnBackdrop.current = event.target === event.currentTarget;
    },
    onClick: (event) => {
      const releasedOnBackdrop = event.target === event.currentTarget;

      if (!pressedOnBackdrop.current || !releasedOnBackdrop) return;

      onBackdropClick();
    },
  };
}

export function Modal({
  open,
  title,
  titleLang,
  description,
  onClose,
  footer,
  busy = false,
  dirty = false,
  stackFooter = false,
  children,
}: {
  open: boolean;
  title: ReactNode;
  // The language of the title, when it is word content in a language the word font covers.
  titleLang?: string | undefined;
  description?: string;
  onClose: () => void;
  footer?: ReactNode;
  busy?: boolean;
  dirty?: boolean;
  stackFooter?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [asking, setAsking] = useState(false);

  const requestClose = () => {
    if (busy) return;

    if (dirty) {
      setAsking(true);
      return;
    }

    onClose();
  };

  const discard = () => {
    setAsking(false);
    onClose();
  };

  const backdrop = useBackdropClick(requestClose);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;

    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();

    // Not every engine moves focus into the dialog on showModal().
    if (open) element.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;

        event.preventDefault();
        requestClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onPointerDown={backdrop.onPointerDown}
      onClick={backdrop.onClick}
      style={DIALOG_STYLE}
    >
      <div className="modal">
        <div className="modal-head">
          <div>
            <h3 id={titleId} lang={titleLang}>
              {title}
            </h3>
            {description !== undefined && <p>{description}</p>}
          </div>
          <button type="button" className="btn-icon" aria-label="Close" disabled={busy} onClick={requestClose}>
            <X className="i" aria-hidden="true" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer !== undefined && (
          <div className={stackFooter ? "modal-foot modal-foot-stack" : "modal-foot"}>{footer}</div>
        )}
      </div>

      {asking && <DiscardPrompt onKeep={() => setAsking(false)} onDiscard={discard} />}
    </dialog>
  );
}

type DiscardPromptProps = {
  onKeep: () => void;
  onDiscard: () => void;
};

function DiscardPrompt({ onKeep, onDiscard }: DiscardPromptProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const backdrop = useBackdropClick(onKeep);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;

    const returnFocus = document.activeElement;

    if (!element.open) element.showModal();
    keepEditing.current?.focus();

    return () => {
      if (returnFocus instanceof HTMLElement) returnFocus.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;

        event.preventDefault();
        event.stopPropagation();
        onKeep();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onKeep();
      }}
      onPointerDown={backdrop.onPointerDown}
      onClick={(event) => {
        event.stopPropagation();
        backdrop.onClick(event);
      }}
      style={DIALOG_STYLE}
    >
      <div className="modal">
        <div className="modal-head">
          <div>
            <h3 id={titleId}>Discard changes?</h3>
            <p>What you’ve entered here will be lost.</p>
          </div>
          <button type="button" className="btn-icon" aria-label="Close" onClick={onKeep}>
            <X className="i" aria-hidden="true" />
          </button>
        </div>
        <div className="modal-foot modal-foot-stack" style={PROMPT_FOOT_STYLE}>
          <button ref={keepEditing} type="button" className="btn btn-ghost" onClick={onKeep}>
            Keep editing
          </button>
          <Button variant="danger" onClick={onDiscard}>
            Discard
          </Button>
        </div>
      </div>
    </dialog>
  );
}
