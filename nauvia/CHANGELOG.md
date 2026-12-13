## v0.9.6 — Paquete final listo para subir
- Incluye `vercel.json` en la raíz para el servicio `nauvia`.
- Acceso directo al Space sin inicio de sesión obligatorio.
- Simulador rápido de nota necesaria en cada tarjeta de curso del panel.
- Checklist interactivo de temas del sílabo (generado con IA) y apartado **Mi horario de clases**.

# Historial de versiones

## 0.4.0
- Añadida página de historial académico agrupada por ciclo.
- Añadido gráfico de promedio final por ciclo con Recharts.
- Añadidos indicadores de cursos registrados, finalizados y aprobados.
- Añadido simulador de sustitutorio por reemplazo de evaluación seleccionada.
- Añadido acceso directo al historial desde el panel.
- Documentadas las hipótesis del cálculo de sustitutorio.

## 0.5.0
- Añadido calendario mensual de exámenes, prácticas, exposiciones y entregas.
- Añadido registro de eventos con fecha, hora, curso asociado y antelación del recordatorio.
- Añadida solicitud de permiso para notificaciones del navegador; en esta versión se limita a la sesión con la aplicación abierta.
- Añadida To-do List con fechas límite, prioridades, asociación a cursos, filtros y estado de completado.
- Añadidas tablas `academic_events` y `academic_tasks` con políticas RLS por usuario.

## 0.6.0
- Añadida pestaña "Sílabo" en cada curso: sube un PDF o imagen y una IA (Gemini) propone evaluaciones, pesos, nota mínima, reglas especiales, fechas y temario.
- La propuesta siempre se revisa y edita antes de guardar; los pesos deben sumar 100%.
- Nueva ruta de servidor `/api/silabo` (clave `GEMINI_API_KEY` solo en servidor, sesión verificada, límite de 10 lecturas por hora y 8 MB).
- Nueva columna `courses.syllabus` (jsonb) para reglas y temario.
- Modo demo (`NEXT_PUBLIC_DEMO=1`): base simulada en memoria y extracción de ejemplo, sin Supabase ni clave.

## 0.7.0
- Créditos por curso (opcional) y promedio ponderado por ciclo y acumulado en el historial, con créditos aprobados.
- Reglas del sílabo aplicadas en los cálculos: eliminación de la nota más baja de un grupo, sustitutorio (reemplaza la más baja, o la más baja entre evaluaciones nombradas) y redondeo de la nota final. Cada regla se puede activar o desactivar al revisar el sílabo.
- Nuevo bloque "Sustitutorio según tu sílabo" y escenarios de "¿Cuánto necesito?" que respetan esas reglas.
- Nueva pestaña "Plan de estudio": reparte el temario en tareas con fecha hasta la víspera del examen y deja un día de repaso general.
- Nueva columna `courses.credits`; el sílabo guarda también las semanas que cubre cada examen.

## 0.8.0
- Copia privada del sílabo original por curso en Supabase Storage (bucket `syllabi`, privado, políticas por usuario), con "Ver original" mediante enlace temporal y botón para eliminarla.
- La copia es opcional: se elige al aplicar el sílabo. Se reemplaza al subir otro y se borra al eliminar el curso.
- Enlace opcional al sílabo (Drive, Classroom, web) con validación de http/https.
- Si faltan las columnas o el bucket nuevos, el sílabo se aplica igual y se avisa que no se pudo guardar el archivo.

## 0.9.0
- Añadido `middleware.ts` con `@supabase/ssr` para proteger rutas privadas en el servidor.
- Añadida función RPC transaccional `replace_course_assessments` en `supabase/schema.sql` y conectada en `SilaboPanel.tsx`.
- Añadidos triggers automáticos de `updated_at` y ajuste de `ensure_assessment_course_owner` para permitir operaciones desde SQL Editor.
- Corregido el bloqueo del botón de guardado por decimales en `app/cursos/nuevo/page.tsx`.
- Sincronizados los KPIs de `app/cursos/[id]/page.tsx` con las reglas del sílabo (`courseStatsWithRules`).
- Optimizado `findScenariosWithRules` con poda por cota superior y corte por esfuerzo máximo.
- Añadida persistencia en `localStorage` para el modo demo (`lib/demo-db.ts`) y botón "Reiniciar demo" en el dashboard.
- Añadido `.gitignore` y eliminados archivos temporales (`tsconfig.tsbuildinfo`, carpeta vacía `app/globals`).
- Renombrado el proyecto a **Alexandre Space** y añadida configuración PWA (`app/manifest.ts`, `app/layout.tsx` e íconos `public/icon-192.png` y `public/icon-512.png`).
- Nombre oficial de la aplicación actualizado a **Nauvia**, con espacio dinámico personalizado `<Nombre> Space` por usuario (ejemplo por defecto: `Alexandre Space`).
- Corregido el tipado explícito de `cookiesToSet` en `middleware.ts` para el build estricto en Vercel.
- Añadida la ruta `/auth/callback` y `emailRedirectTo` en `app/login/page.tsx` para completar los redireccionamientos de Supabase Auth.
- Añadido `vercel.json` en la raíz del repositorio configurando el servicio `nauvia` (`root: "nauvia"`, `framework: "nextjs"`) y el enrutamiento público `/(.*)`.
- Desactivado el inicio de sesión obligatorio por defecto para entrar directo al Space sin esperas (configurable con `NEXT_PUBLIC_REQUIRE_AUTH=1` y `NEXT_PUBLIC_DEMO=0`).
- Añadido cálculo rápido de nota necesaria para aprobar (`lib/pass-target.ts`) visible directamente en cada tarjeta de curso del panel principal.
- Añadido checklist interactivo de temas del sílabo (`components/TopicChecklist.tsx`) generado al leer el sílabo con IA y apartado de horario semanal de clases (`app/horario/page.tsx`).
