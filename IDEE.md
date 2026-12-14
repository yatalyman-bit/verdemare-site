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
