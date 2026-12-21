import React from "react";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  interactive?: boolean;
  children: React.ReactNode;
}

export function Card({
  elevated = false,
  interactive = false,
  children,
  className = "",
  ...props
}: CardProps) {
  const surfaceClasses = elevated
    ? "bg-[#182034] border border-slate-700/80"
    : "bg-[#111726] border border-slate-800/90";
  const interactiveClasses = interactive
    ? "transition-colors duration-150 hover:border-slate-700 hover:bg-[#151d30]"
    : "";

  return (
    <div
      className={`rounded-2xl ${surfaceClasses} ${interactiveClasses} ${className}`.trim()}
      {...props}
    >
      {children}
    </div>
  );
}

interface CardHeaderProps {
  children: React.ReactNode;
  className?: string;
}

export function CardHeader({ children, className = "" }: CardHeaderProps) {
  return <div className={`p-6 pb-0 ${className}`}>{children}</div>;
}

interface CardTitleProps {
  children: React.ReactNode;
  className?: string;
}

export function CardTitle({ children, className = "" }: CardTitleProps) {
  return (
    <h3 className={`text-lg font-semibold tracking-tight text-slate-50 ${className}`}>
      {children}
    </h3>
  );
}

interface CardDescriptionProps {
  children: React.ReactNode;
  className?: string;
}

export function CardDescription({ children, className = "" }: CardDescriptionProps) {
  return (
    <p className={`text-sm leading-relaxed text-slate-300 mt-1 ${className}`}>
      {children}
    </p>
  );
}

interface CardContentProps {
  children: React.ReactNode;
  className?: string;
}

export function CardContent({ children, className = "" }: CardContentProps) {
  return <div className={`p-6 ${className}`}>{children}</div>;
}

interface CardFooterProps {
  children: React.ReactNode;
  className?: string;
}

export function CardFooter({ children, className = "" }: CardFooterProps) {
  return <div className={`p-6 pt-0 ${className}`}>{children}</div>;
}

export default Card;
