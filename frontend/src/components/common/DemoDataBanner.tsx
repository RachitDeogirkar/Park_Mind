import React from 'react';
import { FlaskConical } from 'lucide-react';

interface DemoDataBannerProps {
  compact?: boolean;
  text?: string;
}

export const DemoDataBanner: React.FC<DemoDataBannerProps> = ({
  compact = false,
  text = 'Simulated demo dataset active (Nagpur pilot placeholders — not live municipal feeds).',
}) => {
  if (compact) {
    return (
      <span
        title="Simulated Demo Dataset — Phase 1 Placeholder Telemetry"
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
      >
        <FlaskConical className="h-3 w-3 text-teal-700" />
        <span>Sim Demo</span>
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-100/80 px-3 py-2 text-[11px] font-medium text-slate-600">
      <FlaskConical className="h-3.5 w-3.5 shrink-0 text-teal-700" />
      <span>{text}</span>
    </div>
  );
};
