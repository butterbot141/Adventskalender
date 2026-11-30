/* Seiten der Website: Übersicht, Kalender, Tag, Druckansicht. Benötigt kern.js. */

let SCHLUESSEL = null;
let INFO = null;

async function schluesselInfo() {
  if (!INFO) {
    const r = await fetch('daten/schluessel.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('Hier ist noch kein Kalender hochgeladen. (Das geht über die Admin-Seite.)');
    INFO = await r.json();
  }
  return INFO;
}
async function pruefe(key) { await krypto.ent(key, unb64((await schluesselInfo()).pruefung)); return key; }

function sperrbildschirm() {
  return new Promise((resolve) => {
    const div = document.createElement('div');
    div.className = 'tor';
    div.innerHTML = `
      <form class="tor-karte" autocomplete="on">
        <div class="tor-zier">❦</div>
        <h1>Willkommen</h1>
        <p>Bitte gib das Passwort ein.</p>
        <input type="password" name="pw" autocomplete="current-password" placeholder="Passwort" required>
        <label class="tor-merken"><input type="checkbox" name="merken" checked> auf diesem Gerät angemeldet bleiben</label>
        <button type="submit">Öffnen</button>
        <p class="tor-fehler" hidden>Das war leider nicht das richtige Passwort.</p>
      </form>`;
    document.body.appendChild(div);
    document.body.classList.add('gesperrt');
    const form = $('form', div);
    form.pw.focus();
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const knopf = $('button', form);
      knopf.disabled = true; knopf.textContent = 'Einen Moment …';
      $('.tor-fehler', form).hidden = true;
      try {
        const info = await schluesselInfo();
        const key = await pruefe(await krypto.ausPasswort(form.pw.value, unb64(info.salt), info.iterationen));
        lager.set(LS_SCHLUESSEL, b64(await krypto.roh(key)), form.merken.checked);
        div.remove(); document.body.classList.remove('gesperrt');
        resolve(key);
      } catch (e) {
        if (!(e instanceof DOMException) && e.message) { $('.tor-fehler', form).textContent = e.message; }
        $('.tor-fehler', form).hidden = false;
        knopf.disabled = false; knopf.textContent = 'Öffnen';
        form.pw.select();
      }
    });
  });
}

async function schluessel() {
  if (SCHLUESSEL) return SCHLUESSEL;
  await schluesselInfo();
  const roh = lager.get(LS_SCHLUESSEL);
  if (roh) {
    try { SCHLUESSEL = await pruefe(await krypto.ausRoh(unb64(roh))); return SCHLUESSEL; }
    catch { lager.del(LS_SCHLUESSEL); }
  }
  SCHLUESSEL = await sperrbildschirm();
  return SCHLUESSEL;
}
function abmelden() { lager.del(LS_SCHLUESSEL); location.href = 'index.html'; }

async function ladeDatei(pfad) {
  const r = await fetch('daten/' + pfad, { cache: 'no-cache' }); // immer beim Server nachfragen (sonst bis zu 10 Min. alter Stand)
  if (!r.ok) throw new Error('Datei fehlt: ' + pfad);
  return krypto.ent(await schluessel(), await r.arrayBuffer());
}
const ladeJSON = async (pfad) => bytesJson(await ladeDatei(pfad));

const bildCache = new Map();
function bildURL(b) {
  if (!b?.datei) return Promise.resolve(null);
  if (!bildCache.has(b.datei)) bildCache.set(b.datei, ladeDatei(b.datei).then((buf) => URL.createObjectURL(new Blob([buf], { type: b.typ }))));
  return bildCache.get(b.datei);
}
const BILDREG = new Map();
let bildNr = 0;
function bildTag(b) {
  if (!b?.datei) return `<div class="bild-fehlt">Bild fehlt</div>`;
  const id = 'b' + (++bildNr);
  BILDREG.set(id, b);
  return `<img data-bild="${id}" alt="${esc(b.titel || b.unterschrift || '')}">`;
}
async function bilderFuellen(wurzel = document) {
  await Promise.all([...wurzel.querySelectorAll('img[data-bild]:not([src])')].map(async (img) => {
    const url = await bildURL(BILDREG.get(img.dataset.bild));
    if (url) { img.src = url; await img.decode().catch(() => {}); img.classList.add('da'); }
  }));
}

let SAMMLUNG = null;
async function sammlung() { return SAMMLUNG ||= await ladeJSON('sammlung.bin'); }
async function kalender(id) {
  const e = (await sammlung()).kalender.find((x) => x.id === id);
  if (!e) throw new Error('Diesen Kalender gibt es nicht.');
  return ladeJSON(e.datei);
}

const geoeffnet = {
  alle() { try { return JSON.parse(lager.get(LS_GEOEFFNET) || '{}'); } catch { return {}; } },
  hat(id, tag) { return (this.alle()[id] || []).includes(tag); },
  merke(id, tag) { const a = this.alle(); a[id] = [...new Set([...(a[id] || []), tag])]; lager.set(LS_GEOEFFNET, JSON.stringify(a)); },
};

/* ---------- Die kleine Dezember-Warnung (jedes Jahr wieder) ---------- */
// November und Dezember: Tage, die noch in der Zukunft liegen (wiederholt sich jedes Jahr)
function tageBis(tag) {
  const h = new Date();
  if (h.getMonth() !== 10 && h.getMonth() !== 11) return 0;
  const heute = new Date(h.getFullYear(), h.getMonth(), h.getDate());
  return Math.round((new Date(h.getFullYear(), 11, tag) - heute) / 86400000);
}
function nochNichtDran(tag) { return tageBis(tag) > 0; }
function warnung(tag) {
  const tage = tageBis(tag);
  const mal = tage === 1 ? 'einmal' : `${tage} Mal`;
  const texte = [
    ['Psst! 🤫', `Türchen ${tag} schläft noch tief und fest. Noch ${mal} schlafen, dann ist es wach.`],
    ['Na, na, na … 🎁', `Hier wird doch nicht etwa geschummelt? Türchen ${tag} ist erst in ${tage === 1 ? 'einem Tag' : tage + ' Tagen'} dran.`],
    ['Oh! ❄️', `Dieses Türchen ist noch ganz schüchtern und möchte erst am ${tag}. Dezember aufgemacht werden.`],
    ['Vorfreude … 🕯️', `… ist die schönste Freude! Nur noch ${mal} schlafen bis Türchen ${tag}.`],
    ['Halt, halt! 🍪', `Das Türchen ist noch zu – hinter ihm wird gerade noch gebacken. Am ${tag}. Dezember ist es fertig.`],
  ];
  return texte[(tag + new Date().getFullYear()) % texte.length];
}
function zeigeWarnung(tag, { blick, warten }) {
  const [titel, text] = warnung(tag);
  const div = document.createElement('div');
  div.className = 'warnung';
  div.innerHTML = `<div class="warnung-karte" role="dialog" aria-modal="true">
      <div class="warnung-zahl">${tag}</div>
      <h2>${esc(titel)}</h2><p>${esc(text)}</p>
      <div class="warnung-knoepfe"><button class="warten">Ich warte brav</button><button class="blick">Nur ein kleiner Blick 👀</button></div>
    </div>`;
  document.body.appendChild(div);
  requestAnimationFrame(() => div.classList.add('da'));
  const zu = () => { div.classList.remove('da'); setTimeout(() => div.remove(), 250); };
  $('.warten', div).onclick = () => { zu(); warten?.(); };
  $('.blick', div).onclick = () => { zu(); blick?.(); };
  div.addEventListener('click', (e) => { if (e.target === div) { zu(); warten?.(); } });
  $('.warten', div).focus();
}

function fehlerZeigen(e) {
  console.error(e);
  $('main').innerHTML = `<div class="hinweis"><p class="zier">❦</p><p>${esc(e.message)}</p><p><a href="index.html">Zur Übersicht</a></p></div>`;
}

/* ---------------- Übersicht aller Kalender ---------------- */
const istAdmin = () => lager.get(LS_ADMIN) === '1';

async function seiteIndex() {
  const s = await sammlung();
  if (!istAdmin() && s.kalender.length) {
    location.replace(`kalender.html?k=${encodeURIComponent(s.kalender[0].id)}`);
    return;
  }
  document.title = s.titel || 'Adventskalender';
  $('main').innerHTML = `
    <header class="kopf kopf-gross">
      <div class="zier">❦</div>
      <h1>${esc(s.titel || 'Adventskalender')}</h1>
      ${s.untertitel ? `<p class="unterzeile">${esc(s.untertitel)}</p>` : ''}
    </header>
    <ul class="sammlung">
      ${s.kalender.map((e) => `
        <li><a class="sammel-karte" href="kalender.html?k=${encodeURIComponent(e.id)}">
          <span class="sammel-bild">${e.vorschau ? bildTag(e.vorschau) : '<span class="zier">❦</span>'}</span>
          <span class="sammel-text"><span class="sammel-jahr">${esc(e.jahr || '')}</span>
          <strong>${esc(e.titel)}</strong><span>${esc(e.untertitel || '')}</span></span></a></li>`).join('')}
    </ul>
    <footer class="fuss"><a class="knopf" href="admin.html">Kalender verwalten &amp; hochladen</a>
      <p><button class="leise" onclick="abmelden()">Abmelden</button></p></footer>`;
  bilderFuellen();
}

/* ---------------- Kalender-Übersicht ---------------- */
async function seiteKalender() {
  const id = params.get('k');
  const k = await kalender(id);
  document.title = k.titel;
  const tagURL = (n, blick) => `tag.html?k=${encodeURIComponent(id)}&d=${n}${blick ? '&blick=1' : ''}`;
  const tuer = (t) => {
    const gesehen = geoeffnet.hat(id, t.tag);
    return `<a class="tuer ${gesehen ? 'gesehen' : ''}" href="${tagURL(t.tag)}" data-tag="${t.tag}" style="--i:${t.tag}">
      <span class="tuer-bild">${gesehen ? bildTag(t.titelbild) : ''}</span><span class="tuer-zahl">${t.tag}</span>${gesehen && t.stichwort ? `<span class="tuer-wort">${esc(t.stichwort)}</span>` : ''}</a>`;
  };
  $('main').innerHTML = `
    <nav class="leiste">${istAdmin() ? '<a href="index.html">← Alle Kalender</a><a href="admin.html">Verwalten</a>' : '<span></span>'}</nav>
    <header class="kopf">
      ${k.untertitel ? `<p class="ueberzeile">${esc(k.untertitel)}</p>` : ''}
      <h1>${esc(k.titel)}</h1>
      ${k.einleitung ? `<p class="einleitung">${absatz(k.einleitung)}</p>` : ''}
      ${k.gruss ? `<p class="gruss">${esc(k.gruss)}</p>` : ''}
    </header>
    <div class="tueren ${k.stil === 'fotos' ? 'fotos' : ''}">${k.tage.map(tuer).join('')}</div>
    ${k.stil === 'fotos' && k.druck !== 'karten' ? '' : `<details class="bastel">
      <summary><span class="zier">✂</span> Zum Ausschneiden: die ${k.tage.length} ${k.druck === 'karten' ? 'Karten' : 'Bücher <small>(zeigt alle Cover)</small>'}</summary>
      <div class="bastel-inhalt">
        <p>${k.druck === 'karten' ? 'Quadratische Klappkarten: außen die Zahl, innen der Auftrag. Tintensparend, ohne Bilder.' : 'Außen das Cover, innen der Spruch und ein QR-Code zur Tagesseite. Alle Bücher sind gleich hoch.'}</p>
        <p><a class="knopf" href="druck.html?k=${encodeURIComponent(id)}">Druckansicht öffnen</a></p>
        <div class="bastel-vorschau"><div class="blaetter"></div></div>
      </div>
    </details>`}`;
  $('.tueren').addEventListener('click', (ev) => {
    const a = ev.target.closest('a.tuer');
    if (!a) return;
    const n = Number(a.dataset.tag);
    if (nochNichtDran(n)) { ev.preventDefault(); zeigeWarnung(n, { blick: () => { location.href = tagURL(n, true); } }); }
  });
  const details = $('.bastel');
  if (details) details.addEventListener('toggle', async () => {
    if (!details.open || details.dataset.fertig) return;
    details.dataset.fertig = '1';
    $('.blaetter', details).innerHTML = '<div class="laden">❦</div>';
    const bilder = await coverMasse(k);
    zeichneBoegen($('.blaetter', details), id, k, bilder, { H: k.druck === 'karten' ? 55 : 85, linien: true, tage: [], ...druckEinstellung() });
  });
  bilderFuellen();
}

/* ---------------- Tagesseite ---------------- */
function blockHTML(b) {
  switch (b.typ) {
    case 'text': return b.text ? `<p class="erzaehlung">${absatz(b.text)}</p>` : '';
    case 'zitat': return `<figure class="brief">
        <blockquote>${(b.absaetze || []).filter(Boolean).map((p) => `<p>${absatz(p)}</p>`).join('')}</blockquote>
        ${b.quelle ? `<figcaption>${esc(b.quelle)}</figcaption>` : ''}</figure>`;
    case 'gedicht': return `<figure class="gedicht">${b.titel ? `<h3>${esc(b.titel)}</h3>` : ''}
        ${(b.strophen || []).map((s) => `<p>${absatz(s)}</p>`).join('')}</figure>`;
    case 'spotify': {
      const id = String(b.track || '').match(/[A-Za-z0-9]{22}/)?.[0];
      return `<figure class="spotify">${b.titel ? `<figcaption>♪ ${esc(b.titel)}</figcaption>` : ''}
        ${id ? `<iframe src="https://open.spotify.com/embed/track/${id}" width="100%" height="152" frameborder="0" loading="lazy"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" title="${esc(b.titel || 'Spotify')}"></iframe>`
        : `<a class="knopf" href="https://open.spotify.com/search/${encodeURIComponent(b.titel || '')}" target="_blank" rel="noopener">Auf Spotify anhören</a>`}</figure>`;
    }
    case 'bild': return `<figure class="galerie galerie-${Math.min((b.bilder || []).length, 4)}">
        ${(b.bilder || []).map((x) => `<div>${bildTag(x)}${x.unterschrift ? `<span>${esc(x.unterschrift)}</span>` : ''}</div>`).join('')}
        ${b.unterschrift ? `<figcaption>${esc(b.unterschrift)}</figcaption>` : ''}</figure>`;
    default: return '';
  }
}

async function seiteTag() {
  const id = params.get('k');
  const nr = Number(params.get('d'));
  const k = await kalender(id);
  const t = k.tage.find((x) => x.tag === nr);
  if (!t) throw new Error('Diesen Tag gibt es nicht.');
  document.title = `${t.titel} · ${k.titel}`;
  const zurueck = `kalender.html?k=${encodeURIComponent(id)}`;
  const zeigen = () => {
    geoeffnet.merke(id, nr);
    const tb = t.titelbild || {};
    const nav = (d, text) => (d >= 1 && d <= k.tage.length) ? `<a href="tag.html?k=${encodeURIComponent(id)}&d=${d}" data-tag="${d}">${text}</a>` : `<span></span>`;
    $('main').innerHTML = `
      <nav class="leiste"><a href="${zurueck}">← ${esc(k.titel)}</a><span class="leiste-tag">${nr} / ${k.tage.length}</span></nav>
      <article class="tag">
        <header class="tag-kopf">
          <div class="tag-cover ${tb.art === 'buch' ? 'ist-buch' : 'ist-bild'}">${bildTag(tb)}</div>
          <div class="tag-buch">
            <p class="ueberzeile">${esc(t.titel)}</p>
            <h1>${esc(tb.titel || '')}</h1>
            ${tb.jahr ? `<p class="buch-jahr">${esc(tb.jahr)}</p>` : ''}
            ${(tb.text || []).map((p) => `<p>${absatz(p)}</p>`).join('')}
          </div>
        </header>
        ${t.foto?.datei ? `<figure class="foto">${bildTag(t.foto)}${t.foto.unterschrift ? `<figcaption>${esc(t.foto.unterschrift)}</figcaption>` : ''}</figure>` : ''}
        ${t.spruch ? `<div class="spruch"><span class="zier">❦</span><p>${absatz(t.spruch)}</p></div>` : ''}
        <div class="tag-inhalt">${(t.bloecke || []).map(blockHTML).join('')}</div>
      </article>
      <nav class="blaettern">${nav(nr - 1, '← Tag ' + (nr - 1))}<a href="${zurueck}">Kalender</a>${nav(nr + 1, 'Tag ' + (nr + 1) + ' →')}</nav>`;
    $('.blaettern').addEventListener('click', (ev) => {
      const a = ev.target.closest('a[data-tag]');
      if (!a) return;
      const n = Number(a.dataset.tag);
      if (nochNichtDran(n)) { ev.preventDefault(); zeigeWarnung(n, { blick: () => { location.href = a.href + '&blick=1'; } }); }
    });
    bilderFuellen();
    scrollTo(0, 0);
  };
  if (nochNichtDran(nr) && !params.has('blick')) {
    $('main').innerHTML = `<div class="hinweis"><p class="zier">❦</p></div>`;
    zeigeWarnung(nr, { blick: zeigen, warten: () => { location.href = zurueck; } });
  } else zeigen();
}

/* ---------------- Bastelbogen ---------------- */
async function coverMasse(k) {
  if (k.druck === 'karten') return k.tage.map(() => ({ url: null, verhaeltnis: 1 }));
  return Promise.all(k.tage.map(async (t) => {
    const url = await bildURL(t.titelbild);
    if (!url) return { url: null, verhaeltnis: 0.66 };
    const img = new Image(); img.src = url; await img.decode().catch(() => {});
    return { url, verhaeltnis: (img.naturalWidth / img.naturalHeight) || 0.66 };
  }));
}

function druckEinstellung() {
  try { return { art: 'bunt', spruch: true, ...JSON.parse(lager.get(LS_DRUCK) || '{}') }; } catch { return { art: 'bunt', spruch: true }; }
}

function zeichneBoegen(ziel, id, k, bilder, { H = 85, linien = true, tage = [], art = 'bunt', spruch = true }) {
  const auswahl = tage.length ? tage : k.tage.map((t) => t.tag);
  const SEITE_B = 297, SEITE_H = 210, RAND = 10, LX = 8, LY = 10;
  const nutzB = SEITE_B - 2 * RAND, nutzH = SEITE_H - 2 * RAND;
  const zeilenProSeite = Math.max(1, Math.floor((nutzH + LY) / (H + LY)));
  const karten = auswahl.map((nr) => {
    const i = k.tage.findIndex((t) => t.tag === nr);
    const v = k.druck === 'karten' ? 1 : Math.min(0.85, Math.max(0.5, bilder[i].verhaeltnis));
    return { t: k.tage[i], bild: bilder[i].url, w: +(H * v).toFixed(2) };
  });
  const zeilen = []; let z = []; let breite = 0;
  for (const c of karten) {
    if (z.length && breite + LX + 2 * c.w > nutzB) { zeilen.push(z); z = []; breite = 0; }
    breite += (z.length ? LX : 0) + 2 * c.w; z.push(c);
  }
  if (z.length) zeilen.push(z);
  const seiten = [];
  for (let i = 0; i < zeilen.length; i += zeilenProSeite) seiten.push(zeilen.slice(i, i + zeilenProSeite));

  const url = (nr) => new URL(`tag.html?k=${encodeURIComponent(id)}&d=${nr}`, location.href).href;
  const qr = (text) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ scalable: true, margin: 0 }); };
  const groesse = (txt) => { const n = (txt || '').length; return n > 140 ? 0.62 : n > 90 ? 0.72 : n > 55 ? 0.85 : 1; };
  const aussen = (c) => `
    <div class="stueck" style="--w:${c.w}mm;--h:${H}mm">
      <div class="seite ruecken"><div class="ruecken-inhalt">
        <span class="r-zier">❦</span>
        <span class="r-titel">${esc(c.t.titelbild?.titel || '')}</span>
        ${c.t.titelbild?.jahr ? `<span class="r-jahr">${esc(c.t.titelbild.jahr)}</span>` : ''}
        <span class="r-tag">${c.t.tag}</span></div></div>
      <div class="seite vorne">${c.bild ? `<img src="${c.bild}" alt="">` : '<div class="bild-fehlt">Bild fehlt</div>'}</div>
    </div>`;
  const innen = (c) => `
    <div class="stueck" style="--w:${c.w}mm;--h:${H}mm">
      <div class="seite innen-links">${spruch ? `<div class="spruch-druck" style="--fs:${groesse(c.t.spruch)}">
        <span class="i-zier">❦</span><p>${absatz(c.t.spruch || '')}</p><span class="i-tag">${esc(c.t.titel)}</span></div>` : ''}</div>
      <div class="seite innen-rechts"><div class="qr-druck">${qr(url(c.t.tag))}<span>${c.t.tag}. Dezember</span></div></div>
    </div>`;
  const karteAussen = (c) => `
    <div class="stueck karte" style="--w:${c.w}mm;--h:${H}mm">
      <div class="seite k-hinten"></div>
      <div class="seite k-vorne"><span class="k-zahl">${c.t.tag}</span></div>
    </div>`;
  const karteInnen = (c) => {
    const tb = c.t.titelbild || {};
    const text = (tb.text || []).join(' ');
    return `
    <div class="stueck karte" style="--w:${c.w}mm;--h:${H}mm">
      <div class="seite k-links"><span class="k-klein">${c.t.tag}</span></div>
      <div class="seite k-rechts"><div class="k-auftrag" style="--fs:${groesse(text)}">
        <b>${esc(tb.titel || c.t.stichwort || '')}</b><p>${absatz(text)}</p></div></div>
    </div>`;
  };
  const istKarte = k.druck === 'karten';
  const blatt = (zl, seite) => `
    <section class="blatt ${seite} ${art === 'spar' || istKarte ? 'spar' : ''} ${linien ? 'mit-linien' : ''}">
      <span class="blatt-info">${seite === 'aussen' ? 'Außenseiten' : 'Innenseiten (Rückseite)'}</span>
      ${zl.map((r) => `<div class="druck-zeile ${seite === 'innen' ? 'gespiegelt' : ''}">${r.map(seite === 'aussen' ? (istKarte ? karteAussen : aussen) : (istKarte ? karteInnen : innen)).join('')}</div>`).join('')}
    </section>`;
  ziel.innerHTML = seiten.map((s) => blatt(s, 'aussen') + blatt(s, 'innen')).join('');
  return { buecher: karten.length, blaetter: seiten.length };
}

function waehleTage(text, max) {
  if (!text) return [];
  const s = new Set();
  for (const teil of text.split(',')) {
    const [a, b] = teil.split('-').map((x) => parseInt(x, 10));
    if (Number.isFinite(a)) for (let i = a; i <= (Number.isFinite(b) ? b : a); i++) if (i >= 1 && i <= max) s.add(i);
  }
  return [...s].sort((x, y) => x - y);
}

async function seiteDruck() {
  const id = params.get('k');
  const k = await kalender(id);
  document.title = `Druckvorlage · ${k.titel}`;
  $('.druck-titel').textContent = k.titel;
  $('.zurueck').href = `kalender.html?k=${encodeURIComponent(id)}`;
  const bilder = await coverMasse(k);
  const st = $('.druck-steuerung');
  const e = druckEinstellung();
  st.querySelector('[name=art]').value = e.art;
  if (k.druck === 'karten') {
    st.querySelector('[name=hoehe]').value = 55;
    st.querySelectorAll('[name=art], [name=spruch]').forEach((x) => { x.closest('label').hidden = true; });
  }
  st.querySelector('[name=spruch]').checked = e.spruch;
  const zeichne = () => {
    const H = Number(st.querySelector('[name=hoehe]').value) || 85;
    const art = st.querySelector('[name=art]').value;
    const spruch = st.querySelector('[name=spruch]').checked;
    lager.set(LS_DRUCK, JSON.stringify({ art, spruch }));
    const r = zeichneBoegen($('.blaetter'), id, k, bilder, {
      H, art, spruch, linien: st.querySelector('[name=linien]').checked,
      tage: waehleTage(st.querySelector('[name=tage]').value.trim(), k.tage.length),
    });
    $('.druck-info').textContent = `${r.buecher} ${k.druck === 'karten' ? 'Karten' : 'Bücher'} · ${r.blaetter} Blatt (${r.blaetter * 2} Seiten) · ${k.druck === 'karten' ? 'Kantenlänge' : 'Höhe'} ${H} mm`;
  };
  st.addEventListener('input', zeichne);
  zeichne();
}

const SEITEN = { index: seiteIndex, kalender: seiteKalender, tag: seiteTag, druck: seiteDruck };
(async () => {
  try { await schluessel(); await SEITEN[document.body.dataset.seite](); }
  catch (e) { fehlerZeigen(e); }
})();
