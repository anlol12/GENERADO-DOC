# Documentación Técnica: Generador y Estampador de Documentos

## Contenido

1. [Resumen ejecutivo y arquitectura](#1-resumen-ejecutivo-y-arquitectura-del-sistema)
2. [Stack tecnológico](#2-stack-tecnológico)
3. [Estructura del repositorio](#3-estructura-modular-del-repositorio)
4. [Modelo de datos](#4-modelo-de-datos-relacional)
5. [Posicionamiento y estampado](#5-modelo-matemático-de-posicionamiento-y-estampado-pymupdf)
6. [API REST](#6-especificación-de-endpoints-de-la-api-rest)
7. [Controles de seguridad](#7-controles-de-seguridad-implementados)
8. [Instalación y despliegue local](#8-manual-de-instalación-configuración-y-despliegue-local)
9. [Anexo: limitaciones conocidas](#anexo-limitaciones-conocidas)

---

## 1. Resumen ejecutivo y arquitectura del sistema

La aplicación permite a un **administrador** subir plantillas en PDF o Word (`.docx`, que el servidor convierte a PDF al guardarlas), mapear sobre ellas campos, parches y firmas, ordenar las casillas del formulario y publicarlas o asignarlas. Cada **usuario** completa su copia, la descarga o la finaliza; al finalizar, el sistema genera el PDF definitivo, lo envía por correo y bloquea la edición.

Es una arquitectura cliente-servidor: una SPA en React consume una API REST en FastAPI autenticada con JWT.

```text
┌──────────────────────────────────────────────┐
│ CLIENTE (navegador): http://localhost:5173   │
│ React 19 + TypeScript + Vite + Tailwind v3   │
│  pages/  components/  hooks/  store/  utils/ │
│  pdfjs-dist: render del PDF en pantalla      │
│  localStorage: token, usuario                │
└──────────────────────┬───────────────────────┘
                       │ HTTP + JSON / multipart
                       │ Authorization: Bearer <JWT>
                       ▼
┌──────────────────────────────────────────────┐
│ SERVIDOR (Uvicorn): http://localhost:8000    │
│ FastAPI: main.py (CORS, 7 routers)           │
│  routers/  ──► dependencies.py (JWT y rol)   │
│  servicios: account, document, pdf, email    │
│  pdf_stamping.py (PyMuPDF)                   │
└───────┬───────────────┬───────────────┬──────┘
        ▼               ▼               ▼
┌──────────────┐ ┌──────────────┐ ┌────────────┐
│ SQLite       │ │ uploads/     │ │ Servidor   │
│ app.db       │ │  plantillas/ │ │ SMTP       │
│ (SQLAlchemy) │ │  generados/  │ │ (STARTTLS) │
└──────────────┘ └──────────────┘ └────────────┘
```

### Estampado no destructivo por coordenadas porcentuales

- Cada caja se guarda como porcentajes de la página (`x_pct`, `y_pct`, `w_pct`, `h_pct`), no en píxeles. La posición es así independiente del zoom, la resolución de pantalla y el tamaño físico de la página.
- El archivo original en `uploads/plantillas/` **nunca se sobrescribe**. `estampar_pdf` lo abre, dibuja sobre él en memoria y guarda el resultado como un archivo nuevo.
- Los valores capturados se guardan aparte (`documentos.valores_json`), por lo que el PDF puede regenerarse en cualquier momento.

"No destructivo" se refiere al archivo de plantilla. En el PDF generado, un parche blanco **cubre** el contenido original, pero no lo elimina (ver [anexo](#anexo-limitaciones-conocidas)).

---

## 2. Stack tecnológico

### Backend (`backend/requirements.txt`)

| Paquete | Versión declarada | Uso |
|---|---|---|
| `fastapi` | `>=0.110.0` | Framework de la API |
| `uvicorn[standard]` | `>=0.28.0` | Servidor ASGI |
| `pymupdf` | `>=1.24.0` | Validación y estampado de PDF |
| `python-multipart` | `>=0.0.9` | Carga de archivos |
| `pydantic-settings` | `>=2.2.0` | Configuración |
| `python-dotenv` | `>=1.0.1` | Lectura de `.env` |
| `sqlalchemy` | `==2.1.9` | ORM |
| `passlib[bcrypt]` | `==1.7.4` | Hash de contraseñas |
| `bcrypt` | `==4.0.1` | Algoritmo de hash |
| `PyJWT` | `==2.15.1` | Tokens JWT |
| `docx2pdf` | `>=0.1.8` | Respaldo opcional para convertir `.docx` (requiere Microsoft Word instalado) |

Dependencia externa (no es un paquete Python): **LibreOffice** (`soffice`), motor principal de conversión de `.docx` a PDF. Ver [5.9](#59-carga-de-plantillas-pdf-y-word-docx) y [8.1](#81-requisitos).

### Frontend (`frontend/package.json`)

| Paquete | Versión declarada | Tipo |
|---|---|---|
| `react`, `react-dom` | `^19.2.8` | Producción |
| `pdfjs-dist` | `^6.3.289` | Producción |
| `lucide-react` | `^1.47.0` | Producción (iconos) |
| `typescript` | `~6.0.2` | Desarrollo |
| `vite` | `^8.3.0` | Desarrollo |
| `@vitejs/plugin-react` | `^6.1.1` | Desarrollo |
| `tailwindcss` | `^3.4.19` | Desarrollo |
| `postcss` | `^8.5.28` | Desarrollo |
| `autoprefixer` | `^10.6.1` | Desarrollo |
| `oxlint` | `^1.81.0` | Desarrollo (lint) |
| `@types/node` | `^24.13.3` | Desarrollo |
| `@types/react` / `@types/react-dom` | `^19.2.18` / `^19.2.7` | Desarrollo |

El enrutado del frontend es propio (`App.tsx` evalúa `window.location.pathname`); no se usa una librería de rutas.

---

## 3. Estructura modular del repositorio

Se omiten `node_modules/`, `dist/`, `venv/` y `__pycache__/`.

```text
ProjectPrueba/
├── backend/
│   ├── .env                      (local, no versionado)
│   ├── .env.example
│   ├── app.db                    (local, no versionado)
│   ├── requirements.txt
│   ├── main.py                   Arranque, CORS, routers
│   ├── core.py                   Settings, rutas de uploads, correo
│   ├── settings.py               APP_NAME, CORS_ORIGINS, UPLOAD_DIR
│   ├── database.py               Motor y sesión SQLAlchemy
│   ├── models.py                 Modelos ORM
│   ├── migrations.py             ALTER TABLE incrementales
│   ├── schemas.py                Payloads Pydantic
│   ├── security.py               bcrypt y emisión de JWT
│   ├── dependencies.py           Autenticación y autorización
│   ├── serializers.py            Serialización a JSON
│   ├── account_service.py
│   ├── document_service.py
│   ├── email_service.py
│   ├── pdf_service.py
│   ├── pdf_stamping.py
│   ├── routers/
│   │   ├── __init__.py
│   │   ├── auth.py
│   │   ├── usuarios.py
│   │   ├── panel.py
│   │   ├── documentos.py
│   │   ├── usuario_documentos.py
│   │   ├── solicitudes.py
│   │   └── ayuda.py
│   └── uploads/
│       ├── plantillas/
│       └── generados/
├── frontend/
│   ├── .env                      (local, no versionado)
│   ├── .env.example
│   ├── .oxlintrc.json
│   ├── README.md
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   ├── tsconfig.app.json
│   ├── tsconfig.node.json
│   ├── vite.config.ts
│   ├── public/
│   │   ├── eliconotio.ico
│   │   ├── favicon.svg
│   │   ├── icons.svg
│   │   └── logo.jpg
│   └── src/
│       ├── App.tsx
│       ├── main.tsx
│       ├── index.css
│       ├── pages/
│       │   └── AdminEditor.tsx, Ayuda.tsx, Configuracion.tsx,
│       │       DocumentHome.tsx, Inicio.tsx, Login.tsx,
│       │       MisDocumentos.tsx, Reportes.tsx, Resumen.tsx, Usuarios.tsx
│       ├── components/
│       │   ├── ActivityItem.tsx, AdminSidebar.tsx, DashboardLayout.tsx,
│       │   │   DocumentRow.tsx, FaqItem.tsx, Link.tsx, PageFooter.tsx,
│       │   │   ProfileModal.tsx, SignaturePad.tsx, StatCard.tsx,
│       │   │   TopHeader.tsx, UploadDocumentModal.tsx
│       │   ├── document-home/
│       │   │   └── AccessRequestsSection.tsx, EditRequestsSection.tsx
│       │   ├── editor/
│       │   │   └── editorUtils.ts, MappedBoxItem.tsx, NumField.tsx
│       │   ├── login/
│       │   │   └── ErrorAlert.tsx, ExpiredPasswordModal.tsx,
│       │   │       LoginForm.tsx, PasswordRecovery.tsx,
│       │   │       SetupAdminForm.tsx, shared.tsx
│       │   └── mis-documentos/
│       │       └── ConfirmSendModal.tsx, docState.ts, DocumentList.tsx,
│       │           DocumentPreview.tsx, EditRequestModal.tsx,
│       │           FieldsForm.tsx, FinalizePanel.tsx,
│       │           LiveReadonlyBox.tsx, types.ts
│       ├── hooks/
│       │   └── useAutoFit.ts, usePageRects.ts, usePendingRequests.ts
│       ├── store/
│       │   └── documentStore.ts
│       ├── types/
│       │   └── admin.ts, editor.ts, help.ts
│       └── utils/
│           └── api.ts, formatDate.ts, formatFieldValue.ts, pdf.ts,
│               relativeTime.ts, renderPdfPages.ts, session.ts
└── arrancar.py                   Instalación y arranque automático multiplataforma
```

No existe `backend/services/`: los módulos de servicio están en la raíz de `backend/`.

---

## 4. Modelo de datos relacional

Motor por defecto: SQLite (`sqlite:///./app.db`, configurable con `DATABASE_URL`). Al arrancar, `main.py` ejecuta `create_all`, después `run_migrations()` y garantiza la fila `id = 1` de `configuracion_sistema`.

Abreviaturas: **PK** clave primaria, **FK** clave foránea, **NN** no nulo, **U** único, **IDX** indexado. Los valores por defecto son los que aplica SQLAlchemy. "UTC now" es la fecha y hora actual en UTC.

### 4.1 Relaciones

```text
usuarios 1 ──── N documentos        (documentos.assigned_user_id)
usuarios 1 ──── N tickets_ayuda     (tickets_ayuda.usuario_id)
usuarios 1 ──── N password_resets   (password_resets.usuario_id)
usuarios 1 ──── N reportes          (reportes.usuario_id, opcional)
documentos 1 ── N documentos        (documentos.template_id: plantilla → copias)

tickets_ayuda.documento_relacionado_id → referencia lógica, sin FK
configuracion_sistema                  → fila única (id = 1), sin relaciones
```

No se declaran relaciones ORM (`relationship`) ni borrado en cascada.

### 4.2 `usuarios` (`Usuario`)

| Columna | Tipo | Restricciones / defecto |
|---|---|---|
| `id` | Integer | PK, IDX |
| `nombre_completo` | String | NN |
| `email` | String | U, IDX, NN |
| `password_hash` | String | NN |
| `rol` | String | NN, `"usuario"` (`admin` \| `usuario`) |
| `activo` | Boolean | `True` |
| `password_actualizada_en` | DateTime | UTC now |
| `correo_notificacion` | String | nulo |

### 4.3 `documentos` (`Documento`)

Una misma tabla almacena **plantillas** (`template_id IS NULL`) y **copias de usuario** (`template_id` apunta a la plantilla). Una plantilla también puede asignarse directamente a un usuario mediante `assigned_user_id`.

| Columna | Tipo | Restricciones / defecto |
|---|---|---|
| `id` | Integer | PK, IDX |
| `name` | String | NN |
| `file_name` | String | NN (nombre original subido; puede terminar en `.docx`) |
| `stored_path` | String | NN (nombre aleatorio `.pdf` en `uploads/plantillas/`) |
| `kind` | String | NN (siempre `pdf`: un `.docx` se guarda ya convertido) |
| `published` | Boolean | `False` |
| `assigned_user_id` | Integer | FK `usuarios.id`, nulo |
| `visto` | Boolean | `False` |
| `labels_json` | Text | `"[]"` |
| `boxes_json` | Text | `"[]"` |
| `detected_fonts_json` | Text | `"[]"` |
| `template_id` | Integer | FK `documentos.id`, nulo, IDX |
| `valores_json` | Text | `"{}"` |
| `enviado_en` | DateTime | nulo |
| `revocado_en_origen` | Boolean | `False` |
| `acceso_solicitado` | Boolean | NN, `False` |
| `acceso_solicitado_en` | DateTime | nulo |
| `completado` | Boolean | NN, `False` |
| `fecha_completado` | DateTime | nulo |
| `bloqueado_por_envio` | Boolean | `False` |
| `solicitud_edicion_pendiente` | Boolean | `False` |
| `motivo_solicitud_edicion` | Text | nulo |
| `solicitud_edicion_en` | DateTime | nulo |
| `respuesta_admin_edicion` | Text | nulo |
| `modified_at` | DateTime | UTC now (alta y actualización) |

### 4.4 `tickets_ayuda` (`TicketAyuda`)

| Columna | Tipo | Restricciones / defecto |
|---|---|---|
| `id` | Integer | PK, IDX |
| `usuario_id` | Integer | FK `usuarios.id`, NN |
| `nombre_usuario` | String | NN |
| `email_usuario` | String | NN |
| `categoria` | String | NN |
| `prioridad` | String | NN |
| `documento_relacionado_id` | Integer | nulo |
| `asunto` | String | NN |
| `descripcion` | Text | NN |
| `captura_base64` | Text | nulo |
| `estado` | String | NN, `"abierto"` |
| `respuesta_admin` | Text | nulo |
| `fecha_creacion` | DateTime | NN, UTC now |
| `fecha_actualizacion` | DateTime | NN, UTC now (alta y actualización) |

### 4.5 `password_resets` (`PasswordReset`)

| Columna | Tipo | Restricciones / defecto |
|---|---|---|
| `id` | Integer | PK, IDX |
| `email` | String | NN, IDX |
| `usuario_id` | Integer | FK `usuarios.id`, NN |
| `code_hash` | String | NN (SHA-256) |
| `expires_at` | DateTime | NN |
| `used` | Boolean | NN, `False` |

### 4.6 `reportes` (`Reporte`)

| Columna | Tipo | Restricciones / defecto |
|---|---|---|
| `id` | Integer | PK, IDX |
| `usuario_id` | Integer | FK `usuarios.id`, nulo |
| `usuario_nombre` | String | NN |
| `titulo` | String | NN |
| `descripcion` | Text | NN |
| `estado` | String | NN, `"nuevo"` |
| `created_at` | DateTime | NN, UTC now |

### 4.7 `configuracion_sistema` (`ConfiguracionSistema`)

| Columna | Tipo | Restricciones / defecto |
|---|---|---|
| `id` | Integer | PK |
| `correo_soporte` | String | NN (inicial: `soporte@example.com`) |
| `correo_recepcion_docs` | String | nulo |

### 4.8 Migraciones

`migrations.py` añade con `ALTER TABLE` las columnas que falten en `documentos`, `usuarios` y `configuracion_sistema`. Al crear `bloqueado_por_envio` bloquea las copias asignadas que ya estaban enviadas o completadas; al crear `password_actualizada_en` la inicializa con la fecha actual.

---

## 5. Modelo matemático de posicionamiento y estampado (PyMuPDF)

Implementación: `backend/pdf_stamping.py` (`estampar_pdf`).

### 5.1 Estructura de una caja (`boxes_json`)

```json
{
  "id": "string",
  "kind": "field | patch",
  "labelId": "string (opcional)",
  "label": "string",
  "dataType": "any | text | number | id_card | phone | signature",
  "dashRule": "none | auto_id | auto_phone",
  "fontFamily": "string (opcional)",
  "page": 1,
  "x_pct": 10.0,
  "y_pct": 20.0,
  "w_pct": 30.0,
  "h_pct": 4.0,
  "font_max": 14,
  "text": "string",
  "instance": 1
}
```

`page` comienza en 1; las cajas con páginas inexistentes se ignoran.

**Orden de las casillas.** `boxes_json` y `labels_json` son arreglos ordenados y el orden es significativo en el formulario (no en el estampado, que usa coordenadas):

- El orden de las cajas `field` dentro de `boxes` es el orden en que el usuario ve y llena los campos. `MisDocumentos.tsx` construye `activeFields` recorriendo `boxes` en ese orden y `FieldsForm.tsx` los renderiza sin reordenar.
- `AdminEditor.tsx` ofrece los botones ↑ / ↓ en cada tarjeta de «Formulario en tiempo real». `moveFieldBox` intercambia dos cajas `field` en el arreglo (los parches no cambian de lugar) y `syncLabelOrder` reordena `labels` según la primera aparición de cada etiqueta; las etiquetas sin cajas conservan su sitio. Se persiste con `PUT /api/documentos/{doc_id}`, que guarda ambos arreglos tal cual los recibe.
- `instance` (opcional) es un número estable entre las cajas que comparten etiqueta («Nombre #1», «Nombre #2»…). No cambia al reordenar, así que el título viaja con su casilla. Se asigna al colocar la caja, se completa al abrir un documento antiguo (`renumberInstances`) y se renumera de 1 a n al eliminar una caja. Si falta en algún documento, `boxInstance` usa la posición como alternativa.
- El backend no interpreta `instance` ni reordena nada: `boxes` y `labels` son listas libres (`schemas.GuardarPlantillaRequest`).

El valor de cada caja se busca en `valores` por este orden de claves: `id`, `labelId`, `label` y `label` en minúsculas sin espacios exteriores.

### 5.2 Conversión de porcentajes a puntos (`pt`)

Con `W` y `H` el ancho y alto visibles de la página en puntos (1 pt = 1/72 pulgada):

```text
x0 = (x_pct / 100) · W
y0 = (y_pct / 100) · H
x1 = ((x_pct + w_pct) / 100) · W
y1 = ((y_pct + h_pct) / 100) · H

rect = Rect(x0, y0, x1, y1) · page.derotation_matrix
```

El origen está en la esquina superior izquierda. La matriz de derotación traslada el rectángulo visual al sistema de coordenadas sin rotar de la página; texto e imágenes se insertan con rotación `(360 − page.rotation) mod 360`. Los rectángulos vacíos se omiten.

**Ejemplo** (página carta, 612 × 792 pt, sin rotación; `x=10, y=20, w=30, h=4`):

```text
x0 = 61.2   y0 = 158.4   x1 = 244.8   y1 = 190.08   (pt)
```

### 5.3 Tamaño de fuente

El editor renderiza el PDF a escala **1.5 px por pt** (`PDF_SCALE`), y `font_max` está expresado en esos píxeles:

```text
tamaño_inicial_pt = max(font_max / 1.5, 2.0)
```

Si `font_max` falta, se usa 11 (≈ 7.33 pt).

### 5.4 Parches de blanqueo

Para `kind == "patch"` se dibuja un rectángulo blanco opaco sobre `rect`, incluso si no hay texto. Encima se escribe el valor capturado o, si está vacío, el texto predefinido (`box.text`). Las cajas `field` vacías no dibujan nada. Las cajas de firma no aplican parche.

### 5.5 Selección de fuente

| Condición | Fuente PyMuPDF |
|---|---|
| `fontFamily` contiene `times`, o `serif` sin `sans` | `tiro` (Times) |
| Si no, contiene `mono` o `courier` | `cour` (Courier) |
| Resto | `helv` (Helvetica) |
| El texto tiene algún carácter con `ord > 255` | `fitz.Font("cjk")` embebida |

La comprobación es por subcadena y en este orden; `sans-serif` selecciona `helv`.

El texto se dibuja en negro y alineado a la izquierda.

### 5.6 Auto-fit

```text
s = tamaño_inicial_pt
mientras s ≥ 2.0:
    probar insert_textbox en una página auxiliar en memoria (probe_doc)
    si cabe → insertar en la página real y terminar
    s = s − 0.25
si nunca cabe → HTTP 422 "El texto del campo '…' no cabe en su caja."
```

Caso especial: en cajas con un lado menor de 4 pt (fuente estándar, página sin rotación), si el ancho del texto cabe en el lado mayor se usa `insert_text` en una sola línea.

La vista previa del navegador usa un auto-fit propio (`useAutoFit.ts`: búsqueda binaria con mínimo de 6 px), así que puede diferir ligeramente del PDF final.

### 5.7 Firmas

1. **Captura** (`SignaturePad.tsx`): se dibuja en un canvas de 300 × 90 o se sube una imagen (PNG, JPG o WebP), reescalada a un máximo de 800 px. En ambos casos se exporta como `data:image/png;base64,…`.
2. **Transparencia:** la firma dibujada es un PNG con fondo transparente. Una imagen subida conserva su fondo original; un JPG con fondo blanco seguirá siendo opaco, ya que no se elimina el fondo.
3. **Validación en servidor:** debe comenzar por `data:image/`, decodificar como base64 estricto y abrirse como imagen. En caso contrario, HTTP 422.
4. **Inserción:** `page.insert_image(rect, keep_proportion=True, rotate=…)`. Una firma vacía se omite.

### 5.8 Guardado

```python
pdf.subset_fonts()
pdf.save(output_path, garbage=3, deflate=True)
```

`pdf_service.generar_pdf_seguro` elimina el archivo parcial ante cualquier fallo y convierte los errores no controlados en HTTP 500.

### 5.9 Carga de plantillas: PDF y Word (`.docx`)

Implementación: `routers/documentos.py` (`subir_documento`) y `pdf_service.py` (`convertir_docx_a_pdf`).

```text
POST /api/documentos  (file, name)
   │ extensión ≠ .pdf / .docx ............................. 400
   │ tamaño > 20 MB ....................................... 413
   ├─ .docx → convertir_docx_a_pdf (en un hilo aparte)
   │     ZIP sin word/document.xml ........................ 422
   │     1º LibreOffice: soffice --headless --convert-to pdf
   │        perfil propio (-env:UserInstallation), tiempo máx. 120 s
   │     2º docx2pdf (solo si hay Word instalado)
   │     ninguno disponible o falla ....................... 503
   ▼
validación PyMuPDF: PDF válido, con páginas y sin contraseña ... 422
   ▼
uploads/plantillas/<uuid>.pdf   (kind = "pdf", file_name = nombre original)
```

- La plantilla se guarda **siempre como PDF**. Por eso `GET /api/documentos/{doc_id}/archivo`, el editor, `MisDocumentos` y `estampar_pdf` funcionan igual con un `.pdf` nativo o con un `.docx` convertido; ninguno necesita un caso especial.
- `file_name` conserva el nombre original. `nombre_pdf` sirve el archivo con extensión `.pdf` en la cabecera de descarga.
- La conversión la hace el motor de maquetación de LibreOffice, que respeta márgenes, tablas y saltos de página. La fidelidad depende de las fuentes instaladas en el servidor: si el documento usa una fuente ausente, se sustituye y la paginación puede variar.
- Cada conversión usa un directorio temporal y un perfil de LibreOffice propios, que se eliminan al terminar; así no se bloquean entre sí ni con una instancia de LibreOffice abierta. La primera conversión tras instalar LibreOffice puede tardar unos segundos más por la creación de ese perfil.

**Frontend** (`utils/pdf.ts`):

| Función / constante | Uso |
|---|---|
| `UPLOAD_ACCEPT` | Atributo `accept` de los selectores de archivo: `.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document` |
| `isSupportedUpload` | Valida la extensión o el tipo MIME antes de enviar |
| `documentFormat(fileName)` | `'PDF'` o `'DOCX'`, según la extensión de `fileName`; alimenta la insignia en `DocumentRow` e `Inicio` |
| `pdfFileName` | Nombre con el que se trabaja el archivo ya convertido (`.docx` → `.pdf`) |

Tras subir un `.docx` desde `AdminEditor`, el editor no usa el archivo local: pide el PDF convertido con `loadDocumentForEditor`. La insignia no requiere una columna nueva: se deduce de la extensión de `file_name`.

---

## 6. Especificación de endpoints de la API REST

42 endpoints en 7 routers. Los cuerpos son JSON salvo la carga de PDF. Los errores devuelven `{"detail": "…"}`. FastAPI publica la documentación interactiva en `/docs`.

### 6.1 Niveles de autenticación

| Nivel | Dependencia | Requisitos |
|---|---|---|
| **Público** | ninguna | — |
| **JWT sin vencimiento** | `usuario_sin_validar_vencimiento` | Bearer válido con `exp` y usuario activo |
| **JWT** | `usuario_actual` | Lo anterior y contraseña con menos de 180 días |
| **Admin** | `administrador_actual` | Lo anterior y `rol == "admin"` |

En los cuerpos, `?` indica un campo opcional.

### 6.2 Objeto `Documento`

Respuesta común de los endpoints de documentos:

```text
id (string), name, fileName, kind, modifiedAt, published,
assignedUserId, assignedUserName, templateId, revocadoEnOrigen,
accesoSolicitado, enviado, enviadoEn, completado, fecha_completado,
bloqueadoPorEnvio, solicitudEdicionPendiente,
motivoSolicitudEdicion, respuestaAdminEdicion

Con esquema, además: labels[], boxes[], detectedFonts[], valores{}
```

Cuando el solicitante no es admin ni dueño, en los endpoints que aplican redacción se anulan `assignedUserId`, `assignedUserName`, `motivoSolicitudEdicion`, `respuestaAdminEdicion` y `valores`.

### 6.3 Autenticación (`routers/auth.py`)

| Método y ruta | Auth | Payload | Respuesta y reglas |
|---|---|---|---|
| `GET /api/auth/setup-status` | Público | — | `{needs_setup}` |
| `POST /api/auth/setup-admin` | Público | `{nombre_completo, email, password}` | 201 `{access_token, token_type, usuario}`. 403 si ya hay un admin activo |
| `POST /api/auth/forgot-password` | Público | `{email}` | `{message}` genérico. Código de 6 dígitos, 15 min, espera de 60 s entre emisiones |
| `POST /api/auth/verify-reset-code` | Público | `{email, code}` | `{valid, message}`. Máximo 5 intentos fallidos |
| `POST /api/auth/reset-password` | Público | `{email, code, new_password}` | `{message}`. Mínimo 8 caracteres; invalida códigos previos |
| `POST /api/auth/login` | Público | `{email, password}` | `{access_token, token_type, requiere_cambio_password, usuario}`. 401 credenciales; 403 usuario desactivado |
| `POST /api/auth/cambiar-password-periodico` | JWT sin vencimiento | `{password_actual, password_nueva}` | `{message}`. Mínimo 8 y distinta de la actual |

### 6.4 Usuarios y perfil (`routers/usuarios.py`)

| Método y ruta | Auth | Payload | Respuesta y reglas |
|---|---|---|---|
| `GET /api/admin/usuarios` | Admin | — | `[{id, nombre_completo, email, rol, activo}]` |
| `POST /api/admin/usuarios` | Admin | `{nombre_completo, email, password, rol?, correo_invitacion?}` | 201 usuario + `{correo_notificacion, invitacion_enviada}` |
| `PATCH /api/admin/usuarios/{user_id}` | Admin | `{activo?, rol?}` | Usuario. Protege al propio admin y al último activo |
| `PUT /api/usuario/perfil` | JWT | `{nombre_completo?, email?, password_actual?, password_nueva?}` | Usuario. `password_actual` es obligatoria para cambiar la clave |

### 6.5 Panel, reportes y configuración (`routers/panel.py`)

| Método y ruta | Auth | Payload / query | Respuesta y reglas |
|---|---|---|---|
| `GET /api/admin/resumen` | Admin | — | `{plantillas_base, documentos_generados, documentos_completados, usuarios_activos, reportes_total, reportes_pendientes, reportes_resueltos, semana{documentos, reportes}, actividades_recientes[≤8]}` |
| `GET /api/admin/reportes` | Admin | `?estado=nuevo\|revision\|resuelto` | Lista de reportes |
| `POST /api/reportes` | JWT | `{titulo, descripcion}` | 201 reporte |
| `PATCH /api/admin/reportes/{reporte_id}` | Admin | `{estado}` | Reporte |
| `GET /api/admin/configuracion` | Admin | — | `{nombre, email, correo_soporte, correo_recepcion_docs}` |
| `PUT /api/admin/configuracion` | Admin | `{nombre?, email?, correo_soporte?, correo_recepcion_docs?, password_actual?, password_nueva?}` | Configuración actualizada |

Las métricas `reportes_*` del resumen se calculan sobre **`tickets_ayuda`**, no sobre la tabla `reportes`.

### 6.6 Plantillas (`routers/documentos.py`)

| Método y ruta | Auth | Payload | Respuesta y reglas |
|---|---|---|---|
| `GET /api/documentos` | Admin | — | Filas con `template_id IS NULL`, sin esquema; excluye documentos de usuario conservados como revocados |
| `GET /api/documentos/publicos` | JWT | — | Documentos publicados, con redacción |
| `GET /api/documentos/{doc_id}` | JWT (admin, dueño o publicado) | — | Documento con esquema; sincroniza la copia editable |
| `GET /api/documentos/{doc_id}/archivo` | JWT (admin, dueño o publicado) | — | Archivo PDF de la plantilla (si se subió un `.docx`, el PDF convertido, con nombre `.pdf`) |
| `POST /api/documentos` | Admin | `multipart/form-data`: `file`, `name` | 201. `.pdf` o `.docx` (400 otro formato), ≤ 20 MB (413). El `.docx` se convierte a PDF (422 si no es un Word válido, 503 si no hay conversor); el PDF resultante debe ser válido, con páginas y sin contraseña (422). Ver [5.9](#59-carga-de-plantillas-pdf-y-word-docx) |
| `PUT /api/documentos/{doc_id}` | Admin | `{name, labels[], boxes[], detected_fonts[]}` | Documento con esquema |
| `PATCH /api/documentos/{doc_id}/publicar` | Admin | `{published?, assigned_user_id?, clear_assigned_user?}` | Documento. Publica, despublica, asigna o desasigna |
| `DELETE /api/documentos/{doc_id}` | Admin | — | `{ok, mensaje}`. Conserva el trabajo de usuario (sección 7.8) |

### 6.7 Documentos de usuario (`routers/usuario_documentos.py`)

| Método y ruta | Auth | Payload | Respuesta y reglas |
|---|---|---|---|
| `GET /api/usuario/{usuario_id}/documentos` | JWT (propio o admin) | — | Documentos con esquema, `visto` y `correoRecepcion`; consolida duplicados |
| `POST /api/usuario/{usuario_id}/documentos/iniciar/{template_id}` | JWT (propio o admin) | — | Crea o reutiliza la copia de una plantilla publicada |
| `PATCH /api/usuario/documentos/{doc_id}/borrador` | JWT (dueño) | `{valores{}}` | `{id, guardado}`. 403 si está bloqueado o revocado |
| `PATCH /api/usuario/documentos/{doc_id}/visto` | JWT (dueño) | — | `{id, visto}` |
| `GET /api/usuario/documentos/{doc_id}/descargar/{archivo}` | JWT (dueño o admin) | — | PDF ya generado; el nombre debe empezar por `{doc_id}_` y terminar en `.pdf` |
| `GET /api/usuario/documentos/{doc_id}/descargar` | JWT (dueño o admin) | — | PDF generado al vuelo; el temporal se borra tras enviarlo |
| `POST /api/usuario/documentos/{doc_id}/finalizar-y-enviar` | JWT (dueño) | `{valores{}}` | `{ok, message, enviado_usuario, enviado_empresa, archivo_generado_url, fecha_completado}` |

### 6.8 Solicitudes (`routers/solicitudes.py`)

| Método y ruta | Auth | Payload | Respuesta y reglas |
|---|---|---|---|
| `POST /api/usuario/documentos/{doc_id}/solicitar-acceso` | JWT (dueño) | — | Documento. 400 si no está revocado |
| `GET /api/admin/solicitudes-acceso` | Admin | — | `[{doc_id, template_id, doc_name, usuario_id, usuario_nombre, usuario_email, solicitado_en}]` |
| `PATCH /api/admin/solicitudes-acceso/{doc_id}/resolver` | Admin | `{aprobar}` | Documento |
| `POST /api/usuario/documentos/{doc_id}/solicitar-edicion` | JWT (dueño) | `{motivo}` | Documento. Motivo ≥ 10 caracteres (422) |
| `GET /api/admin/solicitudes-edicion` | Admin | — | `[{id, doc_name, usuario_nombre, usuario_email, motivo, solicitado_en}]` |
| `PATCH /api/admin/solicitudes-edicion/{doc_id}/resolver` | Admin | `{aprobar, comentario_admin?}` | Documento |

### 6.9 Tickets de ayuda (`routers/ayuda.py`)

| Método y ruta | Auth | Payload / query | Respuesta y reglas |
|---|---|---|---|
| `POST /api/ayuda/tickets` | JWT | `{categoria, prioridad, asunto, descripcion, documento_relacionado_id?, captura_base64?}` | 201 ticket; notifica por SMTP |
| `GET /api/ayuda/tickets/usuario/{usuario_id}` | JWT (propio o admin) | — | Lista de tickets |
| `GET /api/admin/ayuda/tickets` | Admin | `?estado=&prioridad=` | Lista filtrada |
| `PATCH /api/admin/ayuda/tickets/{ticket_id}` | Admin | `{estado?, respuesta_admin?}` | Ticket; notifica si hay respuesta o queda resuelto |

| Campo | Valores admitidos |
|---|---|
| `categoria` | `error_documento`, `problema_firma`, `acceso_cuenta`, `solicitud_plantilla`, `sugerencia`, `otro` |
| `prioridad` | `baja`, `media`, `alta`, `urgente` |
| `estado` | `abierto`, `en_revision`, `resuelto`, `cerrado` |

`captura_base64` debe empezar por `data:image/` y no superar 7 × 1024 × 1024 caracteres (aproximadamente 5 MB de imagen).

---

## 7. Controles de seguridad implementados

### 7.1 Configuración inicial del administrador

`Login.tsx` consulta `setup-status`. Si no hay administradores activos, muestra `SetupAdminForm`. `setup-admin` se ejecuta bajo un `threading.Lock` (`_lock_administradores`) para evitar condiciones de carrera y responde 403 mientras exista un admin activo.

### 7.2 Protección del último administrador

`PATCH /api/admin/usuarios/{user_id}`, bajo el mismo lock, impide:

- que un admin se desactive o se quite su propio rol;
- desactivar o degradar al único administrador activo.

### 7.3 Contraseñas y sesión JWT

- Hash con bcrypt; mínimo de 8 caracteres al crear o cambiar.
- `SECRET_KEY` es obligatoria: sin ella el servidor no arranca.
- JWT firmado con HS256 y `exp` obligatorio. Duración: `ACCESS_TOKEN_EXPIRE_MINUTES` (por defecto 480 min = 8 h).
- En cada petición se comprueba en la base que el usuario siga activo.
- En el cliente, `sessionFetch` (`utils/api.ts`) ante un 401 borra la sesión y redirige a `/login?expired=1`.
- Las rutas de administración también se filtran en el cliente, pero la autorización efectiva es la del servidor.

### 7.4 Política de rotación de 180 días

- Se evalúa contra `password_actualizada_en`; un valor nulo se considera vencido.
- El login emite el token con `requiere_cambio_password: true` y programa un aviso por correo.
- El frontend abre `ExpiredPasswordModal`, que llama a `cambiar-password-periodico`.
- Cualquier endpoint de nivel JWT o Admin responde 403 hasta cambiarla.
- Asignar la misma contraseña no reinicia el contador.

### 7.5 Recuperación de contraseña

Código aleatorio de 6 dígitos almacenado como SHA-256, comparación en tiempo constante, vigencia de 15 minutos, límite de 5 intentos y respuesta de `forgot-password` que no revela si el correo existe.

### 7.6 Bloqueo de documentos terminados

`finalizar-y-enviar` genera el PDF en `uploads/generados/`, guarda los valores, marca `completado`, `fecha_completado`, `enviado_en` y `bloqueado_por_envio`, y envía el PDF al usuario y al correo de recepción (`correo_recepcion_docs` o, en su defecto, el primer admin activo). Un fallo de correo no revierte el bloqueo.

Con `bloqueado_por_envio` o `revocado_en_origen` activos, `borrador` y `finalizar-y-enviar` responden 403.

### 7.7 Solicitud de modificación con motivo

```text
Documento bloqueado
   │  dueño: solicitar-edicion (motivo ≥ 10 caracteres)
   ▼
solicitud_edicion_pendiente = true
   │  admin: resolver
   ├── aprobar  → bloqueado_por_envio = false, respuesta "Aprobado"
   └── rechazar → sigue bloqueado, guarda el comentario o "Rechazado"
```

Tras aprobar, el documento conserva `completado` y `enviado_en`, por lo que no se resincroniza con cambios posteriores de la plantilla.

### 7.8 Revocación en origen

Al despublicar una plantilla, sus **copias** sin trabajo se eliminan y las que tienen datos o envíos quedan con `revocado_en_origen`. Al eliminarla ocurre lo mismo y las copias conservadas pierden `template_id`. El dueño puede usar `solicitar-acceso`; el admin aprueba o rechaza.

Cuando la **propia fila de la plantilla** está asignada a un usuario y tiene trabajo:

| Acción del admin | Resultado |
|---|---|
| Desasignar o reasignar a otro usuario | El trabajo pasa a una copia revocada de su dueño (`_separar_trabajo`) y la plantilla queda limpia |
| Reasignarla de nuevo a ese usuario | Recupera su copia, sin la revocación |
| Eliminar | La fila no se borra: queda sin publicar y revocada, y deja de listarse como plantilla |

### 7.9 Navegación y caché del navegador

Al volver con las flechas Atrás/Adelante el navegador puede restaurar una página desde la caché de navegación (`bfcache`) sin recargarla, con la vista protegida aún en pantalla aunque la sesión ya se haya cerrado. El frontend lo controla así:

- **Cierre de sesión** (`logout()` en `utils/session.ts`, usada por `TopHeader` y `AdminSidebar`): borra `token` y `usuario` de `localStorage` y usa `window.location.replace('/login')`, que sustituye la entrada actual del historial en lugar de añadir otra.
- **Guardia en `App.tsx`:** la ruta se mantiene como `pathname + search` y se actualiza en `popstate` y en `pageshow` (que también se dispara al restaurar desde `bfcache`, con `persisted === true`). En cada evento se vuelve a leer `token` y `usuario`. Si la ruta no es `/` ni `/login` y falta alguno de los dos, `pageshow` oculta la raíz de React y llama a `replace('/login')` antes de repintar, de modo que la vista protegida no llega a mostrarse.
- **Cambios de `?doc=ID`:** `MisDocumentos` y `AdminEditor` se montan con `key={search}`; si el parámetro cambia con Atrás/Adelante, la vista se desmonta y se vuelve a montar limpia.
- **Cargas pendientes:** `Inicio` inicia el documento con un `AbortController` y limpia el estado «Preparando tu documento…» en `pageshow`, `popstate` y al desmontar; `MisDocumentos` y `AdminEditor` cancelan con `AbortController` la descarga del archivo en curso al cambiar de documento, volver a la lista o salir.

Estos controles son de interfaz. La autorización real sigue siendo la del servidor (7.3): un token ausente o vencido nunca obtiene datos de la API. El servidor de desarrollo no envía `Cache-Control: no-store`, por lo que `bfcache` sigue activo y se maneja desde el cliente.

### 7.10 Otras validaciones

- Validación del archivo subido (PDF, o `.docx` comprobado como paquete Word antes de convertirlo) y nombre de almacenamiento aleatorio.
- Descarga de generados restringida por nombre base, prefijo y extensión.
- Escape de HTML en correos con datos de usuario y saneado de asuntos.
- CORS limitado a `CORS_ORIGINS`.

---

## 8. Manual de instalación, configuración y despliegue local

### 8.1 Requisitos

- **Python 3.10 o superior.**
- **Node.js 22.13 o superior** recomendado. Vite 8 exige `^20.19.0 || >=22.12.0` y `pdfjs-dist` declara `>=22.13.0`.
- **LibreOffice** instalado en el servidor, necesario para subir plantillas `.docx`. Se localiza en el `PATH` (`soffice`, `libreoffice`) o en las rutas habituales (`C:\Program Files\LibreOffice`, `/usr/bin/soffice`, `/Applications/LibreOffice.app`). Sin él, subir un `.docx` responde 503 (a menos que haya Microsoft Word y `docx2pdf`); los PDF funcionan igual.
- Opcional: una cuenta SMTP con STARTTLS.

### 8.2 Variables de entorno

**`backend/.env`**

| Variable | Obligatoria | Defecto | Descripción |
|---|---|---|---|
| `SECRET_KEY` | **Sí** | — | Clave de firma JWT |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `480` | Duración de la sesión |
| `CORS_ORIGINS` | No | `http://localhost:5173` | Orígenes separados por coma |
| `SMTP_HOST` | No | vacío | Sin él no se envían correos; solo se registra en el log |
| `SMTP_PORT` | No | `587` | Puerto SMTP |
| `SMTP_USER` / `SMTP_PASSWORD` | No | vacío | Credenciales |
| `SMTP_FROM` | No | `SMTP_USER` o `noreply@localhost` | Remitente |
| `ADMIN_EMAIL` | No | vacío | Destinatario alternativo de tickets |
| `DATABASE_URL` | No | `sqlite:///./app.db` | No figura en `.env.example` |
| `UPLOAD_DIR` | No | `./uploads` | No figura en `.env.example` |
| `APP_NAME` | No | `Generador de Documentos API` | No figura en `.env.example` |

**`frontend/.env`**

| Variable | Defecto | Descripción |
|---|---|---|
| `VITE_API_URL` | `http://localhost:8000` | URL de la API |

Generar una clave:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

### 8.3 Arranque automático

El script `arrancar.py`, en la raíz del proyecto, instala lo necesario y levanta ambos servidores. Solo usa la biblioteca estándar de Python.

- **Windows:** `python arrancar.py`
- **Linux / macOS:** `python3 arrancar.py`

El script:

1. Valida que Python sea 3.9 o superior y que `npm` esté disponible.
2. Localiza la carpeta del backend (la que contiene `main.py`, por defecto `backend/`).
3. Crea `backend/.env` y `frontend/.env` desde sus `.env.example`, sin sobrescribir archivos existentes.
4. Genera automáticamente una `SECRET_KEY` segura (`secrets.token_urlsafe`) en `backend/.env` si falta, está vacía, es un valor de ejemplo o tiene menos de 32 caracteres.
5. Crea `backend/uploads/plantillas` y `backend/uploads/generados`, crea `backend/venv` si falta e instala `requirements.txt`.
6. Ejecuta `npm install` solo si falta `frontend/node_modules`.
7. Levanta de forma simultánea Uvicorn (puerto 8000, `--reload`) y Vite (puerto 5173, `--strictPort`). `Ctrl+C` detiene ambos procesos.

### 8.4 Arranque manual

**Backend** (ejecutar desde `backend/`: las rutas son relativas)

```powershell
# Windows (PowerShell)
cd backend
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env      # solo la primera vez; después complete SECRET_KEY
.\venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

```bash
# Linux / macOS
cd backend
python3 -m venv venv
venv/bin/python -m pip install -r requirements.txt
cp -n .env.example .env          # después complete SECRET_KEY
venv/bin/python -m uvicorn main:app --reload --port 8000
```

**Frontend** (en otra terminal)

```bash
cd frontend
cp .env.example .env     # PowerShell: Copy-Item .env.example .env
npm install
npm run dev
```

### 8.5 Primer uso

1. Abrir `http://localhost:5173`.
2. Crear el primer administrador en el formulario inicial. **El sistema no crea cuentas de demostración.**
3. En Configuración, definir el correo de soporte (el inicial es `soporte@example.com`) y el de recepción de documentos.

### 8.6 Compilación y respaldo

```bash
cd frontend
npm run lint
npm run build      # salida en frontend/dist
npm run preview    # puerto 4173: añadirlo a CORS_ORIGINS
```

El repositorio no incluye configuración de despliegue en producción. Para respaldar una instalación local, copie `backend/app.db`, `backend/uploads/` y `backend/.env`.

---

## Anexo: limitaciones conocidas

Observaciones sobre el código actual.

### Documentos conservados

- Los documentos conservados tras eliminar su plantilla quedan con `template_id = NULL`. No aparecen en `GET /api/documentos`, pero `GET /api/admin/resumen` todavía los cuenta en `plantillas_base` y puede mostrarlos en la actividad reciente como plantillas.
- Despublicar revoca las copias, pero no una plantilla asignada directamente: su usuario puede seguir editándola.

### Seguridad

- Los parches blancos no son redacción: el texto cubierto sigue siendo extraíble del PDF.
- El correo de invitación incluye la contraseña inicial en texto plano.
- El token JWT se guarda en `localStorage`.
- Cambiar o restablecer la contraseña no invalida los tokens ya emitidos.
- `login` no tiene límite de intentos.
- El lock de administradores, los intentos fallidos y la espera entre códigos viven en memoria: se reinician con el servidor y no se comparten entre procesos.

### Conversión de Word

- La conversión de `.docx` depende de LibreOffice instalado en el servidor y bloquea una petición hasta 120 s; no hay cola de trabajos.
- Si el servidor no tiene las fuentes del documento original, la maquetación del PDF puede diferir de la que se ve en Word.
- Solo se admite `.docx`; el formato antiguo `.doc` se rechaza.
- La insignia PDF/DOCX se deduce de la extensión de `file_name`, no de un campo propio.

### Consistencia

- No se encontraron llamadas desde `frontend/src` a `POST /api/reportes`.
