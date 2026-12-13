-- Ejecuta este archivo en Supabase > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  university text,
  career text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  code text,
  university text,
  career text,
  term text,
  grading_target numeric(5,2) not null default 10.5 check (grading_target between 0 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  weight numeric(7,5) not null check (weight > 0 and weight <= 1),
  score numeric(5,2) check (score between 0 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists courses_user_id_idx on public.courses(user_id);
create index if not exists assessments_course_id_idx on public.assessments(course_id);

alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.assessments enable row level security;

drop policy if exists "Users manage own profile" on public.profiles;
drop policy if exists "Users manage own courses" on public.courses;
drop policy if exists "Users manage own assessments" on public.assessments;

create policy "Users manage own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users manage own courses" on public.courses
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own assessments" on public.assessments
  for all using (
    auth.uid() = user_id and exists (
      select 1 from public.courses c where c.id = course_id and c.user_id = auth.uid()
    )
  ) with check (
    auth.uid() = user_id and exists (
      select 1 from public.courses c where c.id = course_id and c.user_id = auth.uid()
    )
  );


-- Actualiza toda la fórmula en una sola transacción para evitar cambios parciales.
create or replace function public.update_course_assessment_formula(
  p_course_id uuid,
  p_assessments jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  submitted_count integer;
  stored_count integer;
  submitted_weight numeric;
begin
  if auth.uid() is null or not exists (
    select 1 from public.courses c where c.id = p_course_id and c.user_id = auth.uid()
  ) then
    raise exception 'No tienes permiso para modificar este curso.';
  end if;

  if jsonb_typeof(p_assessments) <> 'array' or jsonb_array_length(p_assessments) = 0 then
    raise exception 'La fórmula debe incluir al menos una evaluación.';
  end if;

  submitted_count := jsonb_array_length(p_assessments);
  select count(*) into stored_count
  from public.assessments a where a.course_id = p_course_id and a.user_id = auth.uid();
  if submitted_count <> stored_count then
    raise exception 'La lista de evaluaciones está incompleta o desactualizada.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_assessments) e
    where nullif(trim(e->>'name'), '') is null
       or coalesce((e->>'weight')::numeric, 0) <= 0
       or (e->>'weight')::numeric > 1
       or not exists (
         select 1 from public.assessments a
         where a.id = (e->>'id')::uuid and a.course_id = p_course_id and a.user_id = auth.uid()
       )
  ) then
    raise exception 'Hay evaluaciones inválidas o ajenas al curso.';
  end if;

  select sum((e->>'weight')::numeric) into submitted_weight
  from jsonb_array_elements(p_assessments) e;
  if abs(submitted_weight - 1) > 0.00001 then
    raise exception 'Los pesos de la fórmula deben sumar 100 por ciento.';
  end if;

  update public.assessments a
  set name = trim(e->>'name'),
      weight = (e->>'weight')::numeric,
      updated_at = now()
  from jsonb_array_elements(p_assessments) e
  where a.id = (e->>'id')::uuid
    and a.course_id = p_course_id
    and a.user_id = auth.uid();
end;
$$;

revoke all on function public.update_course_assessment_formula(uuid, jsonb) from public;
grant execute on function public.update_course_assessment_formula(uuid, jsonb) to authenticated;

-- Evita asociar una evaluación a un curso que no pertenece al usuario.
create or replace function public.ensure_assessment_course_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.user_id <> auth.uid() then
    raise exception 'No puedes asignar una evaluación a otro usuario.';
  end if;

  if not exists (
    select 1 from public.courses c
    where c.id = new.course_id and c.user_id = new.user_id
  ) then
    raise exception 'El curso no pertenece al usuario indicado.';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_assessment_course_owner on public.assessments;
create trigger validate_assessment_course_owner
before insert or update of course_id, user_id on public.assessments
for each row execute procedure public.ensure_assessment_course_owner();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();


-- Agenda de exámenes, prácticas, exposiciones y entregas.
create table if not exists public.academic_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  title text not null check (length(trim(title)) between 1 and 160),
  kind text not null default 'Otro',
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text,
  notes text,
  remind_minutes integer not null default 60 check (remind_minutes in (0,15,60,1440,10080)),
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_events_end_after_start check (ends_at is null or ends_at >= starts_at)
);

-- Lista personal de tareas y trabajos.
create table if not exists public.academic_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  title text not null check (length(trim(title)) between 1 and 200),
  description text,
  due_at timestamptz,
  priority text not null default 'media' check (priority in ('baja','media','alta')),
  completed boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists academic_events_user_starts_idx on public.academic_events(user_id, starts_at);
create index if not exists academic_tasks_user_due_idx on public.academic_tasks(user_id, completed, due_at);

alter table public.academic_events enable row level security;
alter table public.academic_tasks enable row level security;

drop policy if exists "Users manage own academic events" on public.academic_events;
create policy "Users manage own academic events" on public.academic_events
  for all using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id and (course_id is null or exists (
      select 1 from public.courses c where c.id = course_id and c.user_id = auth.uid()
    ))
  );

drop policy if exists "Users manage own academic tasks" on public.academic_tasks;
create policy "Users manage own academic tasks" on public.academic_tasks
  for all using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id and (course_id is null or exists (
      select 1 from public.courses c where c.id = course_id and c.user_id = auth.uid()
    ))
  );


-- v0.6: datos extraídos del sílabo (reglas y temario) por curso.
alter table public.courses add column if not exists syllabus jsonb;

-- v0.7: créditos por curso para el promedio ponderado.
alter table public.courses add column if not exists credits numeric(4,1) check (credits is null or (credits > 0 and credits <= 30));

-- v0.8: copia privada del sílabo original por curso (Supabase Storage) y enlace opcional.
alter table public.courses add column if not exists syllabus_path text;
alter table public.courses add column if not exists syllabus_name text;
alter table public.courses add column if not exists syllabus_link text check (syllabus_link is null or syllabus_link ~* '^https?://');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('syllabi', 'syllabi', false, 8388608, array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Cada usuario solo accede a su carpeta: <user_id>/<course_id>/syllabus.<ext>
drop policy if exists "Users read own syllabi" on storage.objects;
drop policy if exists "Users upload own syllabi" on storage.objects;
drop policy if exists "Users update own syllabi" on storage.objects;
drop policy if exists "Users delete own syllabi" on storage.objects;
create policy "Users read own syllabi" on storage.objects for select to authenticated
  using (bucket_id = 'syllabi' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users upload own syllabi" on storage.objects for insert to authenticated
  with check (bucket_id = 'syllabi' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users update own syllabi" on storage.objects for update to authenticated
  using (bucket_id = 'syllabi' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'syllabi' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete own syllabi" on storage.objects for delete to authenticated
  using (bucket_id = 'syllabi' and (storage.foldername(name))[1] = auth.uid()::text);


-- v0.9: trigger automático de updated_at y RPC transaccional para aplicar sílabos.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
before update on public.profiles
for each row execute procedure public.set_updated_at();

drop trigger if exists set_courses_updated_at on public.courses;
create trigger set_courses_updated_at
before update on public.courses
for each row execute procedure public.set_updated_at();

drop trigger if exists set_assessments_updated_at on public.assessments;
create trigger set_assessments_updated_at
before update on public.assessments
for each row execute procedure public.set_updated_at();

drop trigger if exists set_academic_events_updated_at on public.academic_events;
create trigger set_academic_events_updated_at
before update on public.academic_events
for each row execute procedure public.set_updated_at();

drop trigger if exists set_academic_tasks_updated_at on public.academic_tasks;
create trigger set_academic_tasks_updated_at
before update on public.academic_tasks
for each row execute procedure public.set_updated_at();

-- Reemplaza todas las evaluaciones de un curso en una sola transacción (usado al aplicar un sílabo).
create or replace function public.replace_course_assessments(
  p_course_id uuid,
  p_assessments jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  submitted_weight numeric;
begin
  if auth.uid() is null or not exists (
    select 1 from public.courses c where c.id = p_course_id and c.user_id = auth.uid()
  ) then
    raise exception 'No tienes permiso para modificar este curso.';
  end if;

  if jsonb_typeof(p_assessments) <> 'array' or jsonb_array_length(p_assessments) = 0 then
    raise exception 'El sílabo debe incluir al menos una evaluación.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_assessments) e
    where nullif(trim(e->>'name'), '') is null
       or coalesce((e->>'weight')::numeric, 0) <= 0
       or (e->>'weight')::numeric > 1
  ) then
    raise exception 'Hay evaluaciones con nombre o peso inválido.';
  end if;

  select sum((e->>'weight')::numeric) into submitted_weight
  from jsonb_array_elements(p_assessments) e;

  if abs(submitted_weight - 1) > 0.0005 then
    raise exception 'Los pesos deben sumar exactamente 100 por ciento.';
  end if;

  delete from public.assessments
  where course_id = p_course_id and user_id = auth.uid();

  insert into public.assessments (course_id, user_id, name, weight, score)
  select
    p_course_id,
    auth.uid(),
    trim(e->>'name'),
    (e->>'weight')::numeric,
    null
  from jsonb_array_elements(p_assessments) e;
end;
$$;

revoke all on function public.replace_course_assessments(uuid, jsonb) from public;
grant execute on function public.replace_course_assessments(uuid, jsonb) to authenticated;
