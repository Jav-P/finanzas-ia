// Maneja la app de Android (en emulador o celular por USB) por comandos, sin
// depender de toques por coordenadas. Habla con el WebView por el depurador
// de Chrome. La app debe ser el APK de depuracion y estar abierta.
//
// Uso:  node scripts/android-cdp.cjs <comando> [args]
//   ruta                       muestra la ruta actual
//   ir <ruta>                  navega dentro de la app (ej. ir /pagos)
//   llenar <selector> <texto>  escribe en un campo (Angular lo detecta)
//   click <selector>           hace clic
//   texto [selector]           lee el texto visible (por defecto toda la pagina)
//   js "<expresion>"           ejecuta JavaScript en la app
//   captura <archivo.png>      guarda una captura de pantalla del WebView
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ADB = path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe');
const PAQUETE = 'com.finanzasenpareja.app';
const PUERTO = 9333;

function adb(...args) {
  return execFileSync(ADB, args, { encoding: 'utf8' }).trim();
}

async function conectar() {
  const pid = adb('shell', 'pidof', PAQUETE);
  if (!pid) throw new Error('La app no esta abierta. Abrela primero.');
  adb('forward', `tcp:${PUERTO}`, `localabstract:webview_devtools_remote_${pid}`);
  const paginas = await (await fetch(`http://127.0.0.1:${PUERTO}/json`)).json();
  const pagina = paginas.find((p) => p.type === 'page');
  if (!pagina) throw new Error('No hay una pagina de la app disponible.');
  const ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  let n = 0;
  const pendientes = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (pendientes.has(d.id)) pendientes.get(d.id)(d);
  };
  const llamar = (method, params = {}) =>
    new Promise((ok) => {
      const id = ++n;
      pendientes.set(id, ok);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluar = async (expression) => {
    const r = await llamar('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'Error en la app');
    return r.result.result.value;
  };
  return { llamar, evaluar, cerrar: () => { ws.close(); adb('forward', '--remove', `tcp:${PUERTO}`); } };
}

const q = (s) => JSON.stringify(s);

async function main() {
  const [cmd, ...a] = process.argv.slice(2);
  if (!cmd) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 14).join('\n')); return; }
  const app = await conectar();
  try {
    switch (cmd) {
      case 'ruta': console.log(await app.evaluar('location.pathname + location.search')); break;
      case 'ir':
        await app.evaluar(`history.pushState({}, '', ${q(a[0])}); dispatchEvent(new PopStateEvent('popstate')); location.pathname`);
        break;
      case 'llenar':
        console.log(await app.evaluar(`(() => { const e = document.querySelector(${q(a[0])}); if (!e) return 'no encontrado'; e.focus(); e.value = ${q(a.slice(1).join(' '))}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; })()`));
        break;
      case 'click':
        console.log(await app.evaluar(`(() => { const e = document.querySelector(${q(a[0])}); if (!e) return 'no encontrado'; e.click(); return 'ok'; })()`));
        break;
      case 'texto':
        console.log(await app.evaluar(`(document.querySelector(${q(a[0] || 'body')}) || document.body).innerText`));
        break;
      case 'js': console.log(JSON.stringify(await app.evaluar(a.join(' ')))); break;
      case 'captura': {
        const r = await app.llamar('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(a[0] || 'captura.png', Buffer.from(r.result.data, 'base64'));
        console.log('guardada', a[0] || 'captura.png');
        break;
      }
      default: console.log('Comando desconocido:', cmd);
    }
  } finally {
    app.cerrar();
  }
}
main().catch((e) => { console.error('Error:', e.message); process.exit(1); });
