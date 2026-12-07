import { memo, useRef } from 'react';
import { useAutoFit } from '../../hooks/useAutoFit';
import type { PageRect } from '../../hooks/usePageRects';
import type { MappedBox } from '../../types/editor';

export const LiveReadonlyBox = memo(function LiveReadonlyBox({
  box,
  rect,
  liveValue = '',
}: {
  box: MappedBox;
  rect: PageRect;
  liveValue?: string;
}) {
  const fitRef = useRef<HTMLDivElement>(null);
  const isPatch = box.kind === 'patch';
  const isSignature = box.dataType === 'signature';
  const isImageSignature = isSignature && liveValue.startsWith('data:image/');
  const hasLiveText = !isSignature && liveValue.trim().length > 0;

  useAutoFit(fitRef, box.font_max, [
    box.text,
    box.label,
    box.fontFamily,
    liveValue,
    box.w_pct,
    box.h_pct,
    rect.width,
    rect.height,
  ]);

  return (
    <div
      className={`absolute box-border ${
        isPatch ? 'bg-[#ffffff]' : 'border border-primary/35 bg-primary/5'
      }`}
      style={{
        left: `${box.x_pct}%`,
        top: `${box.y_pct}%`,
        width: `${box.w_pct}%`,
        height: `${box.h_pct}%`,
      }}
    >
      {isPatch ? (
        <div
          ref={fitRef}
          style={box.fontFamily ? { fontFamily: box.fontFamily } : undefined}
          className="flex h-full w-full items-center overflow-hidden bg-[#ffffff] px-0.5 font-sans leading-tight text-main"
        >
          {box.text}
        </div>
      ) : isImageSignature ? (
        <div className="flex h-full w-full items-center justify-center overflow-hidden p-0.5">
          <img src={liveValue} alt="Firma" className="max-h-full max-w-full object-contain" />
        </div>
      ) : (
        <div
          ref={fitRef}
          style={box.fontFamily ? { fontFamily: box.fontFamily } : undefined}
          className={`flex h-full w-full items-center overflow-hidden break-words px-1 font-sans leading-tight ${
            hasLiveText ? 'font-medium text-main' : 'text-primary/60'
          }`}
        >
          {hasLiveText ? liveValue : box.label}
        </div>
      )}
    </div>
  );
});
