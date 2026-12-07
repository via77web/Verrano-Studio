"use client";
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-brass-500 text-ink-950 hover:bg-brass-400 disabled:bg-ink-700 disabled:text-ink-400",
  secondary: "bg-ink-800 text-ink-100 border border-ink-700 hover:bg-ink-700 hover:border-ink-600 disabled:text-ink-500",
  ghost: "text-ink-200 hover:bg-ink-800 hover:text-ink-100 disabled:text-ink-500",
  danger: "bg-transparent text-err border border-ink-700 hover:bg-err/10 hover:border-err/50",
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md"; loading?: boolean }>(
  function Button({ className, variant = "secondary", size = "md", loading, disabled, children, ...props }, ref) {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 rounded-sm font-medium transition-colors disabled:cursor-not-allowed select-none whitespace-nowrap",
          size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
          variants[variant], className,
        )}
        {...props}
      >
        {loading && <span className="size-3 rounded-full border-2 border-current border-t-transparent animate-spin" aria-hidden />}
        {children}
      </button>
    );
  },
);

const field = "w-full rounded-sm bg-ink-900 border border-ink-700 px-2.5 text-[13px] text-ink-100 placeholder:text-ink-500 hover:border-ink-600 focus:border-brass-500 focus:outline-none transition-colors";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(field, "h-8", className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(field, "py-2 leading-relaxed resize-y min-h-20", className)} {...p} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...p }, ref) {
  return <select ref={ref} className={cn(field, "h-8 pr-7 appearance-none bg-[length:10px] bg-no-repeat bg-[right_8px_center] bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 10 6%22><path fill=%22%239aa1ab%22 d=%22M0 0h10L5 6z%22/></svg>')]", className)} {...p}>{children}</select>;
});

export function Label({ children, hint, htmlFor }: { children: ReactNode; hint?: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="flex items-baseline justify-between gap-2 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-300 mb-1">
      <span>{children}</span>
      {hint && <span className="normal-case tracking-normal text-ink-500 font-normal">{hint}</span>}
    </label>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return <div className={className}><Label hint={hint}>{label}</Label>{children}</div>;
}

const tones = {
  neutral: "bg-ink-800 text-ink-200 border-ink-700",
  ok: "bg-ok/10 text-ok border-ok/30",
  warn: "bg-warn/10 text-warn border-warn/30",
  err: "bg-err/10 text-err border-err/30",
  info: "bg-info/10 text-info border-info/30",
  brass: "bg-brass-500/10 text-brass-400 border-brass-500/30",
};
export function Badge({ tone = "neutral", children, className, title }: { tone?: keyof typeof tones; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cn("inline-flex items-center gap-1 h-5 px-1.5 rounded-sm border text-[11px] font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

export function SectionTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-center justify-between h-8 mb-2">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-300">{children}</h2>
      {actions}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-4 pb-5 mb-6 border-b border-ink-800">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink-100">{title}</h1>
        {description && <p className="mt-1 text-[13px] text-ink-400 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "err" | "ok"; children: ReactNode }) {
  const c = { info: "border-info/30 bg-info/5 text-ink-200", warn: "border-warn/30 bg-warn/5 text-ink-200", err: "border-err/40 bg-err/5 text-ink-100", ok: "border-ok/30 bg-ok/5 text-ink-200" }[tone];
  return <div role={tone === "err" ? "alert" : "status"} className={cn("border-l-2 px-3 py-2 text-[13px] rounded-r-sm", c)}>{children}</div>;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border border-dashed border-ink-700 rounded-md px-6 py-10 text-center">
      <p className="text-sm text-ink-200 font-medium">{title}</p>
      {children && <p className="mt-1 text-[13px] text-ink-400">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
