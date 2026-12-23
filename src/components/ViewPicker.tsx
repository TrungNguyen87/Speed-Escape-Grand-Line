import { CAMERA_VIEWS } from '../game/camera';
import type { CameraView } from '../game/types';

export function ViewPicker({ view, onPick }: { view: CameraView; onPick: (view: CameraView) => void }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-left" role="radiogroup" aria-label="Camera view">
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
          className={`rounded-xl border-[3px] border-ink px-2.5 py-1.5 cursor-pointer text-ink transition-transform hover:-translate-y-0.5 ${
            view === v.id ? 'bg-gold shadow-[0_3px_0_#2b1d16]' : 'bg-white/70 hover:bg-white'
          }`}
        >
          <div className="flex items-center gap-1.5 font-display text-sm">
            <span className="text-[10px] font-black tabular-nums opacity-55">{i + 1}</span>
            {v.name}
          </div>
          <div className="text-[10px] font-bold leading-snug opacity-70 short:hidden">{v.hint}</div>
        </button>
      ))}
    </div>
  );
}
