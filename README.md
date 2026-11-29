# Adventskalender

Passwortgeschützte Sammlung von Adventskalendern (GitHub Pages).

- **Website:** `index.html` (alle Kalender) → `kalender.html` (Türchen + Bastelbogen) → `tag.html` (ein Tag)
- **Admin:** `admin.html` – Kalender hochladen, ersetzen, sichern, entfernen; Passwort festlegen/ändern
- **Inhalte** liegen nur verschlüsselt in `daten/` (AES-256-GCM, Schlüssel aus dem Passwort per PBKDF2).
  Ver- und entschlüsselt wird ausschließlich im Browser. Ein Passwort gilt für die ganze Website und wird pro Gerät nur einmal eingegeben.
- **Dezember:** Alle Türchen lassen sich öffnen, aber Tage, die noch nicht dran sind, zeigen vorher eine kleine Warnung. Das wiederholt sich jedes Jahr.

## Ein Kalender-Paket

Ein Ordner oder eine ZIP-Datei:

```
mein-kalender/
  inhalt.json
  bilder/tag01.jpg … tag24.jpg (+ weitere Bilder)
```

Eine leere Vorlage gibt es auf der Admin-Seite. Pro Tag in `inhalt.json`:

| Feld | Bedeutung |
|---|---|
| `titel` | z. B. „Day One“ |
| `titelbild` | Buch oder Bild des Tages: `bild`, `titel`, `jahr`, `text` (Absätze). Ist auch das Cover des gedruckten Buchs |
| `foto` | optional, z. B. ein Foto von euch: `{ "bild": "bilder/foto01.jpg", "unterschrift": "…" }` |
| `spruch` | groß auf der Seite und innen im gedruckten Buch |
| `bloecke` | `text` · `zitat` (`absaetze`, `quelle`) · `gedicht` (`titel`, `strophen`) · `bild` (`bilder`) |

Große Fotos werden beim Hochladen automatisch verkleinert.

## Zugangs-Token für die Admin-Seite

GitHub → Profilbild → *Settings* → *Developer settings* → *Personal access tokens* → *Fine-grained tokens* → *Generate new token*
- Repository access: *Only select repositories* → dieses Repository
- Permissions → Repository permissions → **Contents: Read and write**

Ohne Token erzeugt die Admin-Seite eine ZIP-Datei, deren Ordner `daten` man über *Add file → Upload files* hochlädt.

Bibliotheken: `vendor/qrcode.js` (MIT, Kazuhiko Arase), `vendor/jszip.min.js` (MIT, Stuart Knightley).
