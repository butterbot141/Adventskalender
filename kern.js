/* Gemeinsamer Kern: Verschlüsselung (AES-256-GCM, Schlüssel per PBKDF2), Speicher, kleine Helfer.
   Jede verschlüsselte Datei: 12 Byte IV + Chiffrat. */

const LS_SCHLUESSEL = 'kalender-schluessel-v1';
const LS_GEOEFFNET = 'kalender-geoeffnet-v1';
const LS_ADMIN = 'kalender-admin-v1';   // auf Geräten, auf denen die Admin-Seite entsperrt wurde
const LS_DRUCK = 'kalender-druck-v1';
const ITERATIONEN = 310000;

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const absatz = (s) => esc(s).replace(/\n/g, '<br>');
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function b64(buf) {
  const b = new Uint8Array(buf); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
const params = new URLSearchParams(location.search);

const lager = {
  get(k) { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; } },
  set(k, v, dauerhaft = true) { try { (dauerhaft ? localStorage : sessionStorage).setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch {} },
};

const krypto = {
  async ausPasswort(pw, salt, iter = ITERATIONEN) {
    const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
      basis, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  },
  async ausRoh(roh) { return crypto.subtle.importKey('raw', roh, 'AES-GCM', true, ['encrypt', 'decrypt']); },
  async roh(key) { return new Uint8Array(await crypto.subtle.exportKey('raw', key)); },
  async ver(key, daten) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, daten));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12); return out;
  },
  async ent(key, bin) {
    const b = new Uint8Array(bin);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)));
  },
  async kurz(text) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return [...h.slice(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('');
  },
};
const PRUEFTEXT = 'kalender-ok';
const jsonBytes = (o) => new TextEncoder().encode(JSON.stringify(o));
const bytesJson = (b) => JSON.parse(new TextDecoder().decode(b));
