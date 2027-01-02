-- Alarma por turno: avisa en UfiTools y en un grupo de Telegram si no se subió el informe de potencias.
-- Requiere supabase/otn.sql y supabase/usuarios.sql. La clave del bot vive en Vault con el nombre telegram_bot_token.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table app.turnos (
  id int primary key check (id between 1 and 6),
  nombre text not null check (length(btrim(nombre)) between 2 and 30),
  inicio time not null, fin time not null check (fin <> inicio),
  exige boolean not null default true
);
insert into app.turnos values (1, 'Mañana', '08:30', '16:30'), (2, 'Tarde', '16:30', '00:30'), (3, 'Madrugada', '00:30', '08:30');

create table app.alarma (
  id int primary key default 1 check (id = 1),
  tolerancia int not null default 30 check (tolerancia between 0 and 240),
  repetir int not null default 60 check (repetir = 0 or repetir between 15 and 480),
  activa boolean not null default false,
  pausa_hasta timestamptz,
  desde timestamptz not null default now(),
  chat_id bigint, chat_nombre text
);
insert into app.alarma default values;

create table app.turno_estado (
  turno_id int not null, nombre text not null, inicio timestamptz not null, fin timestamptz not null,
  cubierto timestamptz, por text, tarde boolean not null default false,
  avisos int not null default 0, ultimo_aviso timestamptz,
  primary key (turno_id, fin)
);
create table app.cargas (
  id bigint generated always as identity primary key,
  cuando timestamptz not null default now(), por text not null, cierre timestamp, al_dia boolean not null
);
create table app.envios (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(), texto text not null, chat_id bigint not null,
  pedido bigint, pedido_en timestamptz, intentos int not null default 0,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviado', 'fallido')), error text
);
alter table app.turnos enable row level security;
alter table app.alarma enable row level security;
alter table app.turno_estado enable row level security;
alter table app.cargas enable row level security;
alter table app.envios enable row level security;

-- Turnos que terminan entre dos momentos, en hora de Ecuador.
create function app.ocurrencias(p_desde timestamptz, p_hasta timestamptz)
returns table (turno_id int, nombre text, inicio timestamptz, fin timestamptz, exige boolean)
language sql stable set search_path = '' as $$
  select t.id, t.nombre, (d::date + t.inicio - case when t.inicio > t.fin then interval '1 day' else interval '0' end) at time zone 'America/Guayaquil',
    (d::date + t.fin) at time zone 'America/Guayaquil', t.exige
  from app.turnos t cross join generate_series((p_desde at time zone 'America/Guayaquil')::date - 1, (p_hasta at time zone 'America/Guayaquil')::date + 1, interval '1 day') d
  where (d::date + t.fin) at time zone 'America/Guayaquil' > p_desde and (d::date + t.fin) at time zone 'America/Guayaquil' <= p_hasta
$$;

create function app.hora(t timestamptz) returns text language sql stable set search_path = '' as
$$ select to_char(t at time zone 'America/Guayaquil', 'DD/MM HH24:MI') $$;

create function app.bot() returns text language sql stable set search_path = '' as
$$ select btrim(decrypted_secret) from vault.decrypted_secrets where name = 'telegram_bot_token' $$;

-- Envía lo pendiente y comprueba lo ya enviado. Reintenta hasta 5 veces.
create function app.despachar() returns void
language plpgsql set search_path = '' as $$
declare e app.envios; r record; k text := app.bot(); nuevo bigint;
begin
  for e in select * from app.envios where estado = 'pendiente' order by id for update skip locked loop
    if e.pedido is not null then
      select status_code, content, coalesce(error_msg, '') err, timed_out into r from net._http_response where id = e.pedido;
      if not found and e.pedido_en > now() - interval '3 minutes' then continue; end if;
      if found and r.status_code = 200 then
        update app.envios set estado = 'enviado', error = null where id = e.id; continue;
      end if;
      if found and r.content like '{%' then
        nuevo := (r.content::jsonb #>> '{parameters,migrate_to_chat_id}')::bigint;
        if nuevo is not null then
          update app.alarma set chat_id = nuevo where chat_id = e.chat_id;
          update app.envios set chat_id = nuevo where id = e.id; e.chat_id := nuevo;
        end if;
      end if;
      update app.envios set pedido = null, estado = case when e.intentos >= 5 then 'fallido' else 'pendiente' end,
        error = case when not found then 'Telegram no respondió.' when r.content like '{%' then left(r.content::jsonb ->> 'description', 200) else 'Telegram no respondió.' end
      where id = e.id;
      if e.intentos >= 5 then continue; end if;
    end if;
    if k is null then update app.envios set error = 'Falta guardar la clave del bot.' where id = e.id; continue; end if;
    update app.envios set intentos = e.intentos + 1, pedido_en = now(), pedido = net.http_post(
      url := 'https://api.telegram.org/bot' || k || '/sendMessage',
      body := jsonb_build_object('chat_id', e.chat_id, 'text', e.texto, 'disable_web_page_preview', true),
      timeout_milliseconds := 15000) where id = e.id;
  end loop;
end $$;

create function app.avisar(p_texto text) returns void
language plpgsql set search_path = '' as $$
declare c bigint := (select chat_id from app.alarma);
begin
  if c is null then return; end if;
  insert into app.envios (texto, chat_id) values (p_texto || E'\nhttps://jassgeardeck-lang.github.io/UfiTools/', c);
  perform app.despachar();
end $$;

-- Cada 5 minutos: cierra los turnos terminados y avisa si falta la carga del último.
create function app.revisar(p_ahora timestamptz default now()) returns void
language plpgsql set search_path = '' as $$
declare a app.alarma; t app.turno_estado; c app.cargas;
begin
  select * into a from app.alarma for update;
  if a.activa and (a.pausa_hasta is null or a.pausa_hasta <= p_ahora) then
    insert into app.turno_estado (turno_id, nombre, inicio, fin)
      select o.turno_id, o.nombre, o.inicio, o.fin from app.ocurrencias(greatest(a.desde, a.pausa_hasta, p_ahora - interval '2 days'), p_ahora) o where o.exige
      on conflict do nothing;
    select * into t from app.turno_estado where fin <= p_ahora order by fin desc limit 1;
    if t.cubierto is null and t.fin > greatest(a.desde, a.pausa_hasta) and p_ahora >= t.fin + make_interval(mins => a.tolerancia)
       and (t.avisos = 0 or a.repetir > 0 and p_ahora >= t.ultimo_aviso + make_interval(mins => a.repetir) - interval '1 minute') then
      select * into c from app.cargas where al_dia order by id desc limit 1;
      update app.turno_estado set avisos = avisos + 1, ultimo_aviso = p_ahora where turno_id = t.turno_id and fin = t.fin;
      perform app.avisar(case when t.avisos = 0 then '🔴 Falta subir las potencias OTN' else '🔴 Sigue faltando subir las potencias OTN' end
        || E'\nTurno: ' || t.nombre || ' (' || app.hora(t.inicio) || ' a ' || app.hora(t.fin) || ')'
        || E'\nÚltima carga: ' || coalesce(app.hora(c.cuando) || ' por ' || c.por, 'sin registro'));
    end if;
  end if;
  perform app.despachar();
  delete from app.envios where creado < p_ahora - interval '30 days';
  delete from app.turno_estado where fin < p_ahora - interval '1 year';
  delete from cron.job_run_details where end_time < now() - interval '3 days';
end $$;

-- Una carga cubre el turno en curso. Dentro de la tolerancia cubre antes el turno que acaba de terminar;
-- después de ella, además, lo marca como tarde y quita la alarma.
create function app.cubrir(p_por text, p_cierre timestamp, p_ahora timestamptz default now()) returns text
language plpgsql set search_path = '' as $$
declare a app.alarma; t app.turno_estado; o record; ok boolean := p_cierre is not null and p_cierre >= (p_ahora at time zone 'America/Guayaquil') - interval '25 hours'
    and p_cierre <= (p_ahora at time zone 'America/Guayaquil') + interval '1 hour';
begin
  insert into app.cargas (cuando, por, cierre, al_dia) values (p_ahora, p_por, p_cierre, ok);
  if not ok then return 'viejo'; end if;
  select * into a from app.alarma for update;
  if not a.activa or a.pausa_hasta > p_ahora then return 'sin_alarma'; end if;
  insert into app.turno_estado (turno_id, nombre, inicio, fin)
    select x.turno_id, x.nombre, x.inicio, x.fin from app.ocurrencias(greatest(a.desde, a.pausa_hasta, p_ahora - interval '2 days'), p_ahora) x where x.exige
    on conflict do nothing;
  select * into t from app.turno_estado where fin <= p_ahora order by fin desc limit 1;
  if t.fin is not null and t.cubierto is null and t.fin > greatest(a.desde, a.pausa_hasta) then
    update app.turno_estado set cubierto = p_ahora, por = p_por, tarde = p_ahora >= t.fin + make_interval(mins => a.tolerancia) where turno_id = t.turno_id and fin = t.fin;
    if t.avisos > 0 then
      perform app.avisar(E'🟢 Regularizado: ya se subieron las potencias OTN\nTurno: ' || t.nombre || ' (' || app.hora(t.inicio) || ' a ' || app.hora(t.fin) || E')\nSubió: ' || p_por || ', ' || app.hora(p_ahora));
    end if;
    if p_ahora < t.fin + make_interval(mins => a.tolerancia) then return t.nombre; end if;
  end if;
  select * into o from app.ocurrencias(p_ahora, p_ahora + interval '1 day') x where x.exige and x.inicio <= p_ahora order by x.fin limit 1;
  if not found then return 'cubierto'; end if;
  insert into app.turno_estado (turno_id, nombre, inicio, fin, cubierto, por) values (o.turno_id, o.nombre, o.inicio, o.fin, p_ahora, p_por)
    on conflict (turno_id, fin) do update set cubierto = excluded.cubierto, por = excluded.por where app.turno_estado.cubierto is null;
  return o.nombre;
end $$;

-- Aviso dentro de la página, para cualquier cuenta activa.
create function public.ufi_turno() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a app.alarma; t app.turno_estado; o record; n timestamptz := now();
begin
  perform app.autorizado();
  select * into a from app.alarma;
  if not a.activa or a.pausa_hasta > n then return '{}'::jsonb; end if;
  select * into t from app.turno_estado where fin <= n order by fin desc limit 1;
  if t.fin is not null and t.cubierto is null and t.fin > greatest(a.desde, a.pausa_hasta) and n >= t.fin + make_interval(mins => a.tolerancia) then
    return jsonb_build_object('estado', 'falta', 'turno', t.nombre, 'fin', t.fin);
  end if;
  if t.fin is not null and t.cubierto is null and t.fin > greatest(a.desde, a.pausa_hasta) then
    return jsonb_build_object('estado', 'pronto', 'turno', t.nombre, 'limite', t.fin + make_interval(mins => a.tolerancia));
  end if;
  select x.*, e.cubierto into o from app.ocurrencias(n, n + interval '1 day') x left join app.turno_estado e on e.turno_id = x.turno_id and e.fin = x.fin
    where x.exige and x.inicio <= n order by x.fin limit 1;
  if found and o.cubierto is null and n >= o.fin - interval '1 hour' then
    return jsonb_build_object('estado', 'pronto', 'turno', o.nombre, 'limite', o.fin + make_interval(mins => a.tolerancia));
  end if;
  return '{}'::jsonb;
end $$;

create function public.ufi_alarma_ver() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.admin();
  return (select jsonb_build_object('tolerancia', a.tolerancia, 'repetir', a.repetir, 'activa', a.activa, 'pausa_hasta', a.pausa_hasta, 'grupo', a.chat_nombre, 'bot', app.bot() is not null,
    'turnos', (select jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'inicio', to_char(t.inicio, 'HH24:MI'), 'fin', to_char(t.fin, 'HH24:MI'), 'exige', t.exige) order by t.id) from app.turnos t),
    'historial', (select coalesce(jsonb_agg(to_jsonb(e) order by e.fin desc), '[]'::jsonb) from (select * from app.turno_estado order by fin desc limit 30) e),
    'envio', (select to_jsonb(e) - 'chat_id' - 'pedido' from app.envios e order by id desc limit 1)) from app.alarma a);
end $$;

create function public.ufi_alarma_guardar(p_turnos jsonb, p_tolerancia int, p_repetir int, p_activa boolean, p_pausa timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare yo app.perfiles := app.admin(); cambia boolean; a app.alarma;
begin
  select * into a from app.alarma for update;
  select count(*) > 0 into cambia from jsonb_to_recordset(p_turnos) x(id int, nombre text, inicio time, fin time, exige boolean) join app.turnos t using (id)
    where (t.inicio, t.fin, t.exige) is distinct from (x.inicio, x.fin, x.exige);
  update app.turnos t set nombre = btrim(x.nombre), inicio = x.inicio, fin = x.fin, exige = x.exige
    from jsonb_to_recordset(p_turnos) x(id int, nombre text, inicio time, fin time, exige boolean) where t.id = x.id;
  update app.alarma set tolerancia = p_tolerancia, repetir = p_repetir, activa = p_activa, pausa_hasta = p_pausa,
    desde = case when cambia or p_activa and not a.activa then now() when a.pausa_hasta > now() and p_pausa is null then now() else desde end where id = 1;
  insert into app.registro (autor, accion, sobre) values (yo.usuario, 'Cambió la alarma por turno', case when not p_activa then 'desactivada' when p_pausa > now() then 'en pausa' else 'activada' end);
end $$;

-- Busca los grupos donde está el bot. Dos pasos porque la red responde después de terminar la llamada.
create function public.ufi_telegram_buscar() returns bigint
language plpgsql security definer set search_path = '' as $$
declare k text := app.bot();
begin
  perform app.admin();
  if k is null then raise exception 'Falta guardar la clave del bot en Supabase.' using errcode = '22023'; end if;
  return net.http_get(url := 'https://api.telegram.org/bot' || k || '/getUpdates', timeout_milliseconds := 10000);
end $$;
create function public.ufi_telegram_grupos(p_pedido bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r record;
begin
  perform app.admin();
  select status_code, content into r from net._http_response where id = p_pedido;
  if not found then return null; end if;
  if r.status_code is distinct from 200 then
    raise exception '%', case when r.status_code in (401, 404) then 'Telegram no reconoce la clave del bot.' else 'Telegram no respondió. Intenta otra vez.' end using errcode = '22023';
  end if;
  -- Solo el número y el nombre de cada grupo; los mensajes no salen de aquí.
  return (select coalesce(jsonb_agg(distinct jsonb_build_object('id', c ->> 'id', 'nombre', c ->> 'title')), '[]'::jsonb)
    from jsonb_array_elements(r.content::jsonb -> 'result') u, lateral (select coalesce(u #> '{message,chat}', u #> '{my_chat_member,chat}', u #> '{channel_post,chat}') c) x
    where c ->> 'type' in ('group', 'supergroup', 'channel'));
end $$;
create function public.ufi_telegram_elegir(p_id bigint, p_nombre text) returns void
language plpgsql security definer set search_path = '' as $$
declare yo app.perfiles := app.admin();
begin
  update app.alarma set chat_id = p_id, chat_nombre = left(p_nombre, 120) where id = 1;
  insert into app.registro (autor, accion, sobre) values (yo.usuario, 'Eligió el grupo de Telegram', left(p_nombre, 120));
  perform app.avisar('✅ UfiTools avisará en este grupo cuando falte subir las potencias OTN de un turno.');
end $$;
create function public.ufi_telegram_probar() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.admin();
  if (select chat_id from app.alarma) is null then raise exception 'Primero elige el grupo.' using errcode = '22023'; end if;
  perform app.avisar('🔔 Prueba de la alarma de UfiTools');
end $$;
-- Estado del último envío, comprobado ahora.
create function public.ufi_telegram_estado() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app.admin(); perform app.despachar();
  return (select jsonb_build_object('estado', estado, 'error', error) from app.envios order by id desc limit 1);
end $$;

-- otn_import registra quién subió y cubre el turno.
create or replace function public.otn_import(p_key text, p_rows jsonb, p_topology jsonb default null, p_report boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare rv bigint; n int := 0; newest timestamp; before timestamp; turno text;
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
  if p_report then
    turno := app.cubrir(coalesce((select nombre from app.perfiles where id = auth.uid()), 'enlace del equipo'),
      (select max((e->>3)::timestamp) from jsonb_array_elements(p_rows) e where e->>1 = 'LSIOPCUR(dBm)' and e->>2 = '24-Hour' and e->>7 in ('Valid', 'Invalid')));
  end if;
  return jsonb_build_object('changed', n, 'turno', turno);
end $$;

revoke all on all tables in schema app from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;
revoke all on function public.ufi_turno(), public.ufi_alarma_ver(), public.ufi_alarma_guardar(jsonb, int, int, boolean, timestamptz), public.ufi_telegram_buscar(),
  public.ufi_telegram_grupos(bigint), public.ufi_telegram_elegir(bigint, text), public.ufi_telegram_probar(), public.ufi_telegram_estado() from public, anon, authenticated;
grant execute on function public.ufi_turno(), public.ufi_alarma_ver(), public.ufi_alarma_guardar(jsonb, int, int, boolean, timestamptz), public.ufi_telegram_buscar(),
  public.ufi_telegram_grupos(bigint), public.ufi_telegram_elegir(bigint, text), public.ufi_telegram_probar(), public.ufi_telegram_estado() to authenticated;

select cron.schedule('ufitools-turnos', '*/5 * * * *', 'select app.revisar()');
