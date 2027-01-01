import type { LocalizedText, SiteConfig } from '../shared';

/** approved by the owner on 2027-01-01 (docs/simulator-datenschutz-entwurf.md); wording only changes with approval (hard rule 3) */
const privacyAddendum: LocalizedText = {
  de:
    '<h4>Simulator (nur diese Seite)</h4>' +
    '<p><strong>Ihr Projekt:</strong> Ihre Zeichnung und ein von Ihnen gewähltes Foto speichert die Seite im Local Storage Ihres Browsers, damit sie beim nächsten Besuch erhalten bleiben (§ 25 Abs. 2 Nr. 2 TDDDG). Beides wird nicht an uns oder Dritte übertragen, solange Sie keinen Link zum Teilen erstellen. Über „Projekt“ können Sie das Foto entfernen oder leer neu beginnen.</p>' +
    '<p><strong>Teilen per Link:</strong> Wenn Sie „Link erstellen“ wählen, sendet Ihr Browser Ihre Zeichnung mit allen Einstellungen und Namen an unseren Server wled-api.myhome-control.de (Hoster: Alfahosting GmbH, Halle (Saale)). Ihr Foto wird nur mitgesendet, wenn Sie das eigens ankreuzen; Aufnahmeort und andere Bilddaten werden entfernt. Unser Server speichert das Projekt bei GitHub Inc., USA, im öffentlichen Repository <a href="https://github.com/wled-development/wled-simulator-store">https://github.com/wled-development/wled-simulator-store</a>. Es ist dort <strong>für jeden einsehbar</strong> und bleibt ohne zeitliche Begrenzung gespeichert. Auf Wunsch löschen wir es dort; schreiben Sie dazu an die im Impressum genannte E-Mail-Adresse und nennen Sie den Link. Im Verlauf des Repositorys, in Zwischenspeichern und in Kopien Dritter kann es danach weiter vorhanden sein.</p>' +
    '<p>Dabei wird Ihre IP-Adresse technisch an unseren Server übermittelt; an GitHub geben wir sie nicht weiter. Zum Schutz vor Missbrauch speichert unser Server eine mit einem Geheimwert gebildete Prüfsumme der IP-Adresse mit den Zeitpunkten der Anfragen. Sie wird nach einer Stunde nicht mehr verwendet und bei der nächsten Anfrage eines beliebigen Besuchers gelöscht. Rechtsgrundlagen sind die Ausführung des von Ihnen gewünschten Dienstes (Art. 6 Abs. 1 lit. b DSGVO) und unser berechtigtes Interesse am Schutz vor Missbrauch (Art. 6 Abs. 1 lit. f DSGVO).</p>' +
    '<p><strong>Geteilte Projekte öffnen:</strong> Öffnen Sie einen solchen Link, lädt Ihr Browser das Projekt direkt von GitHub (raw.githubusercontent.com). Dabei erhält GitHub Ihre IP-Adresse (Rechtsgrundlage Art. 6 Abs. 1 lit. b DSGVO; zur Übermittlung in die USA siehe oben).</p>',
  en:
    '<h4>Simulator (this site only)</h4>' +
    '<p><strong>Your project:</strong> The page stores your drawing and a photo you have chosen in your browser\'s local storage, so that they are still there on your next visit (Section 25(2) no. 2 TDDDG). Neither is transmitted to us or third parties unless you create a link for sharing. Via "Project" you can remove the photo or start empty.</p>' +
    '<p><strong>Sharing by link:</strong> When you choose "Create link", your browser sends your drawing with all settings and names to our server wled-api.myhome-control.de (host: Alfahosting GmbH, Halle (Saale), Germany). Your photo is only sent if you tick it separately; the place and other picture data are removed. Our server stores the project at GitHub Inc., USA, in the public repository <a href="https://github.com/wled-development/wled-simulator-store">https://github.com/wled-development/wled-simulator-store</a>. It is <strong>visible to anyone</strong> there and stays stored without a time limit. We delete it there on request; please write to the e-mail address given in the imprint and name the link. It may still exist afterwards in the history of the repository, in caches and in copies made by third parties.</p>' +
    '<p>Your IP address is transmitted to our server for technical reasons; we do not pass it on to GitHub. To prevent misuse, our server stores a checksum of the IP address, formed with a secret value, with the times of the requests. It is no longer used after one hour and is deleted with the next request of any visitor. Legal bases: performance of the service you requested (Art. 6(1)(b) GDPR) and our legitimate interest in preventing misuse (Art. 6(1)(f) GDPR).</p>' +
    '<p><strong>Opening shared projects:</strong> When you open such a link, your browser loads the project directly from GitHub (raw.githubusercontent.com). GitHub receives your IP address (legal basis Art. 6(1)(b) GDPR; for the transfer to the USA see above).</p>',
};

export const site: SiteConfig = {
  tool: 'simulator',
  title: { de: 'WLED Effekt-Simulator', en: 'WLED Effect Simulator' },
  languages: ['de', 'en'],
  legal: { privacyAddendum },
  // switched on with the go-live (step S8)
  counter: false,
};

/** one colour per letter (G-35), taken from the sequence of the other sites */
export const titleColors = [
  'red',
  'orange',
  'darkblue',
  'blue',
  'violet',
  'deeppink',
  'darkmagenta',
  'mediumblue',
  'orangered',
  'dodgerblue',
  'darkgreen',
  'crimson',
  'magenta',
  'seagreen',
  'orangered',
  'blue',
  'deeppink',
  'darkgreen',
  'violet',
  'mediumblue',
] as const;
