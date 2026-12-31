// Traduzioni italiane (lettore: "x" e Bandcamp; account Google e sincronizzazione).
// Chiave = testo inglese esatto passato a t()/tn().
export default {
  // Lettore
  "Close player": "Chiudi il lettore",
  "Not on YouTube: playing from Bandcamp": "Non c'è su YouTube: lo ascolti da Bandcamp",
  "This track comes from Bandcamp: audio only": "Questo brano arriva da Bandcamp: solo audio",
  // Account
  "Account": "Account",
  "Sign in with Google": "Accedi con Google",
  "Not set up yet: one-time setup by the app owner": "Da configurare: una sola volta, a cura di chi gestisce l'app",
  "The same library on your phone, computer and iPhone": "La stessa libreria su telefono, computer e iPhone",
  "Sign in in the browser, then come back to Sonika": "Accedi nel browser, poi torna su Sonika",
  "Syncing…": "Sincronizzazione…",
  "Sync problem: {msg}": "Problema di sincronizzazione: {msg}",
  "Synced · {when}": "Sincronizzata · {when}",
  "Sync now": "Sincronizza ora",
  "Changes sync by themselves; use this to check right away": "Le modifiche si sincronizzano da sole; usalo per controllare subito",
  "Sign out": "Esci",
  "The library stays on this device": "La libreria resta su questo dispositivo",
  "Set up Google sign-in": "Configura l'accesso con Google",
  "On a computer open console.firebase.google.com with your Google account and create a project (free plan, Analytics not needed).":
    "Dal computer apri console.firebase.google.com con il tuo account Google e crea un progetto (piano gratuito, Analytics non serve).",
  "Build → Authentication → Get started → Sign-in method → Google → Enable → Save.":
    "Build → Authentication → Inizia → Metodo di accesso → Google → Attiva → Salva.",
  "Authentication → Settings → Authorized domains → Add domain: carlocal.github.io":
    "Authentication → Impostazioni → Domini autorizzati → Aggiungi dominio: carlocal.github.io",
  "Build → Firestore Database → Create database (production mode). In Rules paste the rules from the README (each user reads and writes only their own document) → Publish.":
    "Build → Firestore Database → Crea database (modalità produzione). In Regole incolla le regole del README (ognuno legge e scrive solo il proprio documento) → Pubblica.",
  "Project settings → General: add a Web app (</>) and copy the API key and the project ID.":
    "Impostazioni progetto → Generali: aggiungi un'app Web (</>) e copia la chiave API e l'ID progetto.",
  "console.cloud.google.com → same project → APIs & Services → Credentials → \"Web client (auto created by Google Service)\": add the JavaScript origin https://carlocal.github.io and the redirect URI https://carlocal.github.io/sonicapp-web/auth.html, save, copy the client ID.":
    "console.cloud.google.com → stesso progetto → API e servizi → Credenziali → \"Web client (auto created by Google Service)\": aggiungi l'origine JavaScript https://carlocal.github.io e l'URI di reindirizzamento https://carlocal.github.io/sonicapp-web/auth.html, salva e copia l'ID client.",
  "Send the three values (API key, project ID, client ID) to whoever maintains Sonika: they go in js/core/account-config.js. They aren't secret.":
    "Manda i tre valori (chiave API, ID progetto, ID client) a chi cura Sonika: vanno in js/core/account-config.js. Non sono segreti.",
  "Google sign-in is not set up yet": "L'accesso con Google non è ancora configurato",
  "Sign-in cancelled": "Accesso annullato",
  "Sign-in failed": "Accesso non riuscito",
  "Account session expired: sign in again": "Sessione dell'account scaduta: accedi di nuovo",
  "Sync failed (HTTP {status})": "Sincronizzazione non riuscita (HTTP {status})",
};
