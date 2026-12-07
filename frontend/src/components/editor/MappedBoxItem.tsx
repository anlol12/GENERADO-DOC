import { memo, useLayoutEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { useAutoFit } from '../../hooks/useAutoFit';
import { clamp } from './editorUtils';
import type { PageRect } from '../../hooks/usePageRects';
import type { MappedBox } from '../../types/editor';

export const MappedBoxItem = memo(function MappedBoxItem({
  box,
  rect,
  selected,
  editMode,
  liveValue = '',
  previewMode = false,
  onSelect,
  onChange,
  onDelete,
}: {
  box: MappedBox;
  rect: PageRect;
  selected: boolean;
  editMode: boolean;
  liveValue?: string;
  previewMode?: boolean;
  onSelect: (id: string) => void;
  onChange: (id: string, changes: Partial<MappedBox>) => void;
  onDelete: (id: string) => void;
}) {
  const rectRef = useRef(rect);
  useLayoutEffect(() => {
    rectRef.current = rect;
  }, [rect]);
  const fitRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const isPatch = box.kind === 'patch';
  const isSignature = box.dataType === 'signature';
  const isImageSignature = isSignature && liveValue.startsWith('data:image/');
  const hasLiveText = !isSignature && liveValue.trim().length > 0;

  useAutoFit(isPatch ? textRef : fitRef, box.font_max, [
    box.text,
    box.label,
    box.fontFamily,
    liveValue,
    box.w_pct,
    box.h_pct,
    rect.width,
    rect.height,
  ]);

  function startDrag(e: ReactPointerEvent<HTMLDivElement>) {
    if (!editMode || previewMode) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect(box.id);
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const originX = box.x_pct;
    const originY = box.y_pct;

    const move = (ev: PointerEvent) => {
      const x = clamp(originX + ((ev.clientX - startX) / rectRef.current.width) * 100, 0, 100 - box.w_pct);
      const y = clamp(originY + ((ev.clientY - startY) / rectRef.current.height) * 100, 0, 100 - box.h_pct);
      onChange(box.id, { x_pct: x, y_pct: y });
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  }

  function startResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (!editMode || previewMode) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const originW = box.w_pct;
    const originH = box.h_pct;

    const move = (ev: PointerEvent) => {
      const w = clamp(originW + ((ev.clientX - startX) / rectRef.current.width) * 100, 1, 100 - box.x_pct);
      const h = clamp(originH + ((ev.clientY - startY) / rectRef.current.height) * 100, 0.5, 100 - box.y_pct);
      onChange(box.id, { w_pct: w, h_pct: h });
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
  }

  const canEditBox = editMode && !previewMode;
  const frame = isPatch
    ? `bg-[#ffffff] ${canEditBox ? 'border border-dashed border-brand-red' : ''} ${selected && canEditBox ? 'ring-2 ring-brand-red/40' : ''}`
    : previewMode
      ? 'bg-transparent border border-primary/30'
      : `bg-primary/10 border-2 border-dashed border-primary ${selected && canEditBox ? 'border-solid ring-2 ring-primary/40' : ''}`;

  return (
    <div
      className={`pointer-events-auto absolute z-30 box-border ${frame}`}
      style={{
        left: `${box.x_pct}%`,
        top: `${box.y_pct}%`,
        width: `${box.w_pct}%`,
        height: `${box.h_pct}%`,
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (!previewMode) onSelect(box.id);
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {canEditBox && selected && (
        <div
          onPointerDown={startDrag}
          className={`absolute -top-[22px] left-0 flex h-[22px] cursor-move touch-none select-none items-center gap-2 rounded-t-[6px] px-2 text-[10px] font-semibold text-white ${
            isPatch ? 'bg-brand-red' : 'bg-primary'
          }`}
        >
          <span className="max-w-[140px] truncate">
            {isPatch ? 'Parche' : box.label} · p.{box.page}
          </span>
          <button
            type="button"
            aria-label="Eliminar caja"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onDelete(box.id)}
            className="flex cursor-pointer items-center border-none bg-transparent p-0 text-white"
          >
            <Trash2 className="h-3 w-3" strokeWidth={2.5} />
          </button>
        </div>
      )}

      {isPatch ? (
        <textarea
          ref={textRef}
          value={box.text}
          readOnly={previewMode}
          placeholder={canEditBox ? 'Texto corregido…' : ''}
          onChange={(e) => onChange(box.id, { text: e.target.value })}
          spellCheck={false}
          style={box.fontFamily ? { fontFamily: box.fontFamily } : undefined}
          className="block h-full w-full resize-none overflow-hidden border-none bg-[#ffffff] p-0.5 font-sans leading-tight text-main outline-none placeholder:text-muted"
        />
      ) : isImageSignature ? (
        <div className="flex h-full w-full items-center justify-center overflow-hidden p-0.5">
          <img src={liveValue} alt="Firma" className="max-h-full max-w-full object-contain" />
        </div>
      ) : (
        <div
          ref={fitRef}
          style={box.fontFamily ? { fontFamily: box.fontFamily } : undefined}
          className={`flex h-full w-full items-center overflow-hidden break-words px-1 font-sans leading-tight ${
            hasLiveText ? 'font-medium text-main' : 'font-semibold text-primary/80'
          }`}
        >
          {hasLiveText ? liveValue : previewMode ? '' : box.label}
        </div>
      )}

      {canEditBox && selected && (
        <div
          onPointerDown={startResize}
          className={`absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-nwse-resize touch-none rounded-sm ${
            isPatch ? 'bg-brand-red' : 'bg-primary'
          }`}
        />
      )}
    </div>
  );
});
