import { ImageUp, Loader2 } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';

export function TcgImageDrop({
  label,
  hint,
  accept,
  busy,
  onFile,
  compact = false,
}: {
  label: string;
  hint: string;
  accept: string;
  busy: boolean;
  onFile: (file: File) => void;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const drop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file) onFile(file);
  };

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={event => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={`flex w-full min-w-0 items-center justify-center gap-2 rounded-xl border border-dashed text-center transition disabled:opacity-60 ${
          compact ? 'px-2 py-2 text-xs' : 'flex-col px-3 py-4 text-sm'
        } ${over ? 'border-glow-cyan bg-glow-cyan/10 text-white' : 'border-white/20 bg-white/[0.03] text-white/70 hover:border-white/35 hover:text-white'}`}
      >
        {busy ? <Loader2 size={compact ? 14 : 18} className="animate-spin" /> : <ImageUp size={compact ? 14 : 18} />}
        <span className="min-w-0 font-semibold">{label}</span>
        {!compact && <span className="text-[11px] text-white/45">{hint}</span>}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}
