# Nauvia — v0.9.0

Plataforma académica multiuniversidad con Next.js 15, TypeScript, Tailwind CSS, Supabase Auth/PostgreSQL y Recharts. Diseño premium minimalista, adaptable a móvil y escritorio.

## Novedades de v0.4
- Organización del historial por ciclo/periodo usando el campo `term` de cada curso (ej. `2026-II`).
- Nueva página `/historial`: resumen de periodos, cursos finalizados, aprobados y gráfico de promedio final por ciclo.
- Nuevo simulador de sustitutorio: permite elegir una evaluación ya rendida y calcular la nota que se necesitaría si el examen la reemplaza completamente conservando su peso.
- El simulador de sustitutorio no modifica las notas guardadas y explica claramente la regla asumida.
- Acceso al historial desde el dashboard.

## Funciones existentes
- Registro e inicio de sesión por correo y contraseña.
- Cursos con universidad, carrera, ciclo y nota mínima aprobatoria configurable.
- Fórmulas editables con validación de pesos al 100%.
- Registro, edición y limpieza de calificaciones (0–20).
- Promedio acumulado, peso evaluado y máximo posible.
- Simulador de combinaciones de notas pendientes (hasta cuatro evaluaciones pendientes, notas enteras de 0 a 20).
- Simulaciones separadas de las notas reales.
- Row Level Security (RLS) para separar los datos por usuario.

## Requisitos y configuración
1. Instala Node.js 20 o superior.
2. Crea un proyecto en [Supabase](https://supabase.com/).
3. En Supabase → SQL Editor, ejecuta el contenido de `supabase/schema.sql`.
4. Copia `.env.example` a `.env.local` y configura `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` (o Publishable Key).
5. En Supabase Auth → URL Configuration, configura `https://nauvia.vercel.app` (o `http://localhost:3000` en local) como Site URL y agrega `https://nauvia.vercel.app/auth/callback` y `https://nauvia.vercel.app/**` en Redirect URLs.
6. En Authentication → Providers, habilita Email.

## Ejecutar
```bash
npm install
npm run dev
```
Abre http://localhost:3000.

## Verificación
```bash
npm run typecheck
npm run build
```

## Uso de ciclos e historial
Al crear un curso, completa el campo “Ciclo / periodo” con una etiqueta consistente, por ejemplo `2026-I` o `2026-II`. La página Historial agrupa los cursos que tengan la misma etiqueta. El gráfico usa cursos con todas sus evaluaciones calificadas; los cursos incompletos aparecen en el detalle del ciclo, pero no se incluyen en el promedio final del gráfico.

## Regla del sustitutorio
El simulador supone que el sustitutorio reemplaza una evaluación seleccionada y conserva su peso. Esta es una hipótesis configurable por la selección del usuario, no una afirmación sobre el reglamento de una universidad. Si el docente aplica otra regla (reemplaza el parcial/final, toma el mayor, reemplaza la nota más baja, etc.), debe adaptarse el cálculo a esa regla antes de usarlo para decisiones académicas.

## Seguridad
Las claves públicas Supabase `anon`/`publishable` pueden estar en el frontend. Nunca publiques `service_role`, contraseñas de base de datos ni secretos en variables `NEXT_PUBLIC_*`. RLS limita perfiles, cursos, evaluaciones, eventos académicos y tareas a su propietario.

## Estado
Código fuente actualizado a v0.9.0. Requiere configurar Supabase y ejecutar instalación/build en el entorno local antes de desplegar. No está publicado en Internet.


## Versión 0.5: agenda y tareas

Ejecuta el SQL actualizado de `supabase/schema.sql` en el SQL Editor de tu proyecto Supabase. La nueva versión añade:
- `/agenda`: calendario mensual y eventos académicos.
- `/tareas`: lista de tareas con prioridades, fechas límite y filtros.

Las políticas RLS limitan los eventos y tareas al usuario autenticado. Los avisos de navegador de esta primera versión requieren que Nauvia permanezca abierta y que el usuario conceda permiso; las notificaciones push en segundo plano requieren configurar posteriormente un servicio worker y un proveedor de push.


## Versión 0.6: leer sílabo con IA
1. Ejecuta de nuevo `supabase/schema.sql` (añade `courses.syllabus`).
2. Crea una clave en [Google AI Studio](https://aistudio.google.com/) y agrégala en `.env.local` como `GEMINI_API_KEY` (sin prefijo `NEXT_PUBLIC_`). Opcional: `GEMINI_MODEL`.
3. En un curso abre la pestaña **Sílabo**, sube el archivo y revisa la propuesta antes de aplicarla.

Notas: el plan gratuito de Gemini tiene límites por modelo y, según Google, puede usar el contenido para mejorar sus productos; no subas documentos sensibles. Al aplicar el sílabo se reemplazan las evaluaciones del curso (y sus notas). La IA puede equivocarse: revisa siempre los pesos.

## Modo demo
`NEXT_PUBLIC_DEMO=1 npm run dev` usa datos de ejemplo en memoria (se reinician al recargar) y una extracción de sílabo simulada. No requiere Supabase.


## Versión 0.7: créditos, reglas del sílabo y plan de estudio
Ejecuta de nuevo `supabase/schema.sql` (añade `courses.credits`).
- **Créditos:** edítalos en cada curso. El historial calcula el promedio ponderado con ellos (si un curso no tiene créditos se asume 1) y usa la nota final con las reglas aplicadas.
- **Reglas del sílabo:** al leer un sílabo, la IA propone reglas con parámetros. Revisa y activa las que correspondan. Solo se aplican las activadas; la asistencia es informativa. Las reglas se leen de un documento y pueden estar mal: confírmalas con tu docente.
- **Plan de estudio:** en el curso, elige un examen futuro de tu calendario y las semanas de temario; se crean tareas en tu To-do List. Volver a generarlo reemplaza las tareas pendientes del plan anterior.


## Versión 0.8: copia del sílabo
Ejecuta de nuevo `supabase/schema.sql`: crea el bucket privado `syllabi` y sus políticas (cada usuario solo accede a `<su_id>/...`). Al aplicar un sílabo puedes guardar una copia; en la pestaña Sílabo la abres con un enlace temporal de 5 minutos o la eliminas. Los archivos no son públicos. Verifica la cuota de almacenamiento de tu plan de Supabase.
Nota: `npm run lint` requiere configurar ESLint (no viene configurado en este proyecto); `typecheck` y `build` sí funcionan.


## Versión 0.9: estabilidad, seguridad y rendimiento
- **Middleware de autenticación (`middleware.ts`):** protege en servidor `/dashboard`, `/cursos`, `/historial`, `/agenda` y `/tareas`, y redirige usuarios autenticados fuera de `/login`.
- **Reemplazo transaccional del sílabo:** nueva función RPC `replace_course_assessments` en `supabase/schema.sql` para evitar pérdida de evaluaciones si falla la red.
- **KPIs sincronizados y simulador optimizado:** las tarjetas de `/cursos/[id]` aplican `nota_eliminada` y `redondeo`, y `findScenariosWithRules` usa poda por cota superior y esfuerzo máximo.
- **Modo demo persistente:** `lib/demo-db.ts` guarda cambios en `localStorage` e incluye botón **Reiniciar demo** en el panel.
- **PWA instalable (`app/manifest.ts` + íconos en `public/`):** instalable en Android (Chrome → Instalar aplicación) y iPhone (Safari → Compartir → Agregar a inicio).
- **Espacio personalizado (`[Nombre] Space`):** la app se llama **Nauvia**, pero cada usuario registra su nombre y ve su entorno como `<Nombre> Space` (ej. `Alexandre Space`), editable desde el panel.
- **Ruta de callback de Auth (`/auth/callback`):** intercambia el código de confirmación de correo en el servidor y redirige a `/dashboard` manteniendo la sesión en cookies.
