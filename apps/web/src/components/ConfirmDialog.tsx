'use client';

import { useEffect, useId, useRef } from 'react';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busyLabel?: string;
  cancelLabel?: string;
  hideCancel?: boolean;
  confirmVariant?: 'danger' | 'primary';
  isBusy?: boolean;
  errorMessage?: string | null;
  dialogId?: string;
  confirmButtonId?: string;
  cancelButtonId?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Accessible confirmation modal card backed by native <dialog>.showModal().
 * Blocks Escape and backdrop dismissal while an async destructive action is in flight.
 */
export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = 'Delete',
  busyLabel = 'Deleting...',
  cancelLabel = 'Cancel',
  hideCancel = false,
  confirmVariant = 'danger',
  isBusy = false,
  errorMessage = null,
  dialogId,
  confirmButtonId,
  cancelButtonId,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  function isPointerOutsideDialog(e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  }

  return (
    <dialog
      ref={dialogRef}
      id={dialogId}
      className={`confirm-dialog${hideCancel ? ' confirm-dialog--notice' : ''}`}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      {...({ closedby: isBusy ? 'none' : 'any' } as Record<string, string>)}
      onCancel={(e) => {
        e.preventDefault();
        if (!isBusy) {
          onCancel();
        }
      }}
      onClose={() => {
        if (isOpen && !isBusy) {
          onCancel();
        }
      }}
      onPointerDown={(e) => {
        const dialog = dialogRef.current;
        if (!dialog || isBusy || 'closedBy' in HTMLDialogElement.prototype) {
          pressedOutsideRef.current = false;
          return;
        }
        pressedOutsideRef.current = isPointerOutsideDialog(e, dialog);
      }}
      onPointerUp={(e) => {
        const dialog = dialogRef.current;
        if (!dialog || isBusy || 'closedBy' in HTMLDialogElement.prototype) {
          pressedOutsideRef.current = false;
          return;
        }
        const shouldClose = pressedOutsideRef.current && isPointerOutsideDialog(e, dialog);
        pressedOutsideRef.current = false;
        if (shouldClose) {
          onCancel();
        }
      }}
    >
      {isOpen && (
        <div className="confirm-dialog-body">
          <h1 id={titleId} className="confirm-dialog-title">
            {title}
          </h1>
          <p id={descriptionId} className="confirm-dialog-description">
            {description}
          </p>

          {errorMessage && (
            <div className="alert alert-error confirm-dialog-error" role="alert">
              {errorMessage}
            </div>
          )}

          <div className="confirm-dialog-actions">
            {!hideCancel && (
              <button
                type="button"
                id={cancelButtonId}
                className="btn btn-secondary confirm-dialog-cancel"
                autoFocus
                disabled={isBusy}
                onClick={onCancel}
              >
                {cancelLabel}
              </button>
            )}
            <button
              type="button"
              id={confirmButtonId}
              className={`btn ${confirmVariant === 'danger' ? 'btn-danger ' : ''}confirm-dialog-confirm`}
              autoFocus={hideCancel}
              disabled={isBusy}
              onClick={onConfirm}
            >
              {isBusy ? busyLabel : confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
