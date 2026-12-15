import site from "../data/site.json";

/**
 * Interface texts in the site's language (site.json → lang). The site's own content is never translated.
 * Override or add any text in site.json → "strings", e.g. { "send": "Absenden" }.
 */
const STRINGS = {
  en: {
    skip: "Skip to content",
    menu: "Menu",
    navMain: "Main menu",
    navFooter: "Footer",
    home: "Home",
    notFoundTitle: "Page not found",
    notFoundText: "The page you are looking for does not exist or has moved.",
    notFoundHome: "Go to the homepage",
    send: "Send",
    name: "Name",
    email: "Email",
    message: "Message",
    phone: "Phone",
    formNotConnected: "This form is not connected yet. Please contact us by phone or email.",
    map: "Map",
    video: "Video",
    loadMap: "Load map",
    loadVideo: "Load video",
    loadEmbed: "Load content",
    embedNote: "Loading it sends data such as your IP address to {host}.",
  },
  ro: {
    skip: "Sari la conținut",
    menu: "Meniu",
    navMain: "Meniu principal",
    navFooter: "Subsol",
    home: "Acasă",
    notFoundTitle: "Pagina nu a fost găsită",
    notFoundText: "Pagina pe care o căutați nu există sau a fost mutată.",
    notFoundHome: "Mergi la pagina principală",
    send: "Trimite",
    name: "Nume",
    email: "Email",
    message: "Mesaj",
    phone: "Telefon",
    formNotConnected: "Formularul nu este încă activ. Vă rugăm să ne contactați telefonic sau prin email.",
    map: "Hartă",
    video: "Video",
    loadMap: "Încarcă harta",
    loadVideo: "Încarcă videoclipul",
    loadEmbed: "Încarcă conținutul",
    embedNote: "La încărcare, {host} primește date precum adresa dvs. IP.",
  },
  de: {
    skip: "Zum Inhalt springen",
    menu: "Menü",
    navMain: "Hauptmenü",
    navFooter: "Fußzeile",
    home: "Startseite",
    notFoundTitle: "Seite nicht gefunden",
    notFoundText: "Die gesuchte Seite existiert nicht oder wurde verschoben.",
    notFoundHome: "Zur Startseite",
    send: "Senden",
    name: "Name",
    email: "E-Mail",
    message: "Nachricht",
    phone: "Telefon",
    formNotConnected: "Dieses Formular ist noch nicht aktiv. Bitte kontaktieren Sie uns telefonisch oder per E-Mail.",
    map: "Karte",
    video: "Video",
    loadMap: "Karte laden",
    loadVideo: "Video laden",
    loadEmbed: "Inhalt laden",
    embedNote: "Beim Laden werden Daten wie Ihre IP-Adresse an {host} übertragen.",
  },
  fr: {
    skip: "Aller au contenu",
    menu: "Menu",
    navMain: "Menu principal",
    navFooter: "Pied de page",
    home: "Accueil",
    notFoundTitle: "Page introuvable",
    notFoundText: "La page que vous cherchez n'existe pas ou a été déplacée.",
    notFoundHome: "Retour à l'accueil",
    send: "Envoyer",
    name: "Nom",
    email: "E-mail",
    message: "Message",
    phone: "Téléphone",
    formNotConnected: "Ce formulaire n'est pas encore actif. Contactez-nous par téléphone ou par e-mail.",
    map: "Carte",
    video: "Vidéo",
    loadMap: "Afficher la carte",
    loadVideo: "Afficher la vidéo",
    loadEmbed: "Afficher le contenu",
    embedNote: "Le chargement envoie des données, comme votre adresse IP, à {host}.",
  },
  es: {
    skip: "Saltar al contenido",
    menu: "Menú",
    navMain: "Menú principal",
    navFooter: "Pie de página",
    home: "Inicio",
    notFoundTitle: "Página no encontrada",
    notFoundText: "La página que buscas no existe o se ha movido.",
    notFoundHome: "Ir a la página de inicio",
    send: "Enviar",
    name: "Nombre",
    email: "Correo electrónico",
    message: "Mensaje",
    phone: "Teléfono",
    formNotConnected: "Este formulario aún no está activo. Contáctanos por teléfono o correo electrónico.",
    map: "Mapa",
    video: "Vídeo",
    loadMap: "Cargar el mapa",
    loadVideo: "Cargar el vídeo",
    loadEmbed: "Cargar el contenido",
    embedNote: "Al cargarlo se envían datos, como tu dirección IP, a {host}.",
  },
  it: {
    skip: "Vai al contenuto",
    menu: "Menu",
    navMain: "Menu principale",
    navFooter: "Piè di pagina",
    home: "Home",
    notFoundTitle: "Pagina non trovata",
    notFoundText: "La pagina che cerchi non esiste o è stata spostata.",
    notFoundHome: "Vai alla home page",
    send: "Invia",
    name: "Nome",
    email: "Email",
    message: "Messaggio",
    phone: "Telefono",
    formNotConnected: "Questo modulo non è ancora attivo. Contattaci per telefono o email.",
    map: "Mappa",
    video: "Video",
    loadMap: "Carica la mappa",
    loadVideo: "Carica il video",
    loadEmbed: "Carica il contenuto",
    embedNote: "Il caricamento invia dati, come il tuo indirizzo IP, a {host}.",
  },
  nl: {
    skip: "Naar de inhoud",
    menu: "Menu",
    navMain: "Hoofdmenu",
    navFooter: "Voettekst",
    home: "Home",
    notFoundTitle: "Pagina niet gevonden",
    notFoundText: "De pagina die je zoekt bestaat niet of is verplaatst.",
    notFoundHome: "Naar de homepage",
    send: "Versturen",
    name: "Naam",
    email: "E-mail",
    message: "Bericht",
    phone: "Telefoon",
    formNotConnected: "Dit formulier is nog niet actief. Neem telefonisch of per e-mail contact met ons op.",
    map: "Kaart",
    video: "Video",
    loadMap: "Kaart laden",
    loadVideo: "Video laden",
    loadEmbed: "Inhoud laden",
    embedNote: "Bij het laden worden gegevens zoals je IP-adres naar {host} gestuurd.",
  },
  pt: {
    skip: "Ir para o conteúdo",
    menu: "Menu",
    navMain: "Menu principal",
    navFooter: "Rodapé",
    home: "Início",
    notFoundTitle: "Página não encontrada",
    notFoundText: "A página que procura não existe ou foi movida.",
    notFoundHome: "Ir para a página inicial",
    send: "Enviar",
    name: "Nome",
    email: "E-mail",
    message: "Mensagem",
    phone: "Telefone",
    formNotConnected: "Este formulário ainda não está ativo. Contacte-nos por telefone ou e-mail.",
    map: "Mapa",
    video: "Vídeo",
    loadMap: "Carregar o mapa",
    loadVideo: "Carregar o vídeo",
    loadEmbed: "Carregar o conteúdo",
    embedNote: "Ao carregar, são enviados dados, como o seu endereço IP, para {host}.",
  },
};

export type StringKey = keyof typeof STRINGS.en;
export const LANGUAGES = Object.keys(STRINGS);

const lang = String((site as any).lang || "en").slice(0, 2).toLowerCase();
const dict: Record<string, string> = { ...STRINGS.en, ...((STRINGS as any)[lang] || {}), ...((site as any).strings || {}) };

/** Text for the site's language, with {placeholders} filled in. */
export function t(key: StringKey, vars: Record<string, string> = {}): string {
  return (dict[key] ?? key).replace(/\{(\w+)\}/g, (_m, k) => vars[k] ?? "");
}

/** Host name shown in privacy notes ("www.youtube-nocookie.com" → "YouTube"). */
export function embedHost(src: string): string {
  try {
    const h = new URL(src).hostname.replace(/^www\./, "");
    if (/youtube/.test(h)) return "YouTube (Google)";
    if (/google\./.test(h)) return "Google";
    if (/vimeo/.test(h)) return "Vimeo";
    if (/openstreetmap/.test(h)) return "OpenStreetMap";
    return h;
  } catch {
    return "";
  }
}

/** Every text the browser-side embed loader needs. */
export function embedStrings() {
  return { loadMap: t("loadMap"), loadVideo: t("loadVideo"), loadEmbed: t("loadEmbed"), embedNote: dict.embedNote };
}
