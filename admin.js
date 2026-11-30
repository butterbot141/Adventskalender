/* Admin: Kalender-Pakete im Browser verschlüsseln und ins GitHub-Repository hochladen.
   Nichts verlässt den Rechner unverschlüsselt. Passwort und Token werden nirgends hochgeladen. */

const LS_GH = 'kalender-admin-github-v1';
const ADMIN = { key: null, info: null, sammlung: null, paket: null };

/* ---------- GitHub ---------- */
const gh = {
  repo: '', token: '', branch: 'main',
  async api(pfad, opt = {}) {
    const r = await fetch(`https://api.github.com/repos/${this.repo}${pfad}`, {
      cache: 'no-store', // GitHub-Antworten nie aus dem Browser-Cache – sonst veralteter Stand (Fehler 422)
      ...opt,
      headers: {
        Authorization: `Bearer ${this.token}`, Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}), ...(opt.headers || {}),
      },
    });
    if (!r.ok) {
      let m = ''; try { m = (await r.json()).message; } catch {}
      const e = new Error(`GitHub ${r.status}: ${m || r.statusText}`); e.status = r.status; throw e;
    }
    return r.status === 204 ? null : r;
  },
  async verbinden() {
    const info = await (await this.api('')).json();
    this.branch = info.default_branch || 'main';
    if (!info.permissions?.push) throw new Error('Der Token darf in dieses Repository nicht schreiben (Contents: Read and write nötig).');
    return info;
  },
  async lies(pfad) { // → Uint8Array oder null
    try {
      const r = await this.api(`/contents/${pfad}?ref=${this.branch}&t=${Date.now()}`, { headers: { Accept: 'application/vnd.github.raw' } });
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) { if (e.status === 404) return null; throw e; }
  },
  async baum() {
    const ref = await (await this.api(`/git/ref/heads/${this.branch}`)).json();
    const commit = await (await this.api(`/git/commits/${ref.object.sha}`)).json();
    const tree = await (await this.api(`/git/trees/${commit.tree.sha}?recursive=1`)).json();
    return { commitSha: ref.object.sha, treeSha: commit.tree.sha, pfade: tree.tree.filter((x) => x.type === 'blob').map((x) => x.path) };
  },
  async commit(dateien, loeschen, nachricht, melde) {
    const eintraege = [];
    let n = 0;
    const warteschlange = [...dateien];
    const arbeiter = async () => {
      while (warteschlange.length) {
        const d = warteschlange.shift();
        const blob = await (await this.api('/git/blobs', { method: 'POST', body: JSON.stringify({ content: b64(d.bytes), encoding: 'base64' }) })).json();
        eintraege.push({ path: d.pfad, mode: '100644', type: 'blob', sha: blob.sha });
        melde?.(`Hochladen … ${++n}/${dateien.length}`);
      }
    };
    await Promise.all([arbeiter(), arbeiter(), arbeiter(), arbeiter()]);
    for (const p of loeschen) eintraege.push({ path: p, mode: '100644', type: 'blob', sha: null });
    // Hat sich der Stand in der Zwischenzeit geändert (z. B. gerade erst entfernt), einfach neu aufsetzen
    for (let versuch = 1; ; versuch++) {
      const { commitSha, treeSha, pfade } = await this.baum();
      const vorhanden = new Set(pfade);
      const baum = eintraege.filter((e) => e.sha !== null || vorhanden.has(e.path));
      try {
        const tree = await (await this.api('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: treeSha, tree: baum }) })).json();
        const c = await (await this.api('/git/commits', { method: 'POST', body: JSON.stringify({ message: nachricht, tree: tree.sha, parents: [commitSha] }) })).json();
        await this.api(`/git/refs/heads/${this.branch}`, { method: 'PATCH', body: JSON.stringify({ sha: c.sha }) });
        return c.sha;
      } catch (e) {
        if ((e.status === 422 || e.status === 409) && versuch < 4) { melde?.('Stand hat sich geändert – neuer Versuch …'); await new Promise((r) => setTimeout(r, 1500 * versuch)); continue; }
        throw e;
      }
    }
  },
};

/* Lesen/Schreiben – mit Token über GitHub, sonst von der Website (Lesen) bzw. als ZIP (Schreiben) */
const OHNE_GH = { ausgabe: new Map() };
const verbunden = () => !!gh.token;
async function liesDatei(pfad) {
  if (OHNE_GH.ausgabe.has(pfad)) return OHNE_GH.ausgabe.get(pfad);
  if (verbunden()) return gh.lies(pfad);
  const r = await fetch(pfad, { cache: 'no-cache' });
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}
async function schreibe(dateien, loeschen, nachricht) {
  if (verbunden()) {
    await gh.commit(dateien, loeschen, nachricht, status);
    return 'github';
  }
  const zip = new JSZip();
  for (const d of dateien) zip.file(d.pfad, d.bytes);
  if (loeschen.length) zip.file('BITTE-LOESCHEN.txt', 'Diese Dateien im Repository löschen:\n' + loeschen.join('\n'));
  herunterladen(await zip.generateAsync({ type: 'blob' }), 'daten-hochladen.zip');
  return 'zip';
}

/* ---------- Hilfen ---------- */
function status(text, art = '') { const el = $('#status'); el.textContent = text; el.className = 'status ' + art; }
function herunterladen(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
const endung = (p) => (p.split('.').pop() || '').toLowerCase();
const normPfad = (p) => p.replace(/\\/g, '/').replace(/^\.\//, '');

function bildVerweise(inhalt) {
  const liste = [];
  const nimm = (o) => { if (o?.bild) liste.push(o); };
  nimm(inhalt.titelbild);
  for (const t of inhalt.tage || []) {
    nimm(t.titelbild); nimm(t.foto);
    for (const b of t.bloecke || []) if (b.typ === 'bild') (b.bilder || []).forEach(nimm);
  }
  return liste;
}

async function verkleinere(bytes, typ) {
  // große Fotos (z. B. vom Handy) auf max. 2000 px / JPEG verkleinern
  if (bytes.length < 900_000 || !/jpeg|png|webp/.test(typ)) return { bytes, typ };
  try {
    const bmp = await createImageBitmap(new Blob([bytes], { type: typ }));
    const f = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
    const neu = new Uint8Array(await blob.arrayBuffer());
    return neu.length < bytes.length ? { bytes: neu, typ: 'image/jpeg' } : { bytes, typ };
  } catch { return { bytes, typ }; }
}

/* ---------- Schritt 1: Verbindung ---------- */
function vorbelegen() {
  const gespeichert = JSON.parse(lager.get(LS_GH) || 'null');
  const ausAdresse = location.hostname.endsWith('.github.io')
    ? `${location.hostname.split('.')[0]}/${location.pathname.split('/').filter(Boolean)[0] || ''}` : '';
  $('#repo').value = gespeichert?.repo || ausAdresse;
  if (gespeichert?.token) { $('#token').value = gespeichert.token; $('#token-merken').checked = true; }
}

async function verbindeGitHub(ev) {
  ev?.preventDefault();
  gh.repo = $('#repo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
  gh.token = $('#token').value.trim();
  if (!gh.token) { gh.token = ''; status('Ohne Token: Änderungen werden als ZIP heruntergeladen.', ''); return ladeZustand(); }
  try {
    status('Verbinde mit GitHub …');
    const info = await gh.verbinden();
    if ($('#token-merken').checked) lager.set(LS_GH, JSON.stringify({ repo: gh.repo, token: gh.token }));
    else lager.set(LS_GH, JSON.stringify({ repo: gh.repo }));
    $('#verbindung-ok').textContent = `✓ verbunden mit ${info.full_name} (${gh.branch})`;
    status('');
    await ladeZustand();
  } catch (e) { gh.token = ''; status(e.message, 'fehler'); }
}

async function ladeZustand() {
  const roh = await liesDatei('daten/schluessel.json');
  ADMIN.info = roh ? bytesJson(roh) : null;
  ADMIN.key = null; ADMIN.sammlung = null;
  $('#schritt-passwort').hidden = false;
  $('#pw-neu').hidden = !!ADMIN.info;
  $('#pw-alt').hidden = !ADMIN.info;
  $('#schritt-kalender').hidden = true;
  (ADMIN.info ? $('#pw') : $('#pw1')).focus();
}

/* ---------- Schritt 2: Passwort ---------- */
async function entsperre(ev) {
  ev?.preventDefault();
  try {
    if (ADMIN.info) {
      status('Prüfe Passwort …');
      const key = await krypto.ausPasswort($('#pw').value, unb64(ADMIN.info.salt), ADMIN.info.iterationen);
      try { await krypto.ent(key, unb64(ADMIN.info.pruefung)); } catch { throw new Error('Das Passwort passt nicht zu dieser Website.'); }
      ADMIN.key = key;
      ADMIN.sammlung = bytesJson(await krypto.ent(key, await liesDatei('daten/sammlung.bin')));
    } else {
      const p1 = $('#pw1').value, p2 = $('#pw2').value;
      if (p1.length < 6) throw new Error('Bitte mindestens 6 Zeichen.');
      if (p1 !== p2) throw new Error('Die beiden Passwörter sind unterschiedlich.');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      ADMIN.key = await krypto.ausPasswort(p1, salt);
      ADMIN.info = { salt: b64(salt), iterationen: ITERATIONEN, pruefung: b64(await krypto.ver(ADMIN.key, new TextEncoder().encode(PRUEFTEXT))), neu: true };
      ADMIN.sammlung = { titel: $('#seitentitel').value.trim() || 'Adventskalender', untertitel: '', kalender: [] };
    }
    lager.set(LS_SCHLUESSEL, b64(await krypto.roh(ADMIN.key))); // dieses Gerät gleich angemeldet
    lager.set(LS_ADMIN, '1'); // Admin sieht auf der Website auch die Übersicht aller Kalender
    status('');
    zeigeKalender();
  } catch (e) { status(e.message, 'fehler'); }
}

/* ---------- Schritt 3: Kalender ---------- */
function zeigeKalender() {
  $('#schritt-kalender').hidden = false;
  $('#seitentitel-aktuell').value = ADMIN.sammlung.titel || '';
  const liste = ADMIN.sammlung.kalender;
  $('#kalenderliste').innerHTML = liste.length ? liste.map((k) => `
    <li><span><strong>${esc(k.titel)}</strong> <small>${esc(k.jahr || '')} · ${esc(k.id)}</small></span>
      <span class="knoepfe"><button data-sichern="${esc(k.id)}">Als Paket sichern</button>
      <button class="gefahr" data-entfernen="${esc(k.id)}">Entfernen</button></span></li>`).join('')
    : '<li class="leer">Noch keine Kalender – lade unten den ersten hoch.</li>';
}

async function paketWaehlen(dateien) {
  ADMIN.paket = null;
  $('#vorschau').innerHTML = '';
  $('#hochladen').disabled = true;
  try {
    const map = new Map(); // pfad → () => Promise<Uint8Array>
    if (dateien.length === 1 && /\.zip$/i.test(dateien[0].name)) {
      const zip = await JSZip.loadAsync(dateien[0]);
      zip.forEach((p, f) => { if (!f.dir && !p.startsWith('__MACOSX')) map.set(normPfad(p), () => f.async('uint8array')); });
    } else {
      for (const f of dateien) map.set(normPfad(f.webkitRelativePath || f.name), async () => new Uint8Array(await f.arrayBuffer()));
    }
    const inhaltPfad = [...map.keys()].filter((p) => p.endsWith('inhalt.json')).sort((a, b) => a.length - b.length)[0];
    if (!inhaltPfad) throw new Error('Im Paket fehlt die Datei inhalt.json.');
    const basis = inhaltPfad.slice(0, -'inhalt.json'.length);
    let inhalt;
    try { inhalt = bytesJson(await map.get(inhaltPfad)()); }
    catch (e) { throw new Error('inhalt.json ist kein gültiges JSON: ' + e.message); }
    if (!Array.isArray(inhalt.tage)) throw new Error('inhalt.json enthält keine "tage".');
    inhalt.id = String(inhalt.id || basis.split('/').filter(Boolean).pop() || inhalt.titel || 'kalender')
      .toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const verweise = bildVerweise(inhalt);
    const fehlen = verweise.filter((v) => !map.has(normPfad(basis + v.bild)) && !v.url).map((v) => v.bild);
    const ausNetz = verweise.filter((v) => !map.has(normPfad(basis + v.bild)) && v.url).length;
    ADMIN.paket = { inhalt, map, basis, verweise };
    const ersetzt = ADMIN.sammlung.kalender.some((k) => k.id === inhalt.id);
    $('#vorschau').innerHTML = `
      <p><strong>${esc(inhalt.titel || '(ohne Titel)')}</strong> · ${esc(inhalt.jahr || '')} · ${inhalt.tage.length} Tage · ${verweise.length - fehlen.length}/${verweise.length} Bilder</p>
      ${ersetzt ? `<p class="warn">Ein Kalender mit der Kennung „${esc(inhalt.id)}“ ist schon online – er wird ersetzt.</p>` : ''}
      ${ausNetz ? `<p>${ausNetz} Bilder werden beim Hochladen aus dem Internet geladen.</p>` : ''}
      ${fehlen.length ? `<p class="warn">Diese Bilder fehlen im Paket: ${fehlen.map(esc).join(', ')}</p>` : ''}`;
    $('#hochladen').disabled = false;
  } catch (e) { status(e.message, 'fehler'); }
}

async function kalenderOrdner(id) { return `daten/${await krypto.kurz('k:' + id)}`; }

async function hochladen() {
  const { inhalt, map, basis, verweise } = ADMIN.paket;
  const knopf = $('#hochladen'); knopf.disabled = true;
  try {
    const ordner = await kalenderOrdner(inhalt.id);
    const rel = ordner.slice('daten/'.length);
    const dateien = [];
    const fertig = new Map();
    let i = 0;
    for (const v of verweise) {
      status(`Verschlüssele Bilder … ${++i}/${verweise.length}`);
      const quelle = normPfad(basis + v.bild);
      if (!map.has(quelle) && v.url) {
        // Bild liegt nicht im Paket, aber online: jetzt laden (im Browser)
        try {
          const r = await fetch(v.url);
          if (!r.ok) throw new Error(r.status);
          const buf = new Uint8Array(await r.arrayBuffer());
          map.set(quelle, async () => buf);
        } catch (e) { status(`Bild konnte nicht geladen werden: ${v.bild}`, 'fehler'); }
      }
      if (!map.has(quelle)) { v.datei = null; continue; }
      if (!fertig.has(quelle)) {
        let typ = MIME[endung(quelle)] || 'application/octet-stream';
        let bytes = await map.get(quelle)();
        ({ bytes, typ } = await verkleinere(bytes, typ));
        const name = (await krypto.kurz(inhalt.id + '/' + v.bild)) + '.bin';
        dateien.push({ pfad: `${ordner}/${name}`, bytes: await krypto.ver(ADMIN.key, bytes) });
        fertig.set(quelle, { datei: `${rel}/${name}`, typ });
      }
      Object.assign(v, fertig.get(quelle));
      delete v.url;
    }
    status('Verschlüssele Texte …');
    dateien.push({ pfad: `${ordner}/inhalt.bin`, bytes: await krypto.ver(ADMIN.key, jsonBytes(inhalt)) });

    // alte Dateien dieses Kalenders entfernen, die nicht mehr gebraucht werden
    let loeschen = [];
    if (verbunden()) {
      const neu = new Set(dateien.map((d) => d.pfad));
      loeschen = (await gh.baum()).pfade.filter((p) => p.startsWith(ordner + '/') && !neu.has(p));
    }
    const tb = inhalt.titelbild?.datei ? inhalt.titelbild : inhalt.tage[0]?.titelbild;
    const eintrag = { id: inhalt.id, titel: inhalt.titel, untertitel: inhalt.untertitel || '', jahr: inhalt.jahr || '',
      datei: `${rel}/inhalt.bin`, vorschau: tb?.datei ? { datei: tb.datei, typ: tb.typ } : null };
    const s = ADMIN.sammlung;
    s.kalender = [...s.kalender.filter((k) => k.id !== inhalt.id), eintrag]
      .sort((a, b) => String(b.jahr).localeCompare(String(a.jahr)) || a.titel.localeCompare(b.titel));
    dateien.push(...await sammlungsDateien());
    const weg = await schreibe(dateien, loeschen, `Kalender „${inhalt.titel}“ hochgeladen`);
    fertigMeldung(weg);
    zeigeKalender();
  } catch (e) { status(e.message, 'fehler'); }
  knopf.disabled = false;
}

async function sammlungsDateien() {
  const out = [{ pfad: 'daten/sammlung.bin', bytes: await krypto.ver(ADMIN.key, jsonBytes(ADMIN.sammlung)) }];
  if (ADMIN.info.neu) {
    const { neu, ...info } = ADMIN.info;
    out.push({ pfad: 'daten/schluessel.json', bytes: jsonBytes(info) });
  }
  return out;
}
function fertigMeldung(weg) {
  if (weg === 'github') {
    ADMIN.info.neu = false;
    status('✓ Gespeichert! GitHub braucht etwa 1–2 Minuten, dann ist alles online. Falls du danach noch den alten Stand siehst: Seite neu laden.', 'ok');
  } else {
    status('✓ ZIP heruntergeladen. Entpacken und den Ordner „daten“ auf GitHub über „Add file → Upload files“ hochladen.', 'ok');
  }
}

async function entfernen(id) {
  const k = ADMIN.sammlung.kalender.find((x) => x.id === id);
  if (!confirm(`„${k.titel}“ wirklich von der Website entfernen?\n\nTipp: Vorher „Als Paket sichern“.`)) return;
  try {
    status('Entferne …');
    const ordner = await kalenderOrdner(id);
    ADMIN.sammlung.kalender = ADMIN.sammlung.kalender.filter((x) => x.id !== id);
    const loeschen = verbunden() ? (await gh.baum()).pfade.filter((p) => p.startsWith(ordner + '/')) : [ordner + '/ (ganzer Ordner)'];
    fertigMeldung(await schreibe(await sammlungsDateien(), loeschen, `Kalender „${k.titel}“ entfernt`));
    zeigeKalender();
  } catch (e) { status(e.message, 'fehler'); }
}

async function sichern(id) {
  // entschlüsselt einen Kalender wieder zu einem bearbeitbaren Paket (inhalt.json + bilder/)
  try {
    const k = ADMIN.sammlung.kalender.find((x) => x.id === id);
    status('Entschlüssele …');
    const inhalt = bytesJson(await krypto.ent(ADMIN.key, await liesDatei('daten/' + k.datei)));
    const zip = new JSZip();
    const ordner = zip.folder(id);
    const erledigt = new Set();
    for (const v of bildVerweise(inhalt)) {
      if (v.datei && !erledigt.has(v.bild)) {
        erledigt.add(v.bild);
        const roh = await liesDatei('daten/' + v.datei);
        if (roh) ordner.file(v.bild, await krypto.ent(ADMIN.key, roh));
      }
      delete v.datei; delete v.typ;
    }
    ordner.file('inhalt.json', JSON.stringify(inhalt, null, 2));
    herunterladen(await zip.generateAsync({ type: 'blob' }), `${id}.zip`);
    status('✓ Paket gespeichert.', 'ok');
  } catch (e) { status(e.message, 'fehler'); }
}

async function seitentitelSpeichern() {
  try {
    ADMIN.sammlung.titel = $('#seitentitel-aktuell').value.trim() || 'Adventskalender';
    status('Speichere …');
    fertigMeldung(await schreibe(await sammlungsDateien(), [], 'Titel der Startseite geändert'));
  } catch (e) { status(e.message, 'fehler'); }
}

async function passwortAendern() {
  const p1 = $('#pw-neu1').value, p2 = $('#pw-neu2').value;
  if (p1.length < 6) return status('Bitte mindestens 6 Zeichen.', 'fehler');
  if (p1 !== p2) return status('Die beiden Passwörter sind unterschiedlich.', 'fehler');
  if (!verbunden()) return status('Zum Ändern des Passworts bitte mit GitHub verbinden.', 'fehler');
  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const neuKey = await krypto.ausPasswort(p1, salt);
    const pfade = (await gh.baum()).pfade.filter((p) => p.startsWith('daten/') && p.endsWith('.bin'));
    const dateien = [];
    let i = 0;
    for (const p of pfade) {
      status(`Verschlüssele neu … ${++i}/${pfade.length}`);
      dateien.push({ pfad: p, bytes: await krypto.ver(neuKey, await krypto.ent(ADMIN.key, await gh.lies(p))) });
    }
    const info = { salt: b64(salt), iterationen: ITERATIONEN, pruefung: b64(await krypto.ver(neuKey, new TextEncoder().encode(PRUEFTEXT))) };
    dateien.push({ pfad: 'daten/schluessel.json', bytes: jsonBytes(info) });
    await gh.commit(dateien, [], 'Passwort geändert', status);
    ADMIN.key = neuKey; ADMIN.info = info;
    lager.set(LS_SCHLUESSEL, b64(await krypto.roh(neuKey)));
    $('#pw-neu1').value = $('#pw-neu2').value = '';
    status('✓ Passwort geändert. Andere Geräte müssen das neue Passwort einmal eingeben.', 'ok');
  } catch (e) { status(e.message, 'fehler'); }
}

async function vorlageLaden() {
  const zahl = ['One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen','Twenty','Twenty-one','Twenty-two','Twenty-three','Twenty-four'];
  const jahr = new Date().getFullYear();
  const inhalt = {
    id: `mein-kalender-${jahr}`, titel: 'Mein neuer Kalender', untertitel: '', jahr, einleitung: '',
    tage: zahl.map((z, i) => ({
      tag: i + 1, titel: `Day ${z}`,
      titelbild: { art: 'buch', titel: '', jahr: '', bild: `bilder/tag${String(i + 1).padStart(2, '0')}.jpg`, text: [''] },
      foto: null, spruch: '',
      bloecke: [{ typ: 'text', text: '' }, { typ: 'zitat', absaetze: [''], quelle: '' }],
    })),
  };
  const zip = new JSZip();
  const o = zip.folder(inhalt.id);
  o.file('inhalt.json', JSON.stringify(inhalt, null, 2));
  o.folder('bilder').file('HIER-BILDER-ABLEGEN.txt', 'tag01.jpg … tag24.jpg (Cover bzw. Bild des Tages). Weitere Bilder beliebig benennen und in inhalt.json eintragen.');
  herunterladen(await zip.generateAsync({ type: 'blob' }), `vorlage-${jahr}.zip`);
}

/* ---------- Start ---------- */
vorbelegen();
$('#form-github').addEventListener('submit', verbindeGitHub);
$('#ohne-github').addEventListener('click', () => { $('#token').value = ''; verbindeGitHub(); });
$('#form-passwort').addEventListener('submit', entsperre);
$('#paket-zip').addEventListener('change', (e) => e.target.files.length && paketWaehlen([...e.target.files]));
$('#paket-ordner').addEventListener('change', (e) => e.target.files.length && paketWaehlen([...e.target.files]));
$('#hochladen').addEventListener('click', hochladen);
$('#vorlage').addEventListener('click', vorlageLaden);
$('#titel-speichern').addEventListener('click', seitentitelSpeichern);
$('#pw-aendern').addEventListener('click', passwortAendern);
$('#kalenderliste').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.sichern) sichern(b.dataset.sichern);
  if (b.dataset.entfernen) entfernen(b.dataset.entfernen);
});
