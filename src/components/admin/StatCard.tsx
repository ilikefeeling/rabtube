interface Props {
  label: string;
  value: string;
  sub?: string;
  color?: string;
  icon?: React.ReactNode;
  trend?: 'up' | 'down' | 'neutral';
}

export default function StatCard({ label, value, sub, color = '#0F766E', icon }: Props) {
  return (
    <div className="bg-white rounded-2xl border-2 border-[#94A3B8] shadow-[0_2px_6px_rgba(11,31,58,0.05)] p-4 sm:p-5">
      <div className="flex items-center justify-between mb-2.5">
        <p className="text-[11px] font-bold text-[#516178] tracking-wide">{label}</p>
        {icon && <div className="text-slate-400 text-sm">{icon}</div>}
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-2xl font-extrabold tabular-nums" style={{ color }}>
          {value}
        </span>
      </div>
      {sub && <p className="text-[11px] font-medium text-[#516178] mt-1.5 tabular-nums">{sub}</p>}
    </div>
  );
}
