# UfiTools Web 4.2.7
Versión estática para GitHub Pages. Revisa los catálogos de brigadas, regiones, comandos y marca antes de publicar. Utiliza una cuenta y un origen dedicados y autorizados. El sitio puede ser público aunque el repositorio sea privado. No subas Excel, enlaces internos, historiales ni secretos.

1. Crea un repositorio UfiTools con una cuenta autorizada en https://github.com/new
2. Extrae el ZIP. Sube los cinco archivos HTML/JS y este README a la raíz de main. Comprueba que index.html está en la raíz.
3. Settings > Pages > Deploy from a branch > main > / (root) > Save. Abre la dirección que indica Visit site.
4. En Buscador de nodos, prueba Importar Excel con un XLSX estándar que contenga NODOS, HOSTNAME e IP entre las primeras 20 filas. Usa Firefox o Chrome actualizado. El lector admite archivos de hasta 30 MB y hojas XML estándar. El archivo se procesa en el navegador.
5. Para consultar la hoja privada directamente, en https://console.cloud.google.com/ selecciona un proyecto autorizado. Habilita Google Sheets API. En Google Auth Platform configura Branding y Audience. Si estás en pruebas añade las cuentas de prueba. En Data Access configura https://www.googleapis.com/auth/spreadsheets.readonly (permite leer todas las hojas accesibles de esa cuenta). En Clients crea una aplicación web. Añade como origen JavaScript autorizado https://TU-USUARIO.github.io sin la ruta /UfiTools/ ni barra final. Si usas dominio propio, usa su origen real. No uses secretos de cliente en la web.
6. En Buscador de nodos > Conectar hoja privada introduce el ID público de cliente OAuth, enlace o ID de Google Sheets y nombre exacto de la pestaña. Si lo omites se usa la primera. Pulsa Conectar y autoriza una cuenta con permiso de lectura. Si el navegador bloquea la primera ventana vuelve a pulsar. Google o tu administrador pueden exigir aprobación. La hoja debe ser nativa de Sheets. Se consulta A:ZZ y se conservan solo las tres columnas. No se publica la hoja.
7. La web intenta actualizar cada hora mientras esté abierta. Si el token ha vencido vuelve a conectar. El enlace y el token se mantienen solo en memoria. La casilla Recordar inventario guarda las filas en el navegador. Desconectar borra la copia local, no revoca permisos de Google.
8. Los historiales y datos son locales al origen y al perfil. Los anteriores de localhost no se trasladan automáticamente. Los nombres de supervisores se sustituyeron por etiquetas regionales. No uses equipos compartidos para datos de clientes. Para probar sin publicar, desde esta carpeta ejecuta python3 -m http.server 8000 --bind 127.0.0.1 y abre http://127.0.0.1:8000/ . Google requiere registrar también ese origen si lo pruebas localmente.

## Calculadora de cierre: regla de tiempos
Sigue la Calculadora Ticketing V4 (Excel). Total de la falla = Cliente + Otros + Ufinet. **No imputable = Cliente + Otros. Total imputable = Ufinet.** Son tiempos muertos (TM) los estados «Pendiente cliente» y «Suspendido».
Si hay tiempo no imputable, la razón es obligatoria. Además se bloquean los huecos, superposiciones y tramos fuera de la incidencia, que el Excel no detecta.
Los cuadros guardados el 01/01/2027 con una regla provisional aparecen como «Recalcular»; al editarlos y guardarlos se corrigen y el original queda como respaldo.
Pruebas: `node cierre-checks.cjs` (incluye casos recalculados en el propio Excel) y `node checks.cjs`.

## Potencia OTN
`otn.html` analiza informes XLS/XLSX de LSIOPCUR(dBm) 24-Hour: mapa, récord por puerto, pérdidas, comparativas, informe O&M y análisis de tendencias Neo Gear (pendiente Theil–Sen y caídas atípicas; exploratorio, no predice fallas). El repositorio no contiene mediciones ni el mapa de la red: se importan una vez desde un archivo JSON privado y quedan en IndexedDB del navegador. **No subas ese archivo ni los respaldos a este repositorio.** «Respaldar» descarga mapa e historial para otro equipo. También acepta los respaldos del panel anterior.
Lector de Excel: SheetJS (Apache 2.0), `xlsx-sheetjs.js`. Prueba: `node otn-checks.cjs`.

### Usuarios y permisos
`acceso.js` inicia sesión con Supabase Auth y `admin.html` gestiona las cuentas. Toda la página pide usuario y contraseña. Operador: usa todas las herramientas y ve Potencia OTN y sube informes si se le permite. Administrador: además crea cuentas, con código del celular obligatorio. Los permisos se comprueban en la base (`supabase/usuarios.sql`), no en la página; las cuentas las crea la función `supabase/functions/usuarios`. Los tickets y cierres siguen en el navegador de cada persona.

### Alarma por turno
`supabase/alarmas.sql` revisa cada 5 minutos (pg_cron) si el turno subió sus archivos (2 por defecto, distintos y recientes; `supabase/alarmas-archivos.sql`) y, pasada la tolerancia, avisa en la página y en un grupo de Telegram. Los horarios, la pausa y el grupo se cambian en Usuarios > Alarma por turno. La clave del bot se guarda en Vault como `telegram_bot_token`, **nunca en este repositorio**.

### Neo Gear
Analiza cada objeto al subir un informe (`otn.html`) y `supabase/neo.sql` guarda las alarmas abiertas y avisa por Telegram solo de lo nuevo o lo que empeora. Se activa en Usuarios > Alarma por turno > Avisar alarmas de Neo Gear. Las reglas están explicadas en la propia ventana.

### Equipo: rangos, datos internos, novedades y resumen
`supabase/equipo.sql`. Solo los administradores principales dan o quitan ese rango. Supervisores, zonas y brigadas se editan en Usuarios > Datos internos y **no van en este repositorio**. `novedades.html` recibe novedades, recomendaciones y alertas y las avisa por chat privado a los administradores que vincularon su Telegram; el resumen diario usa el mismo canal.

### Base compartida de Potencia OTN
Todos los usuarios ven el mismo mapa e historial, guardados en Supabase (`supabase/otn.sql`). Las tablas no se exponen y cada llamada exige una sesión. Los enlaces `#otn=…` anteriores están anulados.
