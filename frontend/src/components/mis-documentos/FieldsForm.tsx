import { SignaturePad } from '../SignaturePad';
import type { FieldLabel } from '../../types/editor';

interface FieldsFormProps {
  fields: FieldLabel[];
  values: Record<string, string>;
  missingFields: string[];
  readOnly: boolean;
  onChange: (field: FieldLabel, value: string) => void;
}

export function FieldsForm({ fields, values, missingFields, readOnly, onChange }: FieldsFormProps) {
  return (
                <section className="rounded-[15px] bg-white p-5 shadow-sm">
                  <h3 className="mb-3 text-sm font-bold text-main">Datos del documento</h3>

                  {fields.length === 0 ? (
                    <p className="rounded-[10px] bg-bg-light p-3 text-xs text-muted">
                      Este documento no tiene campos configurados para llenar.
                    </p>
                  ) : (
                    <fieldset
                      disabled={readOnly}
                      className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0 disabled:opacity-70"
                    >
                      {fields.map((field) => (
                        <div key={field.id} className="flex flex-col gap-1">
                          <label className={`text-xs font-semibold ${missingFields.includes(field.id) ? 'text-brand-red' : 'text-main'}`}>{field.name}{missingFields.includes(field.id) && ' · requerido'}</label>

                          {field.dataType === 'signature' && readOnly ? (
                            <div className="flex h-[90px] items-center justify-center rounded-[10px] bg-bg-light p-2">
                              {values[field.id]?.startsWith('data:image/')
                                ? <img src={values[field.id]} alt="Firma" className="max-h-full max-w-full object-contain" />
                                : <span className="text-[11px] text-muted">Sin firma</span>}
                            </div>
                          ) : field.dataType === 'signature' ? (
                            <SignaturePad
                              value={values[field.id] ?? ''}
                              onChange={(dataUrl) => onChange(field, dataUrl)}
                            />
                          ) : (
                            <input
                              type="text"
                              value={values[field.id] ?? ''}
                              onChange={(e) => onChange(field, e.target.value)}
                              placeholder={
                                field.dashRule === 'auto_id'
                                  ? 'Ej: 01234567-8'
                                  : field.dashRule === 'auto_phone'
                                    ? 'Ej: 7777-8888'
                                    : `Escribe ${field.name.toLowerCase()}…`
                              }
                              className={`w-full rounded-[10px] bg-bg-light px-3 py-2 text-sm text-main outline-none focus:ring-2 focus:ring-primary/40 ${missingFields.includes(field.id) ? 'ring-2 ring-brand-red' : ''}`}
                            />
                          )}
                        </div>
                      ))}
                    </fieldset>
                  )}
                </section>
  );
}
