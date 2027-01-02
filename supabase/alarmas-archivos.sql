-- Cada turno debe subir varios archivos distintos (2 por defecto). Se aplica después de supabase/alarmas.sql.
alter table app.alarma add column archivos int not null default 2 check (archivos between 1 and 10);
alter table app.cargas add column archivo text, add column huella text, add column turno_id int, add column fin timestamptz;
create unique index cargas_huella on app.cargas (huella) where fin is not null;
create index cargas_turno on app.cargas (turno_id, fin);

create function app.van(p_turno int, p_fin timestamptz) returns int language sql stable set search_path = '' as
$$ select count(*)::int from app.cargas where turno_id = p_turno and fin = p_fin $$;

-- Anota los archivos de una subida. Cada archivo cuenta una sola vez y para un solo turno: el que está en curso, o el que
-- acaba de terminar si le faltan archivos y aún corre la tolerancia. Después de ella el turno queda incumplido, y su alarma
-- se cierra cuando el turno siguiente completa los suyos.
create function app.anotar(p_por text, p_archivos jsonb, p_ahora timestamptz default now()) returns jsonb
language plpgsql set search_path = '' as $$
declare a app.alarma; t app.turno_estado; o record; f record; local timestamp := p_ahora at time zone 'America/Guayaquil'; margen interval; que text; lista jsonb := '[]'; d app.turno_estado; falto boolean;
begin
  select * into a from app.alarma for update;
  margen := make_interval(mins => a.tolerancia);
  for f in select distinct on (x.huella) left(x.nombre, 120) nombre, x.huella, x.cierre from jsonb_to_recordset(p_archivos) x(nombre text, huella text, cierre timestamp) loop
    d := null;
    if f.huella is null or f.huella !~ '^[a-f0-9]{64}$' then raise exception 'Archivo no válido.' using errcode = '22023'; end if;
    if f.cierre is null or f.cierre < local - interval '25 hours' or f.cierre > local + interval '1 hour' or not exists (select 1 from otn.readings r where r.end_time = f.cierre) then que := 'viejo';
    elsif exists (select 1 from app.cargas c where c.huella = f.huella and c.fin is not null) then que := 'repetido';
    elsif not a.activa or a.pausa_hasta > p_ahora then que := 'sin_alarma';
    else
      insert into app.turno_estado (turno_id, nombre, inicio, fin)
        select x.turno_id, x.nombre, x.inicio, x.fin from app.ocurrencias(greatest(a.desde, a.pausa_hasta, p_ahora - interval '2 days'), p_ahora + interval '1 day') x where x.exige and x.inicio <= p_ahora
        on conflict do nothing;
      select * into t from app.turno_estado where fin <= p_ahora and fin > greatest(a.desde, a.pausa_hasta) order by fin desc limit 1;
      if t.fin is not null and t.cubierto is null and p_ahora < t.fin + margen then d := t;
      else select * into d from app.turno_estado where inicio <= p_ahora and fin > p_ahora order by fin limit 1; end if;
      que := case when d.fin is null then 'sin_turno' else 'cuenta' end;
    end if;
    insert into app.cargas (cuando, por, cierre, al_dia, archivo, huella, turno_id, fin) values (p_ahora, p_por, f.cierre, que <> 'viejo', f.nombre, f.huella, d.turno_id, d.fin);
    if que = 'cuenta' and d.cubierto is null and app.van(d.turno_id, d.fin) >= a.archivos then
      update app.turno_estado set cubierto = p_ahora, por = p_por where turno_id = d.turno_id and fin = d.fin;
      -- Al día otra vez: cierra la alarma del turno anterior, que queda como incumplido.
      update app.turno_estado set cubierto = p_ahora, por = p_por, tarde = true
        where turno_id = t.turno_id and fin = t.fin and cubierto is null and fin <> d.fin and p_ahora >= fin + margen;
      falto := found;
      if falto and t.avisos > 0 then
        perform app.avisar(E'🟢 Al día: el turno ' || d.nombre || ' ya subió sus ' || a.archivos || E' archivos de potencias OTN\nSubió: ' || p_por || ', ' || app.hora(p_ahora)
          || E'\nEl turno ' || t.nombre || ' (' || app.hora(t.inicio) || ' a ' || app.hora(t.fin) || ') queda como incumplido.');
      end if;
    end if;
    lista := lista || jsonb_build_object('nombre', f.nombre, 'que', que, 'turno', d.nombre, 'van', app.van(d.turno_id, d.fin), 'de', a.archivos);
  end loop;
  return lista;
end $$;

create function public.ufi_turno_archivos(p_archivos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p app.perfiles := app.autorizado();
begin
  if p.rol <> 'admin' and not p.puede_subir then raise exception 'Tu usuario no puede subir potencias.' using errcode = '42501'; end if;
  if jsonb_typeof(p_archivos) is distinct from 'array' or jsonb_array_length(p_archivos) not between 1 and 50 then raise exception 'Archivos no válidos.' using errcode = '22023'; end if;
  return app.anotar(p.nombre, p_archivos);
end $$;

create or replace function app.revisar(p_ahora timestamptz default now()) returns void
language plpgsql set search_path = '' as $$
declare a app.alarma; t app.turno_estado; c app.cargas; v int;
begin
  select * into a from app.alarma for update;
  if a.activa and (a.pausa_hasta is null or a.pausa_hasta <= p_ahora) then
    insert into app.turno_estado (turno_id, nombre, inicio, fin)
      select o.turno_id, o.nombre, o.inicio, o.fin from app.ocurrencias(greatest(a.desde, a.pausa_hasta, p_ahora - interval '2 days'), p_ahora) o where o.exige
      on conflict do nothing;
    select * into t from app.turno_estado where fin <= p_ahora order by fin desc limit 1;
    if t.cubierto is null and t.fin > greatest(a.desde, a.pausa_hasta) and p_ahora >= t.fin + make_interval(mins => a.tolerancia)
       and (t.avisos = 0 or a.repetir > 0 and p_ahora >= t.ultimo_aviso + make_interval(mins => a.repetir) - interval '1 minute') then
      select * into c from app.cargas where fin is not null order by id desc limit 1;
      v := app.van(t.turno_id, t.fin);
      update app.turno_estado set avisos = avisos + 1, ultimo_aviso = p_ahora where turno_id = t.turno_id and fin = t.fin;
      perform app.avisar(case when t.avisos = 0 then '🔴 Turno sin completar: potencias OTN' else '🔴 Recordatorio: turno sin completar, potencias OTN' end
        || E'\nTurno: ' || t.nombre || ' (' || app.hora(t.inicio) || ' a ' || app.hora(t.fin) || ')'
        || E'\nArchivos: ' || v || ' de ' || a.archivos
        || E'\nÚltima carga: ' || coalesce(app.hora(c.cuando) || ' por ' || c.por, 'sin registro'));
    end if;
  end if;
  perform app.despachar();
  delete from app.envios where creado < p_ahora - interval '30 days';
  delete from app.turno_estado where fin < p_ahora - interval '1 year';
  delete from app.cargas where cuando < p_ahora - interval '1 year';
  delete from cron.job_run_details where end_time < now() - interval '3 days';
end $$;

create or replace function public.ufi_turno() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a app.alarma; t app.turno_estado; o record; n timestamptz := now(); m interval;
begin
  perform app.autorizado();
  select * into a from app.alarma;
  if not a.activa or a.pausa_hasta > n then return '{}'::jsonb; end if;
  m := make_interval(mins => a.tolerancia);
  select * into t from app.turno_estado where fin <= n and fin > greatest(a.desde, a.pausa_hasta) order by fin desc limit 1;
  if t.fin is not null and t.cubierto is null then
    return jsonb_build_object('estado', case when n >= t.fin + m then 'falta' else 'pronto' end, 'turno', t.nombre, 'fin', t.fin, 'limite', t.fin + m, 'van', app.van(t.turno_id, t.fin), 'de', a.archivos);
  end if;
  select x.*, e.cubierto into o from app.ocurrencias(n, n + interval '1 day') x left join app.turno_estado e on e.turno_id = x.turno_id and e.fin = x.fin
    where x.exige and x.inicio <= n order by x.fin limit 1;
  if found and o.cubierto is null and n >= o.fin - interval '1 hour' then
    return jsonb_build_object('estado', 'pronto', 'turno', o.nombre, 'fin', o.fin, 'limite', o.fin + m, 'van', app.van(o.turno_id, o.fin), 'de', a.archivos);
  end if;
  return '{}'::jsonb;
end $$;

create or replace function public.ufi_alarma_ver() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.admin();
  return (select jsonb_build_object('tolerancia', a.tolerancia, 'repetir', a.repetir, 'archivos', a.archivos, 'activa', a.activa, 'pausa_hasta', a.pausa_hasta, 'grupo', a.chat_nombre, 'bot', app.bot() is not null,
    'turnos', (select jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'inicio', to_char(t.inicio, 'HH24:MI'), 'fin', to_char(t.fin, 'HH24:MI'), 'exige', t.exige) order by t.id) from app.turnos t),
    'historial', (select coalesce(jsonb_agg(to_jsonb(e) || jsonb_build_object('archivos', (select coalesce(jsonb_agg(jsonb_build_object('nombre', c.archivo, 'por', c.por, 'cuando', c.cuando) order by c.id), '[]'::jsonb)
        from app.cargas c where c.turno_id = e.turno_id and c.fin = e.fin)) order by e.fin desc), '[]'::jsonb) from (select * from app.turno_estado order by fin desc limit 30) e),
    'envio', (select to_jsonb(e) - 'chat_id' - 'pedido' from app.envios e order by id desc limit 1)) from app.alarma a);
end $$;

create function public.ufi_alarma_archivos(p_archivos int) returns void
language plpgsql security definer set search_path = '' as $$
declare yo app.perfiles := app.admin(); antes int := (select archivos from app.alarma);
begin
  if p_archivos is distinct from antes then
    update app.alarma set archivos = p_archivos where id = 1;
    insert into app.registro (autor, accion, sobre) values (yo.usuario, 'Cambió los archivos por turno', antes || ' a ' || p_archivos);
  end if;
end $$;

-- otn_import ya no decide el turno: lo hace ufi_turno_archivos con cada archivo.
do $do$
begin
  execute regexp_replace(pg_get_functiondef('public.otn_import(text,jsonb,jsonb,boolean)'::regprocedure), '  if p_report then\s+turno := app\.cubrir.*?end if;\n', '');
end $do$;

revoke all on function app.van(int, timestamptz), app.anotar(text, jsonb, timestamptz), public.ufi_turno_archivos(jsonb), public.ufi_alarma_archivos(int) from public, anon, authenticated;
grant execute on function public.ufi_turno_archivos(jsonb), public.ufi_alarma_archivos(int) to authenticated;
