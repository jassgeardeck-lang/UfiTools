// Crea cuentas y restablece contraseñas. Solo para la administradora: cada llamada se comprueba en la base
// con su propia sesión (perfil admin, activo y con el código del celular) antes de usar la clave del servidor.
const ORIGENES = ['https://jassgeardeck-lang.github.io']
const env = (k: string) => Deno.env.get(k) ?? ''
const URL_BASE = env('SUPABASE_URL')
const lee = (k: string) => { try { return JSON.parse(env(k)).default as string } catch { return '' } }
const SECRETA = lee('SUPABASE_SECRET_KEYS') || env('SUPABASE_SERVICE_ROLE_KEY')
const PUBLICA = lee('SUPABASE_PUBLISHABLE_KEYS') || env('SUPABASE_ANON_KEY')
export const DOMINIO = 'usuarios.ufitools.invalid'

class Aviso extends Error { estado: number; constructor(m: string, estado = 400) { super(m); this.estado = estado } }

async function rpc(nombre: string, sesion: string, datos: unknown) {
  const r = await fetch(`${URL_BASE}/rest/v1/rpc/${nombre}`, { method: 'POST', headers: { apikey: PUBLICA, Authorization: sesion, 'Content-Type': 'application/json' }, body: JSON.stringify(datos) })
  const v = await r.json().catch(() => null)
  if (!r.ok) throw new Aviso(v?.code === '23505' ? 'Ese usuario ya existe.' : v?.code === '23514' ? 'Revisa el usuario y el nombre.' : v?.message || 'La base no respondió.', r.status === 401 ? 401 : 403)
  return v
}
async function cuentas(metodo: string, ruta: string, datos?: unknown) {
  const h: Record<string, string> = { apikey: SECRETA, 'Content-Type': 'application/json' }
  if (!SECRETA.startsWith('sb_secret_')) h.Authorization = `Bearer ${SECRETA}`
  const r = await fetch(`${URL_BASE}/auth/v1/admin/users${ruta}`, { method: metodo, headers: h, body: datos ? JSON.stringify(datos) : undefined })
  const v = await r.json().catch(() => null)
  if (!r.ok) throw new Aviso(v?.error_code === 'email_exists' ? 'Ese usuario ya existe.' : 'No se pudo guardar la cuenta.', r.status === 422 ? 409 : 502)
  return v
}
// 16 caracteres sin letras que se confundan (0/O, 1/l/I): unos 92 bits.
function temporal() {
  const abc = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''
  while (s.length < 16) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 224 && s.length < 16) s += abc[b % 56]
  return s.replace(/(.{4})(?=.)/g, '$1-')
}

export async function atender(req: Request): Promise<Response> {
  const origen = req.headers.get('Origin') ?? '', cors: Record<string, string> = { Vary: 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }
  if (ORIGENES.includes(origen)) { cors['Access-Control-Allow-Origin'] = origen; cors['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type'; cors['Access-Control-Allow-Methods'] = 'POST' }
  const di = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: cors })
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  try {
    if (req.method !== 'POST') throw new Aviso('Método no permitido.', 405)
    const sesion = req.headers.get('Authorization') ?? ''
    if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(sesion)) throw new Aviso('Inicia sesión.', 401)
    const d = await req.json().catch(() => ({})), clave = temporal()
    if (d.accion === 'crear') {
      const usuario = String(d.usuario ?? '').trim().toLowerCase(), nombre = String(d.nombre ?? '').trim()
      if (!/^[a-z0-9][a-z0-9._-]{2,30}$/.test(usuario)) throw new Aviso('Usuario: de 3 a 31 letras minúsculas, números, punto o guion.')
      if (nombre.length < 2 || nombre.length > 60) throw new Aviso('Escribe el nombre completo.')
      await rpc('ufi_admin_puede', sesion, {})
      const u = await cuentas('POST', '', { email: `${usuario}@${DOMINIO}`, password: clave, email_confirm: true })
      try { await rpc('ufi_admin_alta', sesion, { p_id: u.id, p_usuario: usuario, p_nombre: nombre, p_subir: d.puede_subir === true }) }
      catch (e) { await cuentas('DELETE', `/${u.id}`).catch(() => {}); throw e }
      return di({ usuario, clave })
    }
    if (d.accion === 'clave') {
      if (!/^[0-9a-f-]{36}$/.test(d.id ?? '')) throw new Aviso('Usuario no válido.')
      await rpc('ufi_admin_puede', sesion, { p_id: d.id })
      await cuentas('PUT', `/${d.id}`, { password: clave })
      await rpc('ufi_admin_clave', sesion, { p_id: d.id })
      return di({ clave })
    }
    throw new Aviso('Acción no válida.')
  } catch (e) {
    return e instanceof Aviso ? di({ message: e.message }, e.estado) : di({ message: 'Error interno.' }, 500)
  }
}
Deno.serve(atender)
