import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, PointerEvent as ReactPointerEvent } from 'react';
import { Eraser, ImageUp, PenTool } from 'lucide-react';

export function SignaturePad({ value, onChange }: { value: string; onChange: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<'draw' | 'upload'>('draw');
  const [isDrawing, setIsDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#0f172a';
  }, [mode]);

  function getCoords(e: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!isDrawing) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function handlePointerUp() {
    if (!isDrawing) return;
    setIsDrawing(false);
    if (canvasRef.current) onChange(canvasRef.current.toDataURL('image/png'));
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    }
    onChange('');
  }

  function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const image = new Image();
      image.onload = () => {
        // Limita el tamaño: el valor viaja en cada autoguardado.
        const scale = Math.min(1, 800 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        onChange(canvas.toDataURL('image/png'));
      };
      image.onerror = () => window.alert('No se pudo leer la imagen de la firma. Usa un archivo PNG o JPG.');
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="flex flex-col gap-2 rounded-[10px] bg-bg-light p-2.5">
      <div className="flex items-center justify-between gap-1">
        <div className="flex rounded-[8px] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setMode('draw')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-[6px] border-none px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              mode === 'draw' ? 'bg-primary text-white' : 'bg-transparent text-main'
            }`}
          >
            <PenTool className="h-3 w-3" />
            Dibujar
          </button>
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-[6px] border-none px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              mode === 'upload' ? 'bg-primary text-white' : 'bg-transparent text-main'
            }`}
          >
            <ImageUp className="h-3 w-3" />
            Subir foto
          </button>
        </div>

        {value && (
          <button
            type="button"
            onClick={clearCanvas}
            className="inline-flex cursor-pointer items-center gap-1 border-none bg-transparent text-[11px] font-semibold text-brand-red hover:underline"
          >
            <Eraser className="h-3 w-3" />
            Limpiar
          </button>
        )}
      </div>

      {mode === 'draw' ? (
        <div className="relative overflow-hidden rounded-[8px] border border-dashed border-muted/40 bg-white">
          <canvas
            ref={canvasRef}
            width={300}
            height={90}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block h-[90px] w-full cursor-crosshair touch-none"
          />
          {!value && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-muted/70">
              Dibuja tu firma aquí con el cursor
            </span>
          )}
        </div>
      ) : (
        <label className="flex h-[90px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[8px] border border-dashed border-primary/40 bg-white p-2 text-center hover:bg-primary/5">
          {value && value.startsWith('data:image/') ? (
            <img src={value} alt="Vista previa firma" className="max-h-[70px] object-contain" />
          ) : (
            <>
              <ImageUp className="h-5 w-5 text-primary" />
              <span className="text-[11px] font-medium text-muted">
                Haz clic para subir foto de firma (.png, .jpg)
              </span>
            </>
          )}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleImageUpload}
            className="hidden"
          />
        </label>
      )}
    </div>
  );
}
