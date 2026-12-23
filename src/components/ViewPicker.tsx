import { CAMERA_VIEWS } from '../game/camera';
import type { CameraView } from '../game/types';

export function ViewPicker({ view, onPick }: { view: CameraView; onPick: (view: CameraView) => void }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-left" role="radiogroup" aria-label="Camera view">
      {CAMERA_VIEWS.map((v, i) => (
        <button
          key={v.id}
          type="button"
          role="radio"
          aria-checked={view === v.id}
          onClick={(e) => {
            onPick(v.id);
            e.currentTarget.blur();
          }}
          className={`rounded-lg border px-2.5 py-1.5 cursor-pointer ${
            view === v.id ? 'border-amber-300 bg-amber-500/20' : 'border-slate-600/80 bg-[#091323] hover:border-amber-300/60'
          }`}
        >
          <div className="flex items-center gap-1.5 text-xs font-black text-amber-100">
            <span className="text-[10px] font-bold text-slate-400 tabular-nums">{i + 1}</span>
            {v.name}
          </div>
          <div className="text-[10px] leading-snug text-slate-400">{v.hint}</div>
        </button>
      ))}
    </div>
  );
}
