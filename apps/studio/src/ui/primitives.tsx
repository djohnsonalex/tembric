import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";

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

export function EmptyState({
  title,
  message,
  action
}: {
  title?: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {title && <h3>{title}</h3>}
      <p>{message}</p>
      {action}
    </div>
  );
}

export function CopyableLine({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="copyable-line">
      <div>
        <span className="label">{label}</span>
        <code>{value}</code>
      </div>
      <Button variant="ghost" onClick={() => void handleCopy()}>{copied ? "Copied" : "Copy"}</Button>
    </div>
  );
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
