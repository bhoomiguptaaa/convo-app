import React from "react";
import Link, { type LinkProps } from "next/link";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-indigo-500 text-white hover:bg-indigo-400 active:bg-indigo-600 border border-indigo-400/25 shadow-sm shadow-indigo-500/25",
  secondary:
    "bg-[#182034] text-slate-100 border border-slate-700/90 hover:bg-[#1e2840] hover:border-slate-600",
  ghost:
    "bg-transparent text-slate-300 border border-transparent hover:bg-[#182034]/80 hover:text-slate-50",
  danger:
    "bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 hover:border-rose-400/40",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-xs rounded-lg gap-1.5",
  md: "h-10 px-4 text-sm rounded-xl gap-2",
  lg: "h-11 px-5 text-sm rounded-xl gap-2",
};

const BASE_CLASSES =
  "inline-flex items-center justify-center font-medium transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#090d16]";

export function getButtonClassName(
  variant: ButtonVariant = "secondary",
  size: ButtonSize = "md",
  className = ""
): string {
  return `${BASE_CLASSES} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim();
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  asChild?: boolean;
  children: React.ReactNode;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  asChild = false,
  children,
  className = "",
  disabled,
  ...props
}: ButtonProps) {
  const classes = getButtonClassName(variant, size, className);

  if (asChild && React.isValidElement<{ className?: string }>(children)) {
    return React.cloneElement(children, {
      className: `${classes} ${children.props.className ?? ""}`.trim(),
    });
  }

  return (
    <button
      type={props.type ?? "button"}
      className={classes}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <>
          <span
            aria-hidden="true"
            className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin"
          />
          <span>Loading...</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}

export interface LinkButtonProps
  extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">,
    LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: React.ReactNode;
}

export function LinkButton({
  href,
  variant = "secondary",
  size = "md",
  className = "",
  children,
  ...props
}: LinkButtonProps) {
  return (
    <Link
      href={href}
      className={getButtonClassName(variant, size, className)}
      {...props}
    >
      {children}
    </Link>
  );
}

export default Button;
