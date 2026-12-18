'use client';

import React from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';

interface ValidatedInputProps {
  id: string;
  label: string;
  type?: 'text' | 'email';
  required?: boolean;
  value: string;
  onChange: (val: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  maxLength?: number;
  error?: string;
  touched?: boolean;
  autoComplete?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}

export function ValidatedInput({
  id,
  label,
  type = 'text',
  required = false,
  value,
  onChange,
  onBlur,
  placeholder,
  maxLength,
  error,
  touched,
  autoComplete,
  inputRef,
  className = '',
}: ValidatedInputProps) {
  const hasValue = value.trim().length > 0;
  const showError = Boolean(error && (touched || hasValue));
  const showSuccess = !showError && hasValue;

  const borderClass = showError
    ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/15'
    : showSuccess
      ? 'border-emerald-500 focus:border-emerald-500 focus:ring-emerald-500/15'
      : 'border-slate-300 focus:border-[#185FA5] focus:ring-blue-500/15';

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-700">
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type={type}
          required={required}
          value={value}
          maxLength={maxLength}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          autoComplete={autoComplete}
          className={`w-full rounded-xl border bg-white py-2.5 pl-3.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-200 focus:outline-none focus:ring-4 ${borderClass}`}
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

interface ValidatedTextareaProps {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  maxLength?: number;
  rows?: number;
  error?: string;
  touched?: boolean;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  className?: string;
}

export function ValidatedTextarea({
  id,
  label,
  value,
  onChange,
  onBlur,
  placeholder,
  maxLength = 1000,
  rows = 3,
  error,
  touched,
  textareaRef,
  className = '',
}: ValidatedTextareaProps) {
  const hasValue = value.trim().length > 0;
  const showError = Boolean(error && (touched || hasValue));
  const showSuccess = !showError && hasValue;

  const borderClass = showError
    ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/15'
    : showSuccess
      ? 'border-emerald-500 focus:border-emerald-500 focus:ring-emerald-500/15'
      : 'border-slate-300 focus:border-[#185FA5] focus:ring-blue-500/15';

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-700">
        {label}
      </label>
      <textarea
        ref={textareaRef}
        id={id}
        rows={rows}
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-200 focus:outline-none focus:ring-4 ${borderClass}`}
      />
      {showError && <p className="mt-1 text-xs font-medium text-rose-600 sb-slide-down">{error}</p>}
    </div>
  );
}
