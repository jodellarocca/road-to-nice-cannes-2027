# Serveur privé — préparation du déploiement

Cette version conserve GitHub Pages comme mode historique. Le serveur Node héberge les mêmes fichiers et active le mode privé par runtime.js. Aucun secret ni fichier sportif n'est dans le dépôt. Le déploiement de la nouvelle version doit être confirmé par le contrôle de production.

## Déploiement Render

- Nouveau Web Service relié au dépôt, branche main.
- Runtime Node (22 ou supérieur). Build: npm install --ignore-scripts --no-audit --no-fund && npm test. Start: npm start. Health check: /health.
- Ne pas exposer les secrets dans le code, GitHub, une capture ou un chat.
- Variables à fournir uniquement dans les paramètres secrets du service :
  - GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET : client OAuth web Google. Redirection autorisée : URL HTTPS réelle du service + /auth/callback. Le scope demandé est openid email.
  - SESSION_SECRET : valeur aléatoire d'au moins 32 octets (générée localement ou par l'hébergeur).
  - GOOGLE_SERVICE_ACCOUNT_JSON : identifiants JSON d'un compte de service dédié, sans rôle IAM supplémentaire. Partager uniquement chaque feuille sportive privée avec l'adresse du compte de service (éditeur).
  - ROAD_ACCOUNTS_JSON : objet JSON email Gmail vérifié -> ID de son propre Google Sheets. Ne jamais associer deux personnes à la même feuille. Aucune inscription publique.
  - APP_ORIGIN : origine HTTPS du service, sans chemin. À défaut RENDER_EXTERNAL_URL.
- Vérifier l'API Sheets active dans Google Cloud. Révoquer les clés inutilisées et protéger les accès administrateurs.
- Le serveur signe les cookies de session 30 jours ; la session peut expirer ou être supprimée. Les accès sont vérifiés par la liste autorisée. La déconnexion retire le cookie local, la rotation de SESSION_SECRET invalide toutes les sessions. Aucun jeton Google utilisateur n'est stocké.
- Le proxy n'accepte que les plages explicitement prévues et les écritures RAW de validation/notes ou sauvegardes. Les secrets ne sont jamais envoyés au navigateur.
- Test avant migration : connexion autorisée, refus d'un compte non autorisé, lecture, écriture d'une journée, sauvegarde/restauration, vérification des données et des contrôles d'accès. Exporter ou sauvegarder les carnets locaux avant de changer d'origine. Ne supprimer l'ancienne icône qu'après validation.
- Strava n'est pas activé dans cette version. Il nécessitera sa propre autorisation OAuth et un stockage persistant sécurisé des jetons, avec respect des permissions et des conditions d'utilisation.

## Import de documents (6.2)
Le navigateur lit les fichiers localement, sans transfert du document au serveur. Word : tableau unique ; Excel : feuille visible unique, quatre colonnes sans cellules fusionnées ni formules ; PDF : texte sélectionnable uniquement, sans OCR. Le lecteur PDF.js est servi localement depuis la dépendance npm épinglée ; GitHub Pages seul ne fournit pas cet endpoint. Les fichiers non structurés nécessitent une correction manuelle avant prévisualisation. Seules les journées libres confirmées sont envoyées à l'API existante.

## Multimarques (6.4)
La version ajoute la sélection de plusieurs FIT/TCX/GPX et la lecture locale de l’archive Strava activities.csv en anglais, avec double colonne Distance cohérente (km/m), Moving Time en secondes, choix des dates locales et du sport avant confirmation. Les lignes incompatibles sont signalées. Maximum 20 activités par envoi, 100 dans une période CSV. Les résumés passent par l’API privée existante et le contrôle de doublons ; aucun tracé GPS ni fichier brut envoyé. Les imports restent manuels. La synchronisation Garmin actuelle n’est pas modifiée.

Strava OAuth futur : application enregistrée, accès de chaque athlète, jetons chiffrés côté serveur, scopes minimaux, gestion des webhooks et révocations, respect de l’accord API (y compris les restrictions relatives aux données d’autres athlètes et à l’IA). Aucun jeton ni secret dans le dépôt. Références : https://developers.strava.com/docs/authentication/ et https://developers.strava.com/docs/getting-started/. Apple Santé nécessite une intégration adaptée (pas d’accès HealthKit depuis cette PWA). COROS/Polar/Suunto : ne pas annoncer une connexion directe sans autorisation officielle.

## Publication 7.0
Les tests CI doivent réussir avant la mise à jour de main. Le workflow road-deployment vérifie ensuite sur le serveur Render public la version attendue, l’état de configuration, le lecteur PDF et le refus d’accès anonyme aux API privées. Il ne consulte ni ne modifie les carnets. Un résultat négatif impose de vérifier la configuration Render (branche main, auto-deploy, build et start) et ses logs. Les tests de production authentifiés avec les membres restent à réaliser dans leurs propres comptes. Revenir au commit stable via un nouveau commit de restauration (ne pas forcer main). Ne pas supprimer ni réinitialiser les Google Sheets ou les automatisations.

## Correctif 7.0.1 — lecteur PDF
Le contrôle de production 7.0 a confirmé la version et la configuration mais a reçu HTTP 404 sur le lecteur PDF. Build Render recommandé : `npm install --ignore-scripts --no-audit --no-fund --omit=optional && npm test`. Start : `npm start`. Un script prestart tente une installation bornée seulement si les deux fichiers PDF.js manquent ; sans scripts npm tiers ni secrets applicatifs transmis au processus. En cas d’échec, les autres modules restent disponibles. Si Render utilise `node server/server.mjs` directement, le prestart n’est pas exécuté : corriger le build dans le tableau de bord. Aucun CDN ni transfert de fichier sportif. `/health` expose seulement la disponibilité technique du lecteur, et l’import indique explicitement si le PDF est indisponible.

## Accès supporter (7.1)
Voir `server/TEAM.md` : ajouter la variable secrète `ROAD_SUPPORTERS_JSON` (tableau JSON d'adresses Gmail distinctes des sportifs), redéployer puis autoriser individuellement le partage depuis Équipe. Aucun nouveau Google Sheets ni secret OAuth nécessaire. Aucun accès actif tant que cette variable n’est pas configurée et qu’un sportif n’a pas consenti.

## Fiabilité 7.2
Rappels sportifs : déclenchement principal 7h15 et rattrapages toutes les 30 min jusqu’à 9h45 (heure Europe/Paris). Le serveur refuse les envois quotidiens hors de 7h15–10h59. Les registres de rappel, ressenti et nouvelles versions sont avancés après acceptation par le fournisseur push, pas avant ; une erreur de stockage après acceptation peut occasionner une répétition, atténuée pour le rappel quotidien par un Topic et tag datés. L’heure de réception ne peut pas être garantie par GitHub Actions, Render ou iOS. Le statut appareil indique le dernier rappel enregistré (les écritures antérieures à 7.2 pouvaient précéder l’envoi). Aucune modification du synchroniseur Garmin ni des données individuelles. Road affiche ses lectures Google confirmées, les dates de données et les erreurs distinctes. Les jalons restent calculés sur l’historique importé ; aucun objectif additionnel ni classement. Les explications de séance décrivent les catégories, non une reconstruction de l'intention du coach.

Un déploiement réussi pendant la plage matinale lance aussi un rattrapage contrôlé (sans double envoi déjà accepté), indépendamment du contrôle qualité. Les lectures périodiques du carnet sont suspendues lorsque l’onglet est masqué et sans modification ; les sauvegardes en attente restent traitées et la lecture reprend à la réouverture. Le verrouillage efface immédiatement l'historique de la session.

## Équipement et bilan mensuel (7.3)
La paire par défaut est facultative et s’applique aux activités RUNNING/TRAIL_RUNNING avec distance connue à partir de la date de réglage, selon un historique de règles datées (100 maximum). Les associations manuelles priment, une sortie peut être exclue et un changement ultérieur conserve les règles des dates antérieures. Aucun rapprochement sur le nom de l’activité, ni modification du synchroniseur Garmin. Les kilométrages automatiques sont calculés sur les activités chargées ; le compteur indique une lecture incomplète si l’historique est indisponible. Le bilan mensuel est calculé localement à partir des activités importées, dédupliquées par ID, et présente les résultats déclarés séparément. Les distances sont séparées par sport, durées et distances manquantes non imputées, mois actuel signalé en cours. Export PNG 1080×1350 et légende, uniquement sur action explicite, sans données de santé ou géolocalisation. Le PNG inclut au plus un résultat déclaré lorsque l’option est sélectionnée et l’espace disponible.

## ROAD Studio (7.4)
Identité éditoriale individuelle facultative dans `studio`, synchronisée avec le carnet privé et conservée par les sauvegardes. Aucun texte personnel dans les fichiers statiques ; profils neutres par défaut. Les modèles séance, bilan mensuel et réussite utilisent uniquement des champs sportifs minimaux, sans lieu, nom d’activité, trace, fréquence cardiaque ni données de récupération. Le texte personnel et les hashtags nécessitent une sélection explicite pour chaque visuel ; l'histoire privée n'est incluse que dans la légende sur option distincte. Export local PNG 1080×1350 ou 1080×1920, sans réseau ni publication automatique. Les jalons sont calculés sur l'historique importé ; résultats de compétition/test déclarés séparément. Le bilan mensuel 7.3 demeure disponible. Aucun changement Garmin ni planning.

## ROAD Studio photo (7.5)
Cinq compositions : classique, immersive, éditoriale, storytelling et fond transparent avec panneau de lecture. Images JPEG/PNG/WebP ≤15 Mo et 40 Mpx, réduites localement à 2400 px, cadrage réglable par zoom et position, voile sombre borné et adoucissement par rééchantillonnage. La capture utilise le sélecteur natif compatible du navigateur ; HEIC non accepté directement. Aucune photo ni réglage de photo dans le carnet, aucun upload. URL objet libérée après lecture ; photo, export en attente et aperçu invalidés sur changement de compte, retrait ou verrouillage. Le PNG est recomposé sans métadonnées originales. Les images peuvent elles-mêmes révéler des personnes/lieux : aperçu et export volontaires. Les contrôles et les trois modèles 7.4 sont conservés.

## Éditeur photo (7.6)
Éditeur plein écran à aperçu fixe et contrôles défilants, glisser directement sur la photo (un doigt/souris), format et réinitialisation accessibles. Les curseurs restent disponibles en mode manuel. Voile 0–90 %, 25 % par défaut avec dégradé local de lisibilité ; adoucissement réel par flou séparable, pas de mosaïque. Le canvas d’aperçu est effacé à la fermeture ou au verrouillage, sans téléversement. Les exports existants restent identiques en dimensions et en données.

## État des connexions (7.7)
La session Google vérifiée affiche le compte authentifié uniquement dans son espace privé, distingue session et lecture du planning, masque le bouton de connexion lorsqu’il est connecté et propose une actualisation sans OAuth supplémentaire. Une lecture d’activité confirmée n’est jamais présentée comme une liaison directe à une montre. COROS MCP officiel (https://support.coros.com/hc/fr/articles/53181619102996-D%C3%A9velopper-sur-COROS-MCP) : OAuth individuel, interrogation, pas de webhook. ICE-WATCH vers Apple Santé : HealthKit nécessite une application native autorisée, pas d’accès direct PWA. Aucun connecteur automatique supplémentaire n’est activé dans cette version ; aucun changement Garmin ni des consentements équipe/supporter.

### Import de résumés sportifs
Import local d’un tableau JSON (20 activités au maximum, schéma strict date, sport, seconds, km nullable, provider) ; génération des identifiants par hash, aperçu puis consentement, même contrôle de doublons et relecture serveur que l’import fichier. Aucun accès automatique, jeton externe, note, GPS ou donnée de santé. Le coach ne doit fournir que des données réellement lues. L’import reste explicitement manuel.

## États et sauvegardes (7.8)
Le carnet distingue chargement, prêt sans sauvegarde datée, synchronisé, modifications en attente, enregistrement, erreur et conflit. La dernière sauvegarde datée est issue de la réponse du serveur, et effacée à la déconnexion. Synchroniser maintenant relit le carnet lorsqu’il est propre, ou enregistre les modifications en attente. Aucun changement de format, de planning ou d’automatisation Garmin. Les sauvegardes JSON et la restauration restent disponibles.

Les notifications distinguent autorisation système, abonnement serveur vérifié, état non confirmé et test accepté. Le dernier essai enregistré n’est pas assimilé à une réception. Les préférences affichent l’état du carnet, sans prétendre qu’une écriture en attente est déjà sauvegardée. Les réponses d’opérations d’un ancien compte sont ignorées ; aucune modification des déclencheurs ou du protocole push serveur.

Les imports de résumés coach présentent un état de validation/envoi/résultat. En cas d’interruption, les éléments non confirmés sont conservés dans le champ de saisie local pour nouvelle vérification ; les doublons restent contrôlés côté serveur.

## Formulaires mobiles (7.9)
Système de styles commun aux champs, zones de texte, sélecteurs natifs, fichiers, cases à cocher et boutons de validation (thèmes clair/sombre, focus visible, tailles tactiles). Les choix courts explicitement sélectionnés utilisent des cartes tactiles reliées au select natif d'origine : valeurs et événements conservés, remise à zéro, désactivation et lecture privée respectées. Les menus longs, dates, heures, fichiers et listes dynamiques restent des contrôles natifs. RPE : grille tactile 0–10, libellé et validation explicite, brouillon local à l'interface et réinitialisation sur verrouillage. Aucun changement de format, de données personnelles ou d'automatisation.

### 7.9.1 — Choix réellement illustrés
Pictogrammes SVG intégrés aux cartes courtes (aucun service d’images externe), quatre visages du ressenti, repères de sensations musculaires, RPE avec valeur visible et bandes d’intensité, quatre colonnes sur petits écrans pour garder des cibles tactiles. Notes de séance avec aide de saisie. Valeurs, événements, consentements et mécanismes de sauvegarde inchangés. Tests navigateur sur DOM réel et dimensions ; pas une validation physique iPhone.

### 7.9.2 — État du coach ChatGPT
Le coach local ROAD, la lecture du planning et la récupération du lien individuel ont des états distincts. L’autorisation Google Drive du ChatGPT personnel demeure externe et non vérifiable par ROAD. Le lien n’est pas une preuve de connexion : le test copiable demande une lecture réelle du planning sans modification. Les liens sont effacés en cas de réponse non confirmée ou de verrouillage du compte. Aucun jeton ChatGPT, partage automatique, changement de modèle de données ou de programme.

### 7.9.3 — Répertoire ROAD
Accès global placé avant le contenu de chaque vue, répertoire organisé selon les huit rubriques, recherche par mots-clés ou nom de rubrique, raccourcis de début de page sans modifier l'organisation des données. Les liens ouvrent les groupes imbriqués. Aucun changement de programme, d'autorisation, de stockage ou d'automatisation. La 7.9.3 inclut la clarification ChatGPT 7.9.2 testée précédemment.
