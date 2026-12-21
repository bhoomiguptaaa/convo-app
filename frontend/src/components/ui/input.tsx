import React from "react";

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  icon?: React.ReactNode;
  error?: string;
  hint?: string;
}

export function Input({
  label,
  icon,
  error,
  hint,
  id,
  className = "",
  ...props
}: InputProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-slate-300">
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
            {icon}
          </div>
        )}
        <input
          id={id}
          className={`w-full h-10 px-3.5 ${icon ? "pl-10" : ""} rounded-xl bg-[#111726] border border-slate-800/90 text-sm text-slate-50 placeholder:text-slate-400 hover:border-slate-700 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/25 transition-colors ${
            error ? "border-rose-500/60 focus:border-rose-400 focus:ring-rose-500/25" : ""
          } ${className}`.trim()}
          {...props}
        />
      </div>
      {error ? (
        <p className="text-xs text-rose-300">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export function Textarea({
  label,
  error,
  hint,
  id,
  className = "",
  ...props
}: TextareaProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-slate-300">
          {label}
        </label>
      )}
      <textarea
        id={id}
        className={`w-full p-3.5 rounded-xl bg-[#111726] border border-slate-800/90 text-sm text-slate-50 placeholder:text-slate-400 hover:border-slate-700 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/25 transition-colors resize-none ${
          error ? "border-rose-500/60 focus:border-rose-400 focus:ring-rose-500/25" : ""
        } ${className}`.trim()}
        {...props}
      />
      {error ? (
        <p className="text-xs text-rose-300">{error}</p>
      ) : hint ? (
        <p className="text-xs text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}

export default Input;
