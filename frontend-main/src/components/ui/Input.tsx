import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: React.ReactNode;
  error?: string;
  hint?: string;
}

export default function Input({ label, error, hint, className = '', id, ...props }: InputProps) {
  const inputId = id ?? (typeof label === 'string' ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="text-sm font-semibold text-gray-700"
        >
          {label}
        </label>
      )}
      <input
        id={inputId}
        className={[
          'block w-full rounded-xl border px-3.5 py-2.5 text-sm text-gray-900 placeholder-gray-400',
          'bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/50 focus:border-brand-400',
          'transition-all duration-150 shadow-sm',
          error ? 'border-red-400 focus:ring-red-300/50' : 'border-gray-200 hover:border-gray-300',
          className,
        ].join(' ')}
        {...props}
      />
      {hint && !error && <p className="text-xs text-gray-500">{hint}</p>}
      {error && <p className="text-xs text-red-500 flex items-center gap-1">⚠ {error}</p>}
    </div>
  );
}

interface TextAreaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: React.ReactNode;
  error?: string;
}

export function TextArea({ label, error, className = '', id, ...props }: TextAreaProps) {
  const inputId = id ?? (typeof label === 'string' ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-semibold text-gray-700">
          {label}
        </label>
      )}
      <textarea
        id={inputId}
        rows={4}
        className={[
          'block w-full rounded-xl border px-3.5 py-2.5 text-sm text-gray-900 placeholder-gray-400',
          'bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/50 focus:border-brand-400',
          'transition-all duration-150 resize-y shadow-sm',
          error ? 'border-red-400' : 'border-gray-200 hover:border-gray-300',
          className,
        ].join(' ')}
        {...props}
      />
      {error && <p className="text-xs text-red-500 flex items-center gap-1">⚠ {error}</p>}
    </div>
  );
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
}

export function Select({ label, error, options, className = '', id, ...props }: SelectProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-sm font-semibold text-gray-700">
          {label}
        </label>
      )}
      <select
        id={inputId}
        className={[
          'block w-full rounded-xl border px-3.5 py-2.5 text-sm text-gray-900',
          'bg-white focus:outline-none focus:ring-2 focus:ring-brand-400/50 focus:border-brand-400',
          'transition-all duration-150 shadow-sm',
          error ? 'border-red-400' : 'border-gray-200 hover:border-gray-300',
          className,
        ].join(' ')}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error && <p className="text-xs text-red-500 flex items-center gap-1">⚠ {error}</p>}
    </div>
  );
}
