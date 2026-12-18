'use client';

import React from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

interface StirInputProps {
  id?: string;
  label?: string;
  required?: boolean;
  value: string;
  onChange: (nextVal: string) => void;
  onRejectInput?: (errorMessage: string) => void;
  onBlur?: () => void;
  error?: string;
  touched?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}

export function StirInput({
  id = 'stir-input',
  label = 'STIR (INN) *',
  required = true,
  value,
  onChange,
  onRejectInput,
  onBlur,
  error,
  touched,
  inputRef,
  className = '',
}: StirInputProps) {
  const isComplete = /^[0-9]{9}$/.test(value);
  const showError = Boolean(error && (touched || value.length > 0));
  const showSuccess = !showError && isComplete;

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    if (raw === '') {
      onChange('');
      return;
    }
    if (!/^[0-9]+$/.test(raw)) {
      onRejectInput?.('STIR faqat raqamlardan iborat bo‘lishi kerak.');
      return;
    }
    if (raw.length > 9) {
      onRejectInput?.('STIR aniq 9 xonali bo‘lishi kerak.');
      return;
    }
    onChange(raw);
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').trim();
    if (!pasted) return;
    if (!/^[0-9]+$/.test(pasted)) {
      e.preventDefault();
      onRejectInput?.('STIR faqat raqamlardan iborat bo‘lishi kerak.');
      return;
    }
    const el = e.currentTarget;
    const selLen = (el.selectionEnd ?? 0) - (el.selectionStart ?? 0);
    const resultingLength = value.length - selLen + pasted.length;
    if (resultingLength > 9) {
      e.preventDefault();
      onRejectInput?.('STIR aniq 9 xonali bo‘lishi kerak.');
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const allowedKeys = [
      'Backspace',
      'Delete',
      'Tab',
      'Escape',
      'Enter',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
    ];
    if (allowedKeys.includes(e.key)) return;
    if (!/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      onRejectInput?.('STIR faqat raqamlardan iborat bo‘lishi kerak.');
    }
  }

  const borderClass = showError
    ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/15'
    : showSuccess
      ? 'border-emerald-500 focus:border-emerald-500 focus:ring-emerald-500/15'
      : 'border-slate-300 focus:border-[#185FA5] focus:ring-blue-500/15';

  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-700">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="numeric"
          maxLength={9}
          pattern="[0-9]{9}"
          required={required}
          value={value}
          onChange={handleChange}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          onBlur={onBlur}
          placeholder="123456789"
          autoComplete="off"
          className={`w-full rounded-xl border bg-white py-2.5 pl-3.5 pr-10 font-mono text-sm tracking-wider transition-all duration-200 focus:outline-none focus:ring-4 ${borderClass}`}
        />
        <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
          {showSuccess && <CheckCircle2 className="h-4 w-4 text-emerald-600 sb-pop" />}
          {showError && <AlertCircle className="h-4 w-4 text-rose-500 sb-pop" />}
        </div>
      </div>

      {showError && <p className="mt-1 text-xs font-medium text-rose-600 sb-slide-down">{error}</p>}
    </div>
  );
}
