import React from 'react';
import { AlertCircle, CheckCircle2, Info, XCircle } from 'lucide-react';

type AlertType = 'info' | 'success' | 'warning' | 'error';

interface AlertProps {
  type?: AlertType;
  children: React.ReactNode;
  className?: string;
}

const cfg: Record<AlertType, { icon: React.ReactNode; classes: string }> = {
  info:    { icon: <Info size={16} />,          classes: 'bg-blue-50 text-blue-800 border-blue-200' },
  success: { icon: <CheckCircle2 size={16} />,  classes: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  warning: { icon: <AlertCircle size={16} />,   classes: 'bg-yellow-50 text-yellow-800 border-yellow-200' },
  error:   { icon: <XCircle size={16} />,       classes: 'bg-red-50 text-red-800 border-red-200' },
};

export default function Alert({ type = 'info', children, className = '' }: AlertProps) {
  const { icon, classes } = cfg[type];
  return (
    <div
      className={['flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm', classes, className].join(' ')}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span>{children}</span>
    </div>
  );
}
