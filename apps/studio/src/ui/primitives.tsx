import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Badge({
  tone = "neutral",
  children
}: {
  tone?: "neutral" | "success" | "warning" | "danger";
  children: ReactNode;
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Button({
  variant = "secondary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  return <button {...props} className={`button button-${variant} ${props.className ?? ""}`} />;
}

export function StatusStrip({
  message,
  error,
  busy
}: {
  message: string | null;
  error: string | null;
  busy: boolean;
}) {
  if (!message && !error && !busy) {
    return null;
  }

  return (
    <div className={`status-strip ${error ? "status-error" : ""}`}>
      {busy ? "Working..." : error ?? message}
    </div>
  );
}
