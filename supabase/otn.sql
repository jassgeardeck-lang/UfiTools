-- Potencia OTN compartida. Las tablas viven en un esquema que la API no expone;
-- el navegador solo puede llamar a las funciones public.otn_*, que exigen la clave del equipo.
-- Este archivo no contiene claves ni datos de la red.
create schema if not exists otn;
revoke all on schema otn from public;

create table otn.panel (
  id int primary key default 1 check (id = 1),
  topology jsonb, topology_rev bigint not null default 0,
  warn numeric not null default 1, critical numeric not null default 3,
  last_upload timestamptz, revision bigint not null default 0,
  check (warn > 0 and critical > warn and critical <= 100)
);
insert into otn.panel default values;

create table otn.readings (
  object text not null check (length(object) between 1 and 300),
  end_time timestamp not null,
  v_max numeric not null check (v_max between -1000 and 1000),
  v_cur numeric not null check (v_cur between -1000 and 1000),
  v_min numeric not null check (v_min between -1000 and 1000),
  valid boolean not null,
  rev bigint not null,
  primary key (object, end_time)
);
create index readings_rev on otn.readings (rev, object, end_time);

create table otn.access (
  key_hash bytea primary key,
  role text not null check (role in ('ver', 'editar')),
  created_at timestamptz not null default now()
);

alter table otn.panel enable row level security;
alter table otn.readings enable row level security;
alter table otn.access enable row level security;

create function otn.role_for(p_key text) returns text
language plpgsql stable set search_path = '' as $$
declare r text;
begin
  if p_key ~ '^[a-f0-9]{64}$' then
    select a.role into r from otn.access a where a.key_hash = sha256(convert_to(p_key, 'UTF8'));
  end if;
  if r is null then raise exception 'El enlace del equipo no es válido.' using errcode = '28000'; end if;
  return r;
end $$;

create function public.otn_sync(p_key text, p_since bigint default -1, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r text := otn.role_for(p_key); p otn.panel; out_rows jsonb;
begin
  select * into p from otn.panel where id = 1;
  select coalesce(jsonb_agg(jsonb_build_array(q.object, 'LSIOPCUR(dBm)', '24-Hour', to_char(q.end_time, 'YYYY-MM-DD HH24:MI:SS'),
           q.v_max, q.v_cur, q.v_min, case when q.valid then 'Valid' else 'Invalid' end) order by q.rev, q.object, q.end_time), '[]'::jsonb)
    into out_rows
    from (select * from otn.readings x where x.rev > p_since order by x.rev, x.object, x.end_time
          limit 5000 offset greatest(p_offset, 0)) q;
  return jsonb_build_object('role', r, 'revision', p.revision, 'warn', p.warn, 'critical', p.critical, 'last_upload', p.last_upload,
    'topology', case when p.topology_rev > p_since then p.topology end, 'rows', out_rows, 'more', jsonb_array_length(out_rows) = 5000);
end $$;

-- Una lectura válida sustituye a una inválida; entre dos válidas se conserva la primera.
create function public.otn_import(p_key text, p_rows jsonb, p_topology jsonb default null, p_report boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rv bigint; n int := 0; newest timestamp; before timestamp;
begin
  if otn.role_for(p_key) <> 'editar' then raise exception 'Este enlace es solo de lectura.' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 5000 then raise exception 'Lote no válido.' using errcode = '22023'; end if;
  if p_topology is not null and (jsonb_typeof(p_topology) <> 'object' or length(p_topology::text) > 200000) then raise exception 'Mapa no válido.' using errcode = '22023'; end if;
  select revision + 1 into rv from otn.panel where id = 1 for update;
  select max(end_time) into before from otn.readings where valid;
  insert into otn.readings as t (object, end_time, v_max, v_cur, v_min, valid, rev)
    select distinct on (e->>0, (e->>3)::timestamp) e->>0, (e->>3)::timestamp, (e->>4)::numeric, (e->>5)::numeric, (e->>6)::numeric, e->>7 = 'Valid', rv
    from jsonb_array_elements(p_rows) with ordinality j(e, i)
    where e->>1 = 'LSIOPCUR(dBm)' and e->>2 = '24-Hour' and e->>7 in ('Valid', 'Invalid')
    order by e->>0, (e->>3)::timestamp, (e->>7 = 'Valid') desc, i
  on conflict (object, end_time) do update
    set v_max = excluded.v_max, v_cur = excluded.v_cur, v_min = excluded.v_min, valid = true, rev = excluded.rev
    where not t.valid and excluded.valid;
  get diagnostics n = row_count;
  select max(end_time) into newest from otn.readings where valid;
  update otn.panel set
    revision = case when n > 0 or p_topology is not null then rv else revision end,
    topology = coalesce(p_topology, topology),
    topology_rev = case when p_topology is not null then rv else topology_rev end,
    last_upload = case when p_report and newest is not null and (before is null or newest > before) then now() else last_upload end
  where id = 1;
  return jsonb_build_object('changed', n);
end $$;

create function public.otn_settings(p_key text, p_warn numeric, p_critical numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if otn.role_for(p_key) <> 'editar' then raise exception 'Este enlace es solo de lectura.' using errcode = '42501'; end if;
  update otn.panel set warn = p_warn, critical = p_critical, revision = revision + 1 where id = 1;
end $$;

revoke all on all tables in schema otn from public, anon, authenticated;
revoke all on function otn.role_for(text) from public, anon, authenticated;
revoke all on function public.otn_sync(text, bigint, int), public.otn_import(text, jsonb, jsonb, boolean), public.otn_settings(text, numeric, numeric) from public, authenticated;
grant execute on function public.otn_sync(text, bigint, int), public.otn_import(text, jsonb, jsonb, boolean), public.otn_settings(text, numeric, numeric) to anon;
