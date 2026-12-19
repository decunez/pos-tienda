import fs from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';

const [, , nombre, usuario, correo, password] = process.argv;
if (!nombre || !usuario || !correo || !password) {
  console.error(
    'Uso: node scripts/generar-admin-sql.mjs "Nombre" "usuario" "correo@dominio.com" "TuClave"'
  );
  process.exit(1);
}

const envText = fs.readFileSync('.dev.vars', 'utf8');
const match = envText.match(/^PASSWORD_PEPPER\s*=\s*"?([^"\r\n]+)"?/m);
if (!match) {
  console.error('No se encontró PASSWORD_PEPPER en .dev.vars');
  process.exit(1);
}

const pepper = match[1];
const iterations = 25000;
const encoder = new TextEncoder();
const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const esc = (s) => s.replace(/'/g, "''");

const salt = crypto.getRandomValues(new Uint8Array(16));
const keyMaterial = await crypto.subtle.importKey(
  'raw',
  encoder.encode(`${password}:${pepper}`),
  'PBKDF2',
  false,
  ['deriveBits']
);
const bits = await crypto.subtle.deriveBits(
  { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
  keyMaterial,
  256
);

const saltHex = toHex(salt);
const hashStr = `pbkdf2$${iterations}$${toHex(bits)}`;

console.log(`USE pos_tienda;
INSERT INTO usuarios (nombre, usuario, correo, password_hash, password_salt, rol_codigo, activo)
VALUES (
  '${esc(nombre)}',
  '${esc(usuario.toLowerCase())}',
  '${esc(correo.toLowerCase())}',
  '${hashStr}',
  '${saltHex}',
  'admin',
  1
);`);