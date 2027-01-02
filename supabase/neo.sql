-- Alarmas preventivas de Neo Gear. Se aplica después de supabase/alarmas-archivos.sql.
-- El análisis lo hace otn.html al subir un informe; aquí se comprueba contra las lecturas, se recuerda lo ya avisado y se avisa.
alter table app.alarma add column preventivas boolean not null default false;
create table app.preventivas (
  objeto text primary key, tramo text not null, puerto text not null, nivel int not null check (nivel between 1 and 3), motivo text not null,
  cierre timestamp not null, desde timestamptz not null default now(), avisado int not null default 0, libre timestamp
);
alter table app.preventivas enable row level security;

create function app.neo(p_alertas jsonb, p_evaluados jsonb, p_ahora timestamptz default now()) returns jsonb
language plpgsql set search_path = '' as $$
declare local timestamp := p_ahora at time zone 'America/Guayaquil'; nuevas text[]; buenas text[]; total int; a app.alarma; n int := 0; m text;
begin
  select * into a from app.alarma for update;
  if coalesce((select max(end_time) from otn.readings), '-infinity') < local - interval '30 hours' then return jsonb_build_object('estado', 'viejo', 'abiertas', 0, 'avisadas', 0); end if;
  insert into app.preventivas as v (objeto, tramo, puerto, nivel, motivo, cierre)
    select distinct on (x.o) x.o, left(x.tramo, 90), left(x.puerto, 30), x.nivel, left(x.motivo, 220), x.cierre
    from jsonb_to_recordset(p_alertas) x(o text, tramo text, puerto text, nivel int, motivo text, cierre timestamp, cur numeric)
    where x.nivel between 1 and 3 and x.tramo is not null and x.puerto is not null and x.motivo is not null
      and exists (select 1 from otn.readings r where r.object = x.o and r.end_time = x.cierre and r.valid and r.v_cur = x.cur)
    order by x.o, x.nivel desc
    on conflict (objeto) do update set tramo = excluded.tramo, puerto = excluded.puerto, nivel = excluded.nivel, motivo = excluded.motivo, cierre = excluded.cierre, libre = null
      where excluded.cierre >= v.cierre;
  -- Una alarma se cierra con dos cierres distintos sin problema, para no abrir y cerrar en el borde del umbral.
  with sin as (
    select e.o, e.c from jsonb_to_recordset(p_evaluados) e(o text, c timestamp)
    where not exists (select 1 from jsonb_to_recordset(p_alertas) x(o text) where x.o = e.o)
      and exists (select 1 from otn.readings r where r.object = e.o and r.end_time = e.c and r.valid)
  ), cerradas as (
    delete from app.preventivas v using sin where v.objeto = sin.o and v.libre is not null and sin.c > v.libre returning v.tramo, v.puerto, v.avisado
  ) select array_agg('🟢 ' || tramo || ' · ' || puerto order by tramo) filter (where avisado > 0) into buenas from cerradas;
  update app.preventivas v set libre = e.c from jsonb_to_recordset(p_evaluados) e(o text, c timestamp)
    where v.objeto = e.o and v.libre is null and e.c > v.cierre and not exists (select 1 from jsonb_to_recordset(p_alertas) x(o text) where x.o = e.o);
  select count(*) into total from app.preventivas;
  if a.preventivas and a.chat_id is not null and (a.pausa_hasta is null or a.pausa_hasta <= p_ahora) then
    select array_agg(case nivel when 3 then '🔴 ' when 2 then '🟠 ' else '🟡 ' end || tramo || ' · ' || puerto || E'\n' || motivo order by nivel desc, tramo) into nuevas
      from app.preventivas where nivel > avisado and libre is null;
    n := coalesce(array_length(nuevas, 1), 0);
    if n > 0 or buenas is not null then
      m := concat_ws(E'\n\n',
        case when n > 0 then '📉 Neo Gear: ' || n || case when n = 1 then ' alarma nueva o que empeoró' else ' alarmas nuevas o que empeoraron' end end,
        array_to_string(nuevas[1:10], E'\n\n'), case when n > 10 then 'Y ' || n - 10 || ' más en UfiTools.' end,
        case when buenas is not null then E'Normalizados:\n' || array_to_string(buenas[1:10], E'\n') || case when array_length(buenas, 1) > 10 then E'\nY ' || array_length(buenas, 1) - 10 || ' más.' else '' end end);
      perform app.avisar(left(m, 3900)); -- Telegram admite 4096
      update app.preventivas set avisado = nivel where nivel > avisado and libre is null;
    end if;
  end if;
  return jsonb_build_object('estado', 'ok', 'abiertas', total, 'avisadas', n);
end $$;

create function public.ufi_neo_alertas(p_alertas jsonb, p_evaluados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p app.perfiles := app.autorizado();
begin
  if p.rol <> 'admin' and not p.puede_subir then raise exception 'Tu usuario no puede subir potencias.' using errcode = '42501'; end if;
  if jsonb_typeof(p_alertas) is distinct from 'array' or jsonb_typeof(p_evaluados) is distinct from 'array' or jsonb_array_length(p_alertas) > 2000 or jsonb_array_length(p_evaluados) > 5000 then
    raise exception 'Análisis no válido.' using errcode = '22023'; end if;
  return app.neo(p_alertas, p_evaluados);
end $$;
create function public.ufi_neo_config(p_activo boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare yo app.perfiles := app.admin();
begin
  if (select preventivas from app.alarma) is distinct from p_activo then
    update app.alarma set preventivas = coalesce(p_activo, false) where id = 1;
    insert into app.registro (autor, accion, sobre) values (yo.usuario, 'Alarmas preventivas por Telegram', case when p_activo then 'activadas' else 'desactivadas' end);
  end if;
end $$;
do $do$
declare d text := pg_get_functiondef('public.ufi_alarma_ver()'::regprocedure); n text := replace(d, '''activa'', a.activa,', '''activa'', a.activa, ''preventivas'', a.preventivas,');
begin
  if n = d then raise exception 'ufi_alarma_ver cambió'; end if;
  execute n;
end $do$;

revoke all on app.preventivas from public, anon, authenticated;
revoke all on function app.neo(jsonb, jsonb, timestamptz), public.ufi_neo_alertas(jsonb, jsonb), public.ufi_neo_config(boolean) from public, anon, authenticated;
grant execute on function public.ufi_neo_alertas(jsonb, jsonb), public.ufi_neo_config(boolean) to authenticated;
