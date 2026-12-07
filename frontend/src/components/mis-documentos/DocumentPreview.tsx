import { LiveReadonlyBox } from './LiveReadonlyBox';
import { resolveBoxValue } from './docState';
import type { RefObject } from 'react';
import type { PageRect } from '../../hooks/usePageRects';
import type { UserDocItem } from './types';

interface DocumentPreviewProps {
  doc: UserDocItem;
  loading: boolean;
  hostRef: RefObject<HTMLDivElement | null>;
  pageRects: PageRect[];
  values: Record<string, string>;
}

export function DocumentPreview({ doc, loading, hostRef, pageRects, values }: DocumentPreviewProps) {
  return (
              <div className="min-h-[500px] min-w-0 flex-1 overflow-x-auto rounded-[15px] bg-card p-3 sm:p-5 lg:h-full lg:overflow-y-auto">
                {loading ? (
                  <p className="py-12 text-center text-sm font-semibold text-muted">
                    Cargando documento…
                  </p>
                ) : (
                  <div className="relative w-full">
                    <div ref={hostRef} />

                    <div className="pointer-events-none absolute inset-0">
                      {pageRects.map((rect) => (
                        <div
                          key={rect.page}
                          className="absolute"
                          style={{
                            left: rect.left,
                            top: rect.top,
                            width: rect.width,
                            height: rect.height,
                          }}
                        >
                          {doc.boxes
                            .filter((b) => b.page === rect.page)
                            .map((box) => (
                              <LiveReadonlyBox
                                key={box.id || `${box.labelId || box.label}-${box.x_pct}-${box.y_pct}`}
                                box={box}
                                rect={rect}
                                liveValue={resolveBoxValue(box, values, doc.labels)}
                              />
                            ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
  );
}
