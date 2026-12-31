# Idee e cose da fare (promemoria)

Lista tenuta da Claude per non perdere niente tra una sessione e l'altra. Non viene pubblicata sul sito.

## Quando il sito è finito
- **Dominio** (es. verdemare.pt): collegarlo al sito, poi attivare le email automatiche agli hotel
  (Resend o simile: account e chiave li crea Flavio; servono `RESEND_KEY`, `MAIL_FROM`, `SITE_URL` su Cloudflare).

## Quando c'è il dominio e più lavoro
- **Programma in Go per caricare le gallerie** dal computer: trascini la cartella e lui fa tutto
  (caricamento di foto e video pesanti, ripresa se cade la connessione, anteprime e controlli prima dell'invio).
  Parla con lo stesso Studio; il desk resta in JavaScript su Cloudflare. (Chiesto da Flavio il 14 dicembre 2026.)

## Tra qualche settimana di dati (circa gennaio)
- **Assistente che legge i dati del sito** (visite, gallerie, download, feedback) e propone miglioramenti.

## In attesa di Flavio
- Link per le **recensioni Google** → `data/site.yaml` → `review_url`.
- **Dati del mare migliori**: un amico di Flavio ha una piattaforma tipo Surfline; se ci dà accesso, cambiare la fonte in `lib/sea.js` (oggi Open-Meteo).
- **Reel verticale per chi compra video**: proporlo dopo il download? A che prezzo?
- **Tabella "Commissioni" vecchia in Studio**: toglierla e tenere solo il 📒 Registro degli hotel?
- **"Video reels" nel menu sotto Sessions**: confermare.
- **Foto**: le 11 mancanti ("coming soon"), la copertina di Films troppo piccola, la foto sgranata ancora in About e in "Find your photos".
- Materiali: reel di Couple e Friends.
- **Zoom sfocato nella gallery DWjc… (31 dic)**: in locale lo zoom a tasselli funziona. Flavio prova una gallery NUOVA; se resta sfocato, nello Storico c'è la riga 🔧 "Zoom: pezzi non arrivati…" con il motivo (codice errore, z, misure).
- **Video orizzontale per l'apertura di Video reels** (computer): `content/reels/hero-wide.mp4`, 16:9, ≥1920×1080, 10–20 s, senza musica. Il telefono continua col reel verticale.
- **Foto per "What you get"** nelle pagine sessione: "The right moment" (condizioni/lineup, da Flavio); le altre 3 le posso preparare io (vedi chat 15 dic).

## Protezione anteprime (fatto 30–31 dic, per ricordare il perché)
- Un amico ha salvato un'anteprima e Grok gli ha tolto il watermark. Ora (gallery nuove): foto intera 600 px q.62, watermark normale ma sempre grigio, zoom a tasselli da 512 px (max 80% dei pezzi per foto per visitatore al giorno, tabella `zt_seen`), tasto destro/pressione lunga bloccati.
- Provati e scartati da Flavio: scritta grande al centro, scritte sparse con inclinazioni casuali ("sembra fatto male").
- Idea non provata: motivo a righe ondulate quasi invisibile dietro le scritte (dà fastidio all'AI). Solo se Flavio vuole riprovare.
- Le gallery pubblicate prima del 30 dic hanno ancora le anteprime vecchie (1600/2400 px): ricaricarle se sono ancora attive.
