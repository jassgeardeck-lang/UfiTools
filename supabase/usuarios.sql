-- Usuarios y permisos de UfiTools. Requiere supabase/otn.sql.
-- Las cuentas las gestiona Supabase Auth; aquí solo está quién es cada una y qué puede hacer.
-- Una cuenta sin perfil activo no accede a nada. La administradora necesita además el código del celular (aal2).
create schema if not exists app;
revoke all on schema app from public;

create table app.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  usuario text not null unique check (usuario ~ '^[a-z0-9][a-z0-9._-]{2,30}$'),
  nombre text not null check (length(btrim(nombre)) between 2 and 60),
  rol text not null default 'operador' check (rol in ('admin', 'operador')),
  puede_subir boolean not null default false,
  activo boolean not null default true,
  cambiar_clave boolean not null default true,
  creado timestamptz not null default now()
);
create table app.registro (
  id bigint generated always as identity primary key,
  cuando timestamptz not null default now(),
  autor text not null, accion text not null, sobre text not null
);
alter table app.perfiles enable row level security;
alter table app.registro enable row level security;

-- Perfil de quien llama, solo si su sesión sigue abierta y la cuenta está activa.
create function app.yo() returns app.perfiles
language plpgsql stable set search_path = '' as $$
declare p app.perfiles;
begin
  select x.* into p from app.perfiles x
   where x.id = auth.uid() and x.activo
     and exists (select 1 from auth.sessions s where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = x.id);
  if p.id is null then raise exception 'Tu sesión terminó o tu usuario está desactivado.' using errcode = '28000'; end if;
  return p;
end $$;

-- Igual que app.yo(), pero con la contraseña ya cambiada y, en la administradora, con el código del celular.
create function app.autorizado() returns app.perfiles
language plpgsql stable set search_path = '' as $$
declare p app.perfiles := app.yo();
begin
  if p.cambiar_clave then raise exception 'Cambia tu contraseña temporal para continuar.' using errcode = '42501'; end if;
  if p.rol = 'admin' and coalesce(auth.jwt()->>'aal', '') <> 'aal2' then raise exception 'Falta el código del celular.' using errcode = '42501'; end if;
  return p;
end $$;

create function app.admin() returns app.perfiles
language plpgsql stable set search_path = '' as $$
declare p app.perfiles := app.autorizado();
begin
  if p.rol <> 'admin' then raise exception 'Solo la administradora puede hacer esto.' using errcode = '42501'; end if;
  return p;
end $$;

-- Al cambiar la contraseña deja de ser temporal. El restablecimiento de la administradora vuelve a marcarla después.
create function app.clave_cambiada() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update app.perfiles set cambiar_clave = false where id = new.id and cambiar_clave;
  return new;
end $$;
create trigger ufitools_clave_cambiada after update of encrypted_password on auth.users
  for each row when (old.encrypted_password is distinct from new.encrypted_password)
  execute function app.clave_cambiada();

create function public.ufi_yo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p app.perfiles := app.yo();
begin
  return jsonb_build_object('usuario', p.usuario, 'nombre', p.nombre, 'rol', p.rol, 'puede_subir', p.rol = 'admin' or p.puede_subir,
    'cambiar_clave', p.cambiar_clave, 'aal2', coalesce(auth.jwt()->>'aal', '') = 'aal2');
end $$;

create function public.ufi_admin_lista() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.admin();
  return jsonb_build_object(
    'usuarios', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'usuario', x.usuario, 'nombre', x.nombre, 'rol', x.rol, 'puede_subir', x.puede_subir,
        'activo', x.activo, 'cambiar_clave', x.cambiar_clave, 'ultimo', u.last_sign_in_at) order by x.rol, lower(x.nombre)), '[]'::jsonb)
      from app.perfiles x join auth.users u on u.id = x.id),
    'registro', (select coalesce(jsonb_agg(to_jsonb(r) order by r.id desc), '[]'::jsonb) from (select * from app.registro order by id desc limit 50) r));
end $$;

-- La función del servidor crea la cuenta; esto le asigna el perfil con los permisos de quien llama.
create function public.ufi_admin_alta(p_id uuid, p_usuario text, p_nombre text, p_subir boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin();
begin
  insert into app.perfiles (id, usuario, nombre, puede_subir) values (p_id, p_usuario, btrim(p_nombre), coalesce(p_subir, false));
  insert into app.registro (autor, accion, sobre) values (a.usuario, 'Creó el usuario', p_usuario);
end $$;

-- Sin p_id solo comprueba que quien llama es la administradora. Con p_id comprueba también que puede cambiar esa clave.
create function public.ufi_admin_puede(p_id uuid default null) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare a app.perfiles := app.admin(); x app.perfiles;
begin
  if p_id is not null then
    select * into x from app.perfiles where id = p_id;
    if x.id is null then raise exception 'Ese usuario no existe.' using errcode = '22023'; end if;
    if x.rol = 'admin' then raise exception 'La contraseña de la administradora solo la cambia ella.' using errcode = '42501'; end if;
  end if;
  return true;
end $$;

create function public.ufi_admin_clave(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin(); u text;
begin
  perform public.ufi_admin_puede(p_id);
  update app.perfiles set cambiar_clave = true where id = p_id returning usuario into u;
  delete from auth.sessions where user_id = p_id;
  insert into app.registro (autor, accion, sobre) values (a.usuario, 'Restableció la contraseña', u);
end $$;

create function public.ufi_admin_cambiar(p_id uuid, p_nombre text, p_subir boolean, p_activo boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a app.perfiles := app.admin(); x app.perfiles;
begin
  select * into x from app.perfiles where id = p_id for update;
  if x.id is null then raise exception 'Ese usuario no existe.' using errcode = '22023'; end if;
  if x.rol = 'admin' and not p_activo then raise exception 'No se puede desactivar a la administradora.' using errcode = '42501'; end if;
  update app.perfiles set nombre = btrim(p_nombre), puede_subir = p_subir, activo = p_activo where id = p_id;
  if not p_activo then delete from auth.sessions where user_id = p_id; end if;
  insert into app.registro (autor, accion, sobre) values (a.usuario, concat_ws(' · ',
    case when x.activo is distinct from p_activo then case when p_activo then 'Activó' else 'Desactivó' end end,
    case when x.puede_subir is distinct from p_subir then case when p_subir then 'Permitió subir potencias' else 'Quitó subir potencias' end end,
    case when x.nombre is distinct from btrim(p_nombre) then 'Cambió el nombre' end,
    case when x.activo is not distinct from p_activo and x.puede_subir is not distinct from p_subir and x.nombre is not distinct from btrim(p_nombre) then 'Guardó sin cambios' end), x.usuario);
end $$;

-- Potencia OTN: sin clave de enlace, decide el perfil de quien inició sesión.
create or replace function otn.role_for(p_key text) returns text
language plpgsql stable set search_path = '' as $$
declare r text; p app.perfiles;
begin
  if coalesce(p_key, '') = '' and auth.uid() is not null then
    p := app.autorizado();
    return case when p.rol = 'admin' or p.puede_subir then 'editar' else 'ver' end;
  end if;
  if p_key ~ '^[a-f0-9]{64}$' then
    select a.role into r from otn.access a where a.key_hash = sha256(convert_to(p_key, 'UTF8'));
  end if;
  if r is null then raise exception 'El enlace del equipo no es válido.' using errcode = '28000'; end if;
  return r;
end $$;

revoke all on all tables in schema app from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;
revoke all on function public.ufi_yo(), public.ufi_admin_lista(), public.ufi_admin_alta(uuid, text, text, boolean), public.ufi_admin_puede(uuid),
  public.ufi_admin_clave(uuid), public.ufi_admin_cambiar(uuid, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.ufi_yo(), public.ufi_admin_lista(), public.ufi_admin_alta(uuid, text, text, boolean), public.ufi_admin_puede(uuid),
  public.ufi_admin_clave(uuid), public.ufi_admin_cambiar(uuid, text, boolean, boolean) to authenticated;
grant execute on function public.otn_sync(text, bigint, int), public.otn_import(text, jsonb, jsonb, boolean), public.otn_settings(text, numeric, numeric) to authenticated;

-- Después de crear la cuenta de la administradora en el panel de Supabase (Authentication > Users):
--   insert into app.perfiles (id, usuario, nombre, rol, puede_subir, cambiar_clave)
--   select id, 'usuario', 'Nombre', 'admin', true, false from auth.users where email = '…';
