/**
 * Dati del progetto Firebase usato per l'accesso con Google e la libreria sincronizzata.
 * Non sono segreti (finiscono comunque nella pagina pubblicata): la protezione sono le regole di
 * Firestore, per cui ognuno legge e scrive solo il proprio documento (vedi README → Account).
 *
 * Vuoti = accesso non ancora configurato: Impostazioni mostra la guida.
 */
export const ACCOUNT_CONFIG = {
  apiKey: "AIzaSyDxr7r6dwlZmXtLnsN1lzb-prUi3leLcqc", // Firebase → Impostazioni progetto → Generali → "Chiave API web"
  projectId: "sonika-c9405", // Firebase → Impostazioni progetto → "ID progetto"
  clientId: "503233102528-l370e5pqbj64cmv4pk194bbu3v491dor.apps.googleusercontent.com", // Google Cloud → Credenziali → "Web client (auto created by Google Service)"
};
