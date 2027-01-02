-- Administradores principales, datos internos, novedades y resumen diario. Se aplica después de supabase/neo.sql.
-- Los datos internos (supervisores, zonas y brigadas) se cargan desde el panel; NO van en este repositorio.

-- 1. Solo un administrador principal da o quita el rango de administrador. Quién es principal se decide aquí, no en la página:
--    update app.perfiles set principal = true where usuario = '…';
alter table app.perfiles add column principal boolean not null default false,
  add column telegram_id bigint, add column telegram_codigo text, add column telegram_vence timestamptz;

create function public.ufi_admin_rol(p_id uuid, p_admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin(); x app.perfiles;
begin
  if not a.principal then raise exception 'Solo un administrador principal puede cambiar este rango.' using errcode = '42501'; end if;
  if p_id = a.id then raise exception 'No puedes cambiar tu propio rango.' using errcode = '42501'; end if;
  select * into x from app.perfiles where id = p_id for update;
  if x.id is null then raise exception 'Ese usuario no existe.' using errcode = '22023'; end if;
  if p_admin and not x.activo then raise exception 'Primero activa al usuario.' using errcode = '22023'; end if;
  if (x.rol = 'admin') = p_admin then return; end if;
  update app.perfiles set rol = case when p_admin then 'admin' else 'operador' end, telegram_id = case when p_admin then telegram_id end, telegram_codigo = null where id = p_id;
  -- Vuelve a entrar con sus permisos nuevos. Al quitar el rango se borra su código del celular: sirve también para quien lo perdió.
  delete from auth.sessions where user_id = p_id;
  if not p_admin then delete from auth.mfa_factors where user_id = p_id; end if;
  insert into app.registro (autor, accion, sobre) values (a.usuario, case when p_admin then 'Dio rango de administrador' else 'Quitó rango de administrador' end, x.usuario);
end $$;

create or replace function public.ufi_admin_lista() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a app.perfiles := app.admin();
begin
  return jsonb_build_object(
    'yo', jsonb_build_object('id', a.id, 'principal', a.principal, 'telegram', a.telegram_id is not null),
    'usuarios', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'usuario', x.usuario, 'nombre', x.nombre, 'rol', x.rol, 'principal', x.principal, 'puede_subir', x.puede_subir,
        'activo', x.activo, 'cambiar_clave', x.cambiar_clave, 'telegram', x.telegram_id is not null, 'ultimo', u.last_sign_in_at) order by x.rol, lower(x.nombre)), '[]'::jsonb)
      from app.perfiles x join auth.users u on u.id = x.id),
    'registro', (select coalesce(jsonb_agg(to_jsonb(r) order by r.id desc), '[]'::jsonb) from (select * from app.registro order by id desc limit 50) r));
end $$;

-- 2. Datos internos.
create table app.internos (
  id int primary key default 1 check (id = 1),
  regiones jsonb not null default '[]', brigadas jsonb not null default '[]', cambiado timestamptz not null default now()
);
alter table app.internos enable row level security;
insert into app.internos default values;

create function public.ufi_internos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.autorizado();
  return (select jsonb_build_object('regiones', regiones, 'brigadas', brigadas) from app.internos);
end $$;
create function public.ufi_internos_guardar(p_regiones jsonb, p_brigadas jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin();
begin
  if jsonb_typeof(p_regiones) is distinct from 'array' or jsonb_array_length(p_regiones) > 10 or jsonb_typeof(p_brigadas) is distinct from 'array' or jsonb_array_length(p_brigadas) > 300
    or length(p_regiones::text) + length(p_brigadas::text) > 40000
    or exists (select 1 from jsonb_array_elements(p_regiones) r where r->>'id' !~ '^R[0-9]$' or coalesce(length(btrim(r->>'name')), 0) not between 2 and 60 or jsonb_typeof(r->'nodes') is distinct from 'array')
    or exists (select 1 from jsonb_array_elements(p_brigadas) b where jsonb_typeof(b) <> 'string' or length(b #>> '{}') not between 2 and 60) then
    raise exception 'Revisa los datos: cada regional necesita nombre y zonas, y cada brigada entre 2 y 60 letras.' using errcode = '22023';
  end if;
  update app.internos set regiones = p_regiones, brigadas = p_brigadas, cambiado = now() where id = 1;
  insert into app.registro (autor, accion, sobre) values (a.usuario, 'Cambió los datos internos', jsonb_array_length(p_regiones) || ' regionales, ' || jsonb_array_length(p_brigadas) || ' brigadas');
end $$;

-- 3. Avisos privados a los administradores. Cada uno vincula su Telegram con un código de un solo uso.
alter table app.alarma add column bot_usuario text,
  add column resumen text not null default 'admins' check (resumen in ('no', 'admins', 'grupo')),
  add column resumen_hora time not null default '09:05', add column resumen_ultimo date;
update app.alarma set resumen_ultimo = (now() at time zone 'America/Guayaquil')::date where id = 1;

create function app.avisar_admins(p_texto text) returns int
language plpgsql set search_path = '' as $$
declare n int;
begin
  insert into app.envios (texto, chat_id) select left(p_texto, 3900), p.telegram_id from app.perfiles p where p.rol = 'admin' and p.activo and p.telegram_id is not null;
  get diagnostics n = row_count;
  if n > 0 then perform app.despachar(); end if;
  return n;
end $$;
create function public.ufi_telegram_vincular() returns text
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin(); c text := replace(gen_random_uuid()::text, '-', ''); b text := (select bot_usuario from app.alarma);
begin
  if app.bot() is null or b is null then raise exception 'El bot todavía no está configurado.' using errcode = '22023'; end if;
  update app.perfiles set telegram_codigo = c, telegram_vence = now() + interval '15 minutes' where id = a.id;
  return 'https://t.me/' || b || '?start=' || c;
end $$;
create function public.ufi_telegram_vinculo_buscar() returns bigint
language plpgsql security definer set search_path = '' as $$
begin
  perform app.admin();
  return net.http_get(url := 'https://api.telegram.org/bot' || app.bot() || '/getUpdates?offset=-100', timeout_milliseconds := 10000);
end $$;
create function public.ufi_telegram_vinculo(p_pedido bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin(); r record; c bigint;
begin
  select status_code, content into r from net._http_response where id = p_pedido;
  if not found then return null; end if;
  if r.status_code is distinct from 200 or a.telegram_codigo is null or a.telegram_vence < now() then return false; end if;
  select (u #>> '{message,chat,id}')::bigint into c from jsonb_array_elements(r.content::jsonb -> 'result') u
    where u #>> '{message,chat,type}' = 'private' and u #>> '{message,text}' = '/start ' || a.telegram_codigo limit 1;
  if c is null then return false; end if;
  update app.perfiles set telegram_id = c, telegram_codigo = null, telegram_vence = null where id = a.id;
  insert into app.envios (texto, chat_id) values ('✅ Listo, ' || a.nombre || '. Aquí te llegarán las novedades del equipo y el resumen diario de UfiTools.', c);
  insert into app.registro (autor, accion, sobre) values (a.usuario, 'Vinculó su Telegram', a.usuario);
  perform app.despachar();
  return true;
end $$;
create function public.ufi_telegram_desvincular() returns void
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin();
begin
  update app.perfiles set telegram_id = null, telegram_codigo = null where id = a.id;
end $$;

-- 4. Novedades: las escribe cualquiera; las ve y atiende la administración, y cada autor sigue las suyas.
create table app.novedades (
  id bigint generated always as identity primary key, creado timestamptz not null default now(),
  autor uuid references auth.users (id) on delete set null, nombre text not null,
  tipo text not null check (tipo in ('novedad', 'recomendacion', 'alerta')),
  texto text not null check (length(btrim(texto)) between 5 and 1500),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'vista', 'resuelta')),
  nota text check (length(nota) <= 500), atendio text, atendido timestamptz
);
create index novedades_autor on app.novedades (autor, creado);
alter table app.novedades enable row level security;

create function public.ufi_novedad_crear(p_tipo text, p_texto text) returns int
language plpgsql security definer set search_path = '' as $$
declare p app.perfiles := app.autorizado();
begin
  if (select count(*) from app.novedades where autor = p.id and creado > now() - interval '10 minutes') >= 10 then
    raise exception 'Enviaste varias seguidas. Espera unos minutos.' using errcode = '22023'; end if;
  if p_tipo is null or p_tipo not in ('novedad', 'recomendacion', 'alerta') or coalesce(length(btrim(p_texto)), 0) not between 5 and 1500 then
    raise exception 'Escribe entre 5 y 1500 letras.' using errcode = '22023'; end if;
  insert into app.novedades (autor, nombre, tipo, texto) values (p.id, p.nombre, p_tipo, btrim(p_texto));
  return app.avisar_admins(case p_tipo when 'alerta' then '🚨 Alerta' when 'recomendacion' then '💡 Recomendación' else '📝 Novedad' end || ' de ' || p.nombre || E'\n' || btrim(p_texto)
    || E'\n\nAtiéndela en https://jassgeardeck-lang.github.io/UfiTools/');
end $$;
create function public.ufi_novedades() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p app.perfiles := app.autorizado();
begin
  return (select coalesce(jsonb_agg(to_jsonb(n) - 'autor' || jsonb_build_object('mia', n.autor = p.id) order by (n.estado = 'resuelta'), n.id desc), '[]'::jsonb)
    from (select * from app.novedades where p.rol = 'admin' or autor = p.id order by (estado = 'resuelta'), id desc limit 200) n);
end $$;
create function public.ufi_novedades_pendientes() returns int
language plpgsql stable security definer set search_path = '' as $$
declare p app.perfiles := app.autorizado();
begin
  return case when p.rol = 'admin' then (select count(*) from app.novedades where estado = 'pendiente') else 0 end;
end $$;
create function public.ufi_novedad_atender(p_id bigint, p_estado text, p_nota text) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin();
begin
  update app.novedades set estado = p_estado, nota = coalesce(nullif(btrim(left(p_nota, 500)), ''), nota), atendio = a.nombre, atendido = now() where id = p_id;
  if not found then raise exception 'Esa novedad no existe.' using errcode = '22023'; end if;
end $$;

-- 5. Resumen diario.
create function app.resumen(p_ahora timestamptz) returns text
language plpgsql stable set search_path = '' as $$
declare a app.alarma; u timestamp := (select max(end_time) from otn.readings); local timestamp := p_ahora at time zone 'America/Guayaquil'; t text; n text; c text; p int;
begin
  select * into a from app.alarma;
  select string_agg(case when e.cubierto is not null and not e.tarde then '✅ ' else '❌ ' end || e.nombre || ': ' || app.van(e.turno_id, e.fin) || ' de ' || a.archivos
      || coalesce(' · ' || (select string_agg(distinct g.por, ', ') from app.cargas g where g.turno_id = e.turno_id and g.fin = e.fin), ''), E'\n' order by e.fin) into t
    from app.turno_estado e where e.fin <= p_ahora and e.fin > p_ahora - interval '24 hours';
  select string_agg(l, E'\n') into n from (select case nivel when 3 then '🔴 ' when 2 then '🟠 ' else '🟡 ' end || tramo || ' · ' || puerto l from app.preventivas order by nivel desc, tramo limit 12) x;
  select '🔴 ' || count(*) filter (where nivel = 3) || ' · 🟠 ' || count(*) filter (where nivel = 2) || ' · 🟡 ' || count(*) filter (where nivel = 1) into c from app.preventivas;
  select count(*) into p from app.novedades where estado = 'pendiente';
  return '📋 Resumen UfiTools · ' || to_char(local, 'DD/MM') || E'\n\nTurnos de las últimas 24 horas\n' || coalesce(t, case when a.activa then 'Ninguno terminó en este período.' else 'La alarma de turnos está apagada.' end)
    || E'\n\nPotencias OTN\nÚltimo cierre: ' || coalesce(to_char(u, 'DD/MM HH24:MI'), 'sin datos') || case when u < local - interval '30 hours' then ' ⚠️ datos atrasados' else '' end
    || E'\nAlarmas abiertas: ' || c || coalesce(E'\n' || n, '')
    || case when (select count(*) from app.preventivas) > 12 then E'\nY más en Neo Gear.' else '' end
    || E'\n\nNovedades pendientes: ' || p;
end $$;
create function app.resumir(p_ahora timestamptz) returns void
language plpgsql set search_path = '' as $$
declare a app.alarma; local timestamp := p_ahora at time zone 'America/Guayaquil'; ok boolean := false;
begin
  select * into a from app.alarma;
  if a.resumen = 'no' or a.resumen_ultimo >= local::date or local < local::date + a.resumen_hora or local > local::date + a.resumen_hora + interval '6 hours' then return; end if;
  if a.resumen = 'admins' then ok := app.avisar_admins(app.resumen(p_ahora)) > 0;
  elsif a.chat_id is not null then perform app.avisar(left(app.resumen(p_ahora), 3850)); ok := true; end if;
  if ok then update app.alarma set resumen_ultimo = local::date where id = 1; end if;
end $$;
create function public.ufi_resumen_config(p_destino text, p_hora time) returns void
language plpgsql security definer set search_path = '' as $$
declare yo app.perfiles := app.admin(); a app.alarma; local timestamp := now() at time zone 'America/Guayaquil';
begin
  select * into a from app.alarma;
  if (a.resumen, a.resumen_hora) is distinct from (p_destino, p_hora) then
    update app.alarma set resumen = p_destino, resumen_hora = p_hora, resumen_ultimo = case when local::time >= p_hora then local::date else least(resumen_ultimo, local::date - 1) end where id = 1;
    insert into app.registro (autor, accion, sobre) values (yo.usuario, 'Cambió el resumen diario', case p_destino when 'no' then 'apagado' when 'grupo' then 'al grupo, ' || to_char(p_hora, 'HH24:MI') else 'a administradores, ' || to_char(p_hora, 'HH24:MI') end);
  end if;
end $$;
create function public.ufi_resumen_probar() returns int
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin();
begin
  if a.telegram_id is null then raise exception 'Primero vincula tu Telegram.' using errcode = '22023'; end if;
  insert into app.envios (texto, chat_id) values (left(app.resumen(now()), 3900), a.telegram_id);
  perform app.despachar();
  return 1;
end $$;

do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('app.revisar(timestamptz)'::regprocedure);
  n := replace(d, 'perform app.despachar();', E'perform app.resumir(p_ahora);\n  perform app.despachar();');
  if n = d then raise exception 'app.revisar cambió'; end if; execute n;
  d := pg_get_functiondef('public.ufi_alarma_ver()'::regprocedure);
  n := replace(d, '''activa'', a.activa,', '''activa'', a.activa, ''resumen'', a.resumen, ''resumen_hora'', to_char(a.resumen_hora, ''HH24:MI''),');
  if n = d then raise exception 'ufi_alarma_ver cambió'; end if; execute n;
end $do$;

revoke all on app.internos, app.novedades from public, anon, authenticated;
do $do$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'app' loop execute 'revoke all on function ' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['public.ufi_admin_rol(uuid,boolean)', 'public.ufi_internos()', 'public.ufi_internos_guardar(jsonb,jsonb)', 'public.ufi_telegram_vincular()', 'public.ufi_telegram_vinculo_buscar()',
    'public.ufi_telegram_vinculo(bigint)', 'public.ufi_telegram_desvincular()', 'public.ufi_novedad_crear(text,text)', 'public.ufi_novedades()', 'public.ufi_novedades_pendientes()',
    'public.ufi_novedad_atender(bigint,text,text)', 'public.ufi_resumen_config(text,time)', 'public.ufi_resumen_probar()']::regprocedure[] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated'; execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $do$;
