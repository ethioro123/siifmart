import React, { useState, useEffect, useId } from 'react';
import Modal from './Modal';

interface PromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (value: string) => void;
  title: string;
  message: string;
  placeholder?: string;
  defaultValue?: string;
  type?: 'text' | 'number' | 'email';
  confirmText?: string;
  cancelText?: string;
  required?: boolean;
}

export default function PromptModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  placeholder = '',
  defaultValue = '',
  type = 'text',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  required = false
}: PromptModalProps) {
  const [inputValue, setInputValue] = useState(defaultValue);
  const [error, setError] = useState('');
  const errorId = useId();

  useEffect(() => {
    if (isOpen) {
      setInputValue(defaultValue);
      setError('');
    }
  }, [isOpen, defaultValue]);

  const handleConfirm = () => {
    if (required && !inputValue.trim()) {
      setError('This field is required');
      return;
    }
    setError('');
    onConfirm(inputValue);
    onClose();
  };

  const handleClose = () => {
    setInputValue('');
    setError('');
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      size="sm"
      footer={
        <div className="flex gap-3 justify-end">
          <button
            type="button"
            onClick={handleClose}
            className="ui-action ui-action--secondary"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="ui-action ui-action--primary"
          >
            {confirmText}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {message && (
          <p className="text-[var(--theme-text-muted)] text-sm whitespace-pre-line">{message}</p>
        )}
        <div>
          <input
            type={type}
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              setError('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleConfirm();
              } else if (e.key === 'Escape') {
                handleClose();
              }
            }}
            placeholder={placeholder}
            aria-label={title}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            className="ui-input w-full"
            autoFocus
          />
          {error && (
            <p id={errorId} className="text-[var(--theme-status-danger-text)] text-xs mt-1">{error}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}

