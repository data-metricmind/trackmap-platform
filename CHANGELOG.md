# TrackMap — CHANGELOG

## v0.38.1 (2026-12-24) · Le rapport parle le métier du client

- Première page du rapport : une ligne « Pour vous » par priorité, dans les mots du métier (réservations pour un parc, demandes et souscriptions pour un assureur, ventes pour une boutique, demandes de contact, créations de compte).
- Mail d'approche : objet et introduction adaptés de la même façon. Les constats cités ne changent pas d'un mot.
- Type de site visible et modifiable en haut de la page d'audit. S'il n'est pas sûr, TrackMap ne devine pas : le texte général reste.
- La typologie d'une liste CSV importée est utilisée.
- Un nouveau scan reprend les tests guidés déjà faits sur le même site depuis moins de 30 jours ; le rapport indique alors leur date.
- Aucun constat, niveau ou statut ne dépend du type de site.

## v0.38.0 (2026-12-24) · Tests guidés

- Nouvelle entrée « Tests guidés » : tu fais les actions importantes dans une fenêtre et TrackMap coche ce qu'il voit partir, en direct.
- Six types de site, définis à partir des sites déjà analysés : assurance / banque / crédit, tourisme / loisirs, e-commerce, immobilier / service / B2B, logiciel / compte en ligne, marque / média. Chacun a son parcours principal (devis, réservation, achat, contact, création de compte, contenu) et des parcours en plus.
- Un site peut avoir plusieurs parcours testés, par exemple achat et contact : chacun garde son résultat et son tableau dans le rapport.
- Les sites déjà faits sont classés d'avance (`config/typologies.json`). Pour un nouveau site, TrackMap propose un type avec sa raison, et retient ton choix.
- Quatre résultats, jamais confondus : Vérifié, Alerte (envoi absent, en double ou incomplet), À vérifier (un événement inconnu ou un envoi non lisible au même moment), Non testé (aucune conclusion).
- Bouton « C'est fait » : à cliquer quand une ligne ne se coche pas après l'action. Sans lui, TrackMap n'affirme jamais qu'un envoi manque.
- Piano Analytics est maintenant lu pendant les tests. Pour un autre outil connu mais non lisible, le résultat est « À vérifier ».
- Envoyer un formulaire ou acheter crée un vrai contact ou une vraie commande : l'écran le rappelle, à faire seulement avec l'accord du client.
- Les résultats alimentent le tableau « Parcours de conversion » du rapport. Une étape faite sans aucun envoi devient un constat « à confirmer » : dans le rapport, jamais dans le mail.
- Rapport : la limite « aucun formulaire rempli » n'apparaît plus quand un test en a envoyé un.
- Preuves détaillées : Meta sans identifiant d'événement est « À vérifier », comme dans le constat (c'était « À corriger »).

## v0.37.48 (2026-12-24) · Une interface plus claire

- Une règle d'écran unique, écrite dans docs/VOCABULAIRE.md : une seule flèche, à droite, seulement sur ce qui se replie ; un seul bouton vert par écran ; la couleur pour les statuts ; pas d'icône décorative ; chaque information une seule fois.
- Menu à plat, sans groupes à ouvrir : Pré-diagnostic, À venir, Outils. Les plans et parcours enregistrés sont dans « Plans de marquage ».
- Sites (ancien « Suivi des sites ») : lignes plus courtes. L'état s'affiche seulement s'il y a un problème, les actions secondaires sont dans le détail de la ligne.
- Page d'audit : le combo cible d'abord, puis « À corriger en premier », « Outils du site » et « Ce qu'ils font ». La même action n'est plus écrite à trois endroits. Les paliers de collecte, qui ne concernent que l'étape 4, sont rangés dans ses constats au lieu d'être sous les 4 étapes. Le mail d'approche est dans « Autres actions ».
- Nouveau pré-diagnostic : une adresse et un bouton. Les options et le mode d'emploi se déplient.
- Agence et offres : les constats qui déclenchent une offre sont repliés.
- Évolution entre deux audits : l'ancien score du combo cible est retiré.
- Le rapport client, le mail et les constats ne changent pas.

## v0.37.47 (2026-12-23) · L'essentiel d'abord

- Rapport client : nouvelle première page « L'essentiel », à lire en 30 secondes. Les 4 étapes et leur statut, 3 points au plus à corriger en premier, les outils du site et ce qu'ils font avant le choix, après un refus et après acceptation. Présente aussi dans la version courte.
- Page d'audit : trois réponses en haut (Qui est là ? Que font-ils ? Que corriger en premier ?), puis le combo cible. Le reste est rangé dans « Aller plus loin », rien n'est supprimé.
- Suivi des sites : coche plusieurs sites et télécharge leurs rapports en PDF d'un coup, en version complète ou courte (20 au maximum). Un seul rapport : un PDF. Plusieurs : un fichier .zip. Les constats écartés à la relecture n'y figurent pas.
- Menu : Pré-diagnostic, À venir, Plans de marquage (replié), Réglages. « À venir » explique ce qui est prévu (tests guidés, audit connecté, priorités par IA, évolution mensuelle) et ce que tu peux déjà faire en attendant.
- Relecture avant envoi : un point d'attention écarté sort aussi de la première page.
- Aucun nouveau verdict : mêmes constats, présentés autrement.

## v0.37.46 (2026-12-23) · Tester TrackMap sur un serveur (facultatif)

- `deploy/gcp.sh` : crée une machine Google Cloud à Paris, y installe TrackMap, ouvre un accès privé, l'arrête ou la supprime. Aucun port ouvert sur Internet, arrêt automatique chaque nuit. Mode d'emploi : `deploy/README.md`.
- `deploy/gcp.sh scanner` : le serveur refait tout seul tes 10 derniers sites scannés en local, avec les mêmes pages.
- `deploy/gcp.sh comparer` : compare site par site les scans du serveur et ceux de ton ordinateur (identique, écart, bloqué).
- Sur un serveur sans écran, le navigateur visible est ignoré et l'enregistrement d'un parcours renvoie vers l'installation locale.
- Rien ne change pour l'usage en local.

## v0.37.45 (2026-12-23) · Échéances à venir et veille intégrée

- Rapport et page d'audit : nouvelle section « Échéances à venir », affichée seulement si le site est concerné. Ce sont des informations, pas des constats : rien dans le mail, ni dans le statut des étapes, ni dans le potentiel.
  - 11 janvier 2027 : adresse IP complète transmise aux outils publicitaires de Google par un conteneur server-side (sites avec un relais server-side).
  - 1er février 2027 : adresse IP de Google Analytics utilisable par Google Ads en Europe (sites avec les deux outils, si les comptes sont liés).
  - Sans date précise : balise Google chargée par le script de Google Tag Manager, installation que Google ne prendra plus en charge.
- Les deux dates viennent d'e-mails de Google rapportés par la presse : le rapport le dit et donne les liens.
- Outils de résolution d'identité reconnus (LiveRamp, ID5, Audigent, Unified ID 2.0, Permutive), avec une note sur leur blocage par Safari 27.
- Plan de marquage GA4 : rappel sur `transaction_id` identique dans toutes les sources, et alerte si le remboursement n'est pas nommé « refund ».
- Sources mises à jour (veille du 15/12). Les audits existants sont à ré-analyser pour relever les nouveaux outils.

## v0.37.44 (2026-12-23) · Le combo cible en une ligne

- Page d'audit : le « Combo cible » remplace les 4 grandes cartes, qui répétaient « Constats par étape ». Une ligne par étape : statut, constat principal, nombre d'autres constats.
- Paliers de la collecte : domaine tiers, sous-domaine du site, même infrastructure, même origine, avec « vous êtes ici » et la cible (même infrastructure, celle qui garde l'identifiant au-delà de 7 jours sur Safari). Lu sur les envois de l'outil de mesure principal ; les autres outils sont signalés s'ils sont à un autre palier. Aucun envoi observé : aucun palier affiché.
- La prochaine étape passe sous le combo ; ce qui est attendu à chaque étape se déplie en bas.
- Quand l'acceptation n'a pas été observée, l'en-tête dit « publicité non vérifiée » au lieu de « aucune balise publicitaire ».
- Le rapport client et le mail ne changent pas.

## v0.37.43 (2026-12-23) · Rien de vert sans preuve, Meta, mêmes offres partout

- Une étape n'est plus « En place » ou « Sans objet » quand la situation dont elle dépend n'a pas été observée de façon fiable (acceptation non enregistrée, refus non testé, import partiel) : elle passe « À vérifier », sur la page d'audit comme dans le rapport. Cas Cofidis du 24/11 : le rapport annonçait le Consent Mode en place alors que l'acceptation n'avait pas été prise en compte.
- Meta « pas de déduplication » : relevé seulement si le pixel et la passerelle Conversions API sont tous deux visibles, sans identifiant commun (Moyen). Sans envoi serveur visible, le point devient « API Conversions à confirmer » (Faible) et ne sort plus dans le mail. Avant, la règle était inversée.
- « Préparer le rendez-vous » : nouvelle question quand Meta est présent : « Vos conversions Meta passent-elles par le navigateur, le serveur ou les deux ? ».
- Offres : 2 au plus, les mêmes et dans le même ordre sur la page d'audit, dans le rapport, dans le suivi (et ses exports) et dans le mail.
- Tests : nouvelles règles de cohérence (`test/rules.js`, incluses dans `npm test`), et tests lancés automatiquement sur GitHub à chaque demande de fusion.
- Code : poids des niveaux, ordre des étapes et choix des offres définis une seule fois ; l'état de Meta est un code, plus une phrase relue par le rapport.

## v0.37.42 (2026-12-18) · Étapes lisibles d'un coup d'œil

- Page d'audit, « Constats par étape » : chaque étape devient un bloc encadré, avec un liseré à gauche et un bandeau de titre teinté selon son statut (rouge Prioritaire, orange À traiter, gris À vérifier, vert En place).
- Synthèse du rapport : même liseré de couleur à gauche de chaque étape ; un bloc n'est plus coupé entre deux pages à l'impression.

## v0.37.41 (2026-12-18) · Tests : contrôles critiques et jeu réservé

- `npm test` affiche d'abord les contrôles critiques et leur détail : constats attendus présents, faux positifs évités, détail des constats, verdicts Consent Mode, scénarios, rapports sans méthode ni emoji, attentes documentées. C'est le chiffre à citer, plus le total.
- Chaque attente de test doit avoir sa raison écrite (champ « note »), contrôlée à chaque passage.
- Jeu réservé (`test/holdout/`, `npm run test:holdout`, inclus dans `npm test`) : 5 vrais scans (beauté, sport en streaming, marque alimentaire, santé au Royaume-Uni, loisirs) jamais utilisés pour corriger ; seules les règles valables pour tous les rapports y sont vérifiées.
- Retrait des contrôles du pré-score de maturité, qui n'est plus affiché.

## v0.37.40 (2026-12-18) · Le radar : détecté, à faire, offre liée

- Synthèse du rapport : une étape par bloc, de la plus urgente à la moins urgente (règle du 14/12) : ce qu'on a constaté, ce que ça implique, ce qu'il faut faire, notre accompagnement. Les étapes en place tiennent en une ligne à la fin. Remplace le tableau à quatre colonnes.
- Page d'audit : « Constats par étape » remplace la liste à plat. Chaque étape reprend ses constats (dépliables), ce qu'il faut faire et l'offre liée ; chaque offre n'apparaît qu'une fois, à l'étape du premier constat qui la déclenche.
- Collecte first-party : « Ce que ça change » (visites mieux comptées et attribuées, signaux publicitaires plus complets, une partie des envois bloqués récupérée selon l'audience) et « Ce que ça ne change pas » (les visiteurs qui refusent restent non mesurés, pas de hausse mécanique des visites), sur la page d'audit et dans le rapport.
- Offre par défaut « Collecte first-party et server-side » reformulée sans promesse de volume. Un profil agence déjà enregistré garde sa propre formulation : à reprendre dans Réglages si besoin.
- « Préparer le rendez-vous » : nouvelle question « Qu'attendez-vous du server-side ? » pour cadrer l'attente.

## v0.37.39 (2026-12-14) · Gravité d'abord, repères CNIL sourcés, synthèse allégée

- Règle de priorité écrite (docs/VOCABULAIRE.md) : la gravité passe d'abord, quelle que soit l'étape ; à gravité égale, l'ordre du parcours départage. C'était déjà le calcul de la prochaine étape, il est maintenant documenté avec les critères Élevé / Moyen / Faible.
- Rapport, Conformité : quand un outil est actif avant le choix ou après refus, ligne « Repères CNIL » avec des décisions publiées par la CNIL et leur lien : Shein 150 M€ (septembre 2025, cookies publicitaires dès l'arrivée et après refus), Fnac 7 M€ (octobre 2026, refus non respecté dans l'application), 38 sanctions en procédure simplifiée entre juin et octobre 2026. Quand la collecte est sans base légale, l'implication cite l'exemple Shein. Rien dans le mail.
- Synthèse du rapport : les encadrés de couleur par étape sont retirés (ils répétaient la colonne Statut du tableau).
- Rapport : « ping sans cookie » devient « envoi sans cookie » partout.

## v0.37.38 (2026-12-10) · Mesure du critère de la phase 1

- Chaque « Valider avant envoi » est noté dans un journal local (output/validations.jsonl, jamais versionné) : site, version, mail retouché ou non, constats, points d'attention et recommandations retirés, temps de relecture (de la première ouverture de la relecture à la validation) et temps depuis le scan.
- Suivi des sites : bandeau « Critère de la phase 1 : X / 10 audits d'affilée envoyés sans correction du mail », avec le nombre d'audits validés et corrigés, la relecture médiane et le détail des 10 dernières validations. « Corrigé » = mail retouché à la main ou constat retiré. Une seule ligne compte par audit (la dernière validation).
- Les audits validés avant cette version ne sont pas comptés.

## v0.37.37 (2026-12-07) · Plans et parcours, suivi lisible

- Nouvelle page « Plans et parcours » (Missions) : tous les plans de marquage (site ou brief) et parcours enregistrés, avec recherche ; le menu n'en montre que les plus récents et renvoie vers cette page (« voir tous »).
- Menu Missions plus clair : « Plans et parcours », « Nouveau plan depuis le site », « Nouveau plan depuis un brief », « Enregistrer un parcours ».
- Suivi des sites : la colonne des boutons (Audit, Valider, ↻) ne déborde plus de la carte.

## v0.37.36 (2026-12-07) · Plans de marquage de retour dans le menu

- Le bas du menu affiche toujours les audits récents (5) et les plans de marquage (4) et parcours (3) les plus récents, avec un lien vers les plus anciens. Dans les pages Missions, les plans et parcours passent en premier.

## v0.37.35 (2026-12-07) · Navigation : audits au premier plan

- Menu : le bas du menu suit la page. En prospection, « Audits récents » (les 6 derniers, un par site, lien vers le suivi pour les autres) ; les plans de marquage et parcours n'apparaissent plus que dans les pages Missions. Plus de note sur 12 dans le menu.
- Suivi des sites : bouton « Audit » sur chaque ligne, sans avoir à déplier la ligne.
- Page d'audit : lien « ← Suivi des sites » en haut, et bouton « ✉ Mail » à côté de « Rapport client » et « Valider avant envoi » (mail d'approche prêt à copier dans Outlook). La page « Valider avant envoi » renvoie aussi au suivi.

## v0.37.34 (2026-12-07) · Arrêter n'importe quelle analyse

- Toute analyse lancée peut être arrêtée depuis sa page de suivi : scan et ré-analyse (comme avant), et désormais plan de marquage par objectif (events), plan depuis un brief et import de HAR (bouton « Arrêter l'analyse », deux clics pour confirmer). Rien n'est enregistré ; si l'outil ne s'arrête pas de lui-même, il est coupé après 8 secondes.
- Le parcours enregistré garde son bouton « Terminer l'enregistrement », qui enregistre ce qui a été parcouru.

## v0.37.33 (2026-12-07) · Preuves détaillées : une carte par ligne, perte cohérente

- « Perte estimée » et « Preuves cookies » ne sont plus côte à côte : une carte par ligne, comme le reste des preuves.
- « Perte estimée » devient « Perte estimée : calcul et hypothèses », présentée comme le détail de « Ce que la mesure ne voit pas » et alignée sur elle : plus de « ≈ 0 % perdu » pour un outil qui mesure aussi les refusants (« aucune, mesure aussi les refusants »), ni pour GA4 en Consent Mode Advanced (« non chiffrable sans accès, modélisation GA4 »). La phrase GA4 en double sous le tableau disparaît, la conformité n'y est plus commentée, « mode C » renvoie au tableau « Mode de collecte par outil ».
- Preuves cookies : « Pings sans cookie » devient « Envois sans cookie avant tout choix ». Plus de tiret long dans les fourchettes (« 20 % à 35 % »).

## v0.37.32 (2026-12-07) · Page d'audit : constaté d'abord

- Cartes du parcours cible : chaque carte dit d'abord ce qui a été constaté sur le site (« Constaté : … », comme la synthèse du rapport), puis les constats, puis la cible en gris (« Cible : … »). Avant, la cible était affichée seule et se lisait comme un constat. Le statut est toujours sur sa propre ligne, sous le titre, sur les quatre cartes.
- Consent Mode : quand l'état par défaut est bien déclaré, la synthèse commence par « État par défaut constaté : consentement déclaré dès l'arrivée », puis le mode par balise ; le mode Advanced reste « à valider avec votre DPO ».
- « Visiteurs qui refusent et Safari » devient « Ce que la mesure ne voit pas », en deux blocs séparés : ce que fait chaque outil quand le visiteur refuse et ce que ça change dans les rapports (la conformité reste à l'étape Conformité), puis Safari / iOS, qui touche aussi les visiteurs qui acceptent.

## v0.37.31 (2026-12-07) · Textes du rapport en langage client

- Synthèse du rapport réécrite pour un lecteur non expert, orientée conséquence : « Un outil collecte dès l'arrivée, avant tout choix du visiteur (Piano Analytics) ; il continue après « Tout refuser » », « Les balises Google attendent le choix du visiteur (mode Basic) », « Les données partent directement chez les éditeurs, sans relais sur votre domaine », « API Conversions Meta sans identifiant de déduplication ». Fini « pings », « par défaut », « relais first-party », « signal(aux) ».
- Chaque impact dit ce que le client perd : campagnes Google Ads moins bien optimisées, performance Meta surévaluée, visiteurs Safari comptés comme nouveaux après 7 jours, visites payantes sans leur source, décisions de test moins sûres. Singulier et pluriel accordés (« cet outil est configuré »).
- Offres proposées dans l'ordre du parcours cible (conformité, Consent Mode, signaux, collecte, performances), celles portées par un constat élevé ou moyen d'abord. Version des rapports 0.37.31.

## v0.37.30 (2026-12-06) · Menu et pages

- Menu : « Prospection » ne garde que « Suivi des sites » et « Nouvel audit ». « Nouvel audit » réunit le scan et l'import de HAR (deux onglets sur la même page). « Réglages » passe en bas du menu : profil agence et offres, et utilisateurs pour l'administrateur (ex-groupe « Administration »).
- La fiche CRO devient « Préparer le rendez-vous » (Autres actions de l'audit), page interne jamais envoyée : où en est le site sur le parcours cible (mêmes statuts que la page et le rapport), ce que nous proposons par étape, questions de cadrage pour chaque étape à traiter, puis questions CRO, mesurabilité des tests, poids des balises et dossier UX seulement si un outil de test est en place. La note de maturité sur 5 disparaît.
- Typographie : plus aucun tiret long (— ou –) dans le rapport client, le mail, la page « Préparer le rendez-vous » et l'interface (titres « Audit … : domaine », « Axe 1 : Conformité », « 20 à 35 % », sources citées). Un contrôle automatique le vérifie sur les 24 scans de test. Version des rapports 0.37.30.

## v0.37.29 (2026-12-06) · Rapport découpé par étape (aucun changement visible)

- core/report.js passe de 890 à environ 250 lignes et devient un enchaînement lisible : les 4 étapes du parcours cible, puis performances et tests, puis parcours de conversion, puis statut des étapes. Fini les fonctions empilées les unes sur les autres.
- Nouveau dossier core/report/ : util.js (outils partagés), un fichier par étape (conformite.js, consent-mode.js, signaux.js, collecte.js), perf.js, parcours.js, statuts.js, render.js (rendu HTML), review.js (relecture avant envoi).
- Constats, offres, mails et rapports identiques sur les 24 scans de test (vérifié sortie par sortie).

## v0.37.28 (2026-12-06) · Une langue, une couleur

- Le parcours cible en 4 étapes (conformité, Consent Mode, signaux de conversion, collecte first-party, plus « Performances et tests » en complément) est maintenant le seul découpage, partout : page d'audit, synthèse et sections du rapport client, recommandations, déclencheurs d'offres du profil, suivi. Fini les 5 axes du rapport et les 6 axes du profil (« Autres constats » rangés dans une étape).
- Une seule échelle : Élevé = Prioritaire (rouge), Moyen = À traiter (orange), Faible ou à confirmer = À vérifier (gris), aucun constat = En place (vert). Une étape prend la couleur de son pire constat. « Faible » n'est plus en vert dans le rapport ; les contrôles techniques perdent leurs émojis.
- Rapport client : la synthèse reprend exactement les statuts de la page d'audit, dans l'ordre du parcours, et sa phrase d'ouverture en découle (« Aucun point prioritaire. À traiter : conformité et collecte first-party »). Plus de « aucun point bloquant » quand une étape est à traiter. Ordre fixe quel que soit l'angle du profil.
- Suivi : la colonne « Constat principal » devient « Prochaine étape », avec son statut et son action.
- Page d'audit : espace sous les offres, bloc « Approfondir » (parcours, events par objectif, conteneurs) avant les preuves détaillées.
- docs/VOCABULAIRE.md : référence des étapes, de l'échelle et des mots à employer.
- Version des rapports 0.37.28 : les rapports déjà envoyés seront signalés « corrigé depuis ». Les scans n'ont pas besoin d'être refaits.

## v0.37.27 (2026-12-06) · Page d'audit unique : parcours cible, constats lisibles

- Page d'audit en une seule vue, sans onglets « Prospect » / « Détails techniques », qui affichaient deux moteurs aux verdicts parfois contradictoires. Tout part maintenant des constats du rapport.
- **Parcours cible** en 4 étapes, dans l'ordre où on les traite avec le client : conformité, Consent Mode, signaux de conversion, collecte first-party (relais sur l'infrastructure du site, reverse proxy ou Google Tag Gateway). Chaque étape est « à traiter », « à vérifier », « en place » ou « sans objet », avec la prochaine étape et son action. Remplace la note « combo cible ».
- **Constats** dépliables : observé (la preuve), impact (ce que ça change pour le client) et action, en une phrase chacun. Impact et action sont dans le registre (core/findings.js) pour les 40 constats.
- **Visiteurs qui refusent et Safari** remplace les cartes « Visites non mesurées ≈ 0 % » et « outils qui collectent quand ils ne devraient pas ». Un ping sans cookie (Consent Mode Advanced) n'est plus présenté comme une visite « non perdue » : il n'est compté que si la modélisation de la propriété GA4 est active. Un outil qui collecte sans consentement est « conforme seulement s'il est exempté », plus « ne devrait pas ».
- Contrôles techniques, perte estimée, cookies, mode de collecte, origine des tags et preuves réseau : repliés en bas de page.
- Piano Analytics reconnu quand il collecte sur le domaine du site par un autre chemin (ex. metrics.aesio.fr/pa).
- Identifiant GA4 fictif (G-12345678) envoyé à un relais server-side : contrôle « à vérifier » (le relais renseigne la vraie propriété), plus « à corriger ».
- Version d'analyse 0.37.27 : les audits existants sont marqués « à ré-analyser » (Piano et contrôles mis à jour). Le rapport client ne change pas.

## v0.37.26 (2026-12-05) · Registre unique des constats, garde-fou du mail

- Chaque constat est défini une seule fois, dans core/findings.js : libellé client, axe, poids sur les campagnes, niveau de preuve et phrase du mail. Avant, il fallait le déclarer à trois endroits (rapport, profil, mail). core/findings-perf.js est fusionné dans ce registre.
- Garde-fou du mail : un constat « à confirmer » (API Conversions Meta, conversions améliorées Google Ads, aucune conversion vue sur les pages visitées, risque de clignotement, absence d'outil de test) reste dans le rapport mais ne sort plus jamais dans le mail d'approche. Seuls les constats prouvés par une requête, un cookie ou un paramètre relevé y entrent.
- Nouveau contrôle automatique (test/registry.js, lancé par npm test) : registre complet, déclencheurs d'offres connus, aucun constat produit hors registre, aucun constat à confirmer dans le mail.
- Mêmes constats, mêmes mails et mêmes rapports sur les 24 scans de test (vérifié sortie par sortie).

## v0.37.25 (2026-12-04) · Passage à Git, documentation

- Le code passe sous Git (dépôt privé) : les mises à jour se font désormais par `git pull`, plus par scripts apply. Les anciens scripts apply-v*.js, les dossiers backup-* et patches/ sont rangés hors du dossier, dans ../trackmap-archives/.
- README réécrit (installation, lancement, mise à jour, où sont les données) et nouveau docs/ARCHITECTURE.md (modules, flux, règles à ne jamais casser, ajout d'un constat, tests, livraison, dette connue).
- package.json : `npm test` lance la non-régression ; point d'entrée cli/server.js.
- Aucun changement de comportement : mêmes scans, mêmes rapports, 360 contrôles verts.

## v0.37.24 (2026-12-03) · Corrections relevées sur Aesio, parcours de devis

- Outil de test chargé avant le choix mais qui attend le consentement (Kameleoon : engine.js servi par <code site>.kameleoon.eu, aucun envoi vers les serveurs de données) : « attend le consentement », plus « actif sans choix du visiteur ». Le constat et la recommandation « Conditionner l'outil de test » ne sortent plus à tort, ni dans le mail.
- GA4 envoyé à un relais server-side avec un identifiant fictif (G-12345678) : identifiant générique signalé (« la propriété réellement alimentée est renseignée dans le relais »), plus affiché comme identifiant de la propriété.
- Pings sans cookie de GA4 vers le relais du site : « vers le relais server-side du site, qui peut les transmettre à Google », plus « chaque page vue est transmise à Google ».
- Pings /ccm/collect de la balise Google vers Google avant le choix alors que la balise Google Ads attend le choix : dit explicitement (séquence, conséquences, point d'attention), plus « Google Ads n'envoie rien ».
- Identifiant Google Ads lu dans le chemin des envois (viewthroughconversion/<id>/) : « Google Ads AW-… », plus « identifiant masqué ».
- Parcours de conversion : étapes de formulaire, de devis et de souscription reconnues (form_start, quote_start, quote_step, quote_complete, et les noms <parcours>_entree / _parcours / _confirmation, ex. mcf_lead_entree, wcb_entree). Le type du parcours se lit dans le dataLayer et la mesure d'audience, plus sur un seul envoi publicitaire (un InitiateCheckout Meta ne fait plus d'un assureur un site e-commerce). Formulaire non envoyé : « confirmation non testée ».
- Rapports à régénérer (version des rapports 0.37.24) : les scans n'ont pas besoin d'être relancés.
- Tests : 360 contrôles sur 24 scans (Aesio et un parcours de devis ajoutés).
## v0.37.23 (2026-11-26) · Parcours de conversion

- Audit ▸ Autres actions ▸ Approfondir ▸ « Enregistrer le parcours de conversion » : une fenêtre s'ouvre, le consultant accepte le bandeau et fait le chemin (fiche produit, panier, début de commande, sans payer ; ou formulaire avec des données de test), puis ferme la fenêtre. Le parcours est rattaché à l'audit (captures/<id>/journey.json) et l'interface revient sur l'audit.
- Enregistreur (core/journey.js) : chronologie horodatée des poussées dataLayer et des envois ; nouveaux envois lus : Google Ads (conversion, le remarketing de chaque page à part), Floodlight, TikTok, Pinterest ; produits, devise et valeur des envois GA4.
- core/conversion.js : tableau étape par étape (dataLayer, GA4, Google Ads, Meta, Adobe, TikTok, Pinterest) ; étape non faite = « non testé », jamais « manquante » ; achat non testé (pas de commande réelle). Constats prouvés : étapes préparées mais jamais envoyées (élevé), envoyées en double, sans valeur / devise / produits, pixel Meta absent du tunnel (moyen), avec recommandations et mail.
- Rapport client : bloc « Parcours de conversion » (version détaillée) avant les recommandations ; repris dans « Valider avant envoi ».
- Tests : 335 contrôles sur 22 scans (parcours de conversion de test ajouté).

## v0.37.22 (2026-11-26) · Import d'une liste de sites (CSV) avec contacts

- Suivi ▸ « Ajouter des sites au suivi » : import d'un fichier CSV (modèle téléchargeable). Colonnes : url (obligatoire), typologie, secteur, contexte, contact_nom, contact_email, client. Séparateur point-virgule (Excel), virgule ou tabulation ; en-têtes reconnus en français ; fichier UTF-8 ou Windows-1252 (export Excel). Un domaine = un site ; un site déjà suivi est complété, pas dupliqué ; lignes sans adresse ou e-mail invalide signalées.
- Le détail d'un site dans le suivi affiche contact, typologie, secteur et contexte.
- Mail d'approche : « Bonjour Prénom, » quand un contact est connu (mail proposé, pas une version retouchée) ; l'écran « Valider avant envoi » affiche le destinataire avec un bouton « Copier l'adresse ».

## v0.37.21 (2026-11-26) · Écran « Valider avant envoi »

- Nouvelle page par audit (« ✓ Valider avant envoi » dans l'audit, « ✓ Valider » dans le suivi) : état du scan (validation bloquée si le scan est à refaire, confirmation demandée s'il est à vérifier), constats mis en avant, points d'attention et recommandations du rapport, chacun avec une case. Ce qui est décoché est retiré du mail ET du rapport client (version détaillée et courte, offres comprises).
- Mail recalculé à chaque case, retouchable à la main (la version retouchée est gardée, retour possible au mail proposé), boutons de copie pour Outlook.
- « Valider et noter comme envoyé » enregistre la date et la version dans le suivi (même repère « rapport envoyé / corrigé depuis » que la v0.37.18).
- Relecture enregistrée dans captures/<id>/review.json ; le suivi, le mail et le rapport l'appliquent partout.
- Suivi : filtre « À valider » (scans prêts, pas encore envoyés ou corrigés depuis) ; le bouton « ✉ Mail » devient « ✓ Valider ».

## v0.37.20 (2026-11-26) · Menu : tous les groupes repliables

- Chaque groupe du menu (Prospection, Missions, Administration) se replie et se déplie d'un clic sur son titre, avec le même repère ▸ / ▾ ; état mémorisé. Prospection ouvert par défaut, Missions et Administration repliés ; la page affichée ouvre son groupe.
- Les listes de plans de marquage et de parcours suivent le groupe Missions ; 6 plans les plus récents affichés.

## v0.37.19 (2026-11-26) · Interface centrée sur la prospection, ré-analyse ciblée, taux d'arrivée hors GA4

- Menu : l'accueil ouvre le suivi des sites ; section « Prospection » (suivi, scanner, import, profil) ; outils de mission (plan de marquage, parcours) regroupés dans « Missions », repliée par défaut (état mémorisé, ouverte automatiquement sur une page de mission) ; liste des audits retirée du menu (doublon du suivi).
- Audit : « Autres actions » rangées par rubrique (Suivi, Approfondir, Fichiers, Supprimer) ; la fiche CRO devient « Préparer un rendez-vous CRO » (page interne : maturité, questions de cadrage, captures UX).
- Mail d'approche : bouton « Ouvrir dans la messagerie » retiré (copie de l'objet et du message seulement).
- Suivi : cases à cocher et bouton « Ré-analyser la sélection », en plus de « Tout ré-analyser ».
- Taux d'arrivée : mesure de la page d'arrivée aussi contrôlée pour Piano Analytics, Adobe Analytics et Matomo quand le site n'a pas Google Analytics (Piano exempté : page mesurée dès le chargement). Visible après une ré-analyse.

## v0.37.18 (2026-11-26) · Savoir quels scans et quels rapports envoyés sont à jour

- Chaque analyse note la version de l'outil (trackmapVersion) et sa date (analyzedAt). Une ré-analyse garde la date du scan, lue dans le nom du dossier, au lieu de la remplacer par la date du jour.
- config/versions.json (mis à jour par chaque patch) dit à partir de quelle version une analyse ou un rapport est à jour.
- Suivi : repère « à ré-analyser » sur les sites concernés, et bouton « Tout ré-analyser (N) » : les captures existantes sont ré-analysées l'une après l'autre, sans relancer de scan.
- Audit : avertissement quand le scan a été analysé avec une version antérieure ; nouvelle action « Noter : rapport envoyé au prospect » (Autres actions). Le suivi affiche « rapport envoyé le … », ou « ⚠ rapport envoyé corrigé depuis » quand un patch a modifié les rapports depuis l'envoi.

## v0.37.17 (2026-11-25) · Consent Mode lu balise par balise, corrections relevées sur Cofidis et Teisseire

- Consent Mode : nouveau constat « Balises Google sans état de consentement après acceptation », qui cite les balises concernées (ex. Cofidis : Google Ads AW-986239363 et Floodlight DC-10339717), lu dans le gcd de chaque envoi. Remplace le constat global « signaux non déclarés » quand les autres balises transmettent bien le consentement.
- En mode Basic (aucune balise Google avant le choix), un signal sans état par défaut mais mis à jour à l'acceptation est « transmis à l'acceptation », plus « manquant » ; analytics_storage est « sans objet » quand aucune balise Google Analytics n'est observée. « Défaut incomplet » passe en niveau faible en Basic.
- Meta sans event_id : niveau moyen (ne compte que si l'API Conversions est utilisée).
- Performances : « page d'arrivée ralentie » seulement au-delà du seuil moyen (1 Mo de balises avant l'affichage).
- Taux d'arrivée : la perte des paramètres à la redirection de l'adresse d'accueil est dite comme telle (seules les campagnes qui pointent vers cette adresse sont concernées).
- Contrôle du scan : plus d'alerte « aucune balise publicitaire après acceptation » quand la mesure d'audience est autorisée après le clic (site sans publicité, ex. Teisseire). Visible sur les nouveaux scans ou après une ré-analyse.
- Tests : Cofidis ajouté, 322 contrôles sur 21 scans.

## v0.37.16 (2026-11-25) · Arrêt d'un scan, UTM de contrôle neutres

- Arrêter un scan : bouton « Arrêter le scan » sur la page de suivi du scan, et lien « arrêter » (ou « retirer » pour un scan en file) dans le suivi des sites. Deux clics, le second confirme. Le navigateur se ferme, le dossier de capture incomplet est supprimé, les audits suivants du même lancement sont annulés ; les autres scans en file démarrent normalement.
- UTM de contrôle du taux d'arrivée : utm_source=audit_test, utm_medium=test, utm_campaign=audit_test (plus aucun nom d'outil dans les données du client). Les scans faits avec l'ancienne valeur restent lus.

## v0.37.15 (2026-11-25) · Cookies publicitaires tiers posés avant tout choix

- Rapport : un cookie posé avant tout choix sur le domaine d'un outil publicitaire reconnu (ex. guid et tt sur .mountain.com pour MNTN) compte comme dépôt sans consentement, même quand l'outil n'a fait que charger son script. L'outil passe de « script chargé, aucun envoi observé » à « cookie déposé », non conforme. Google et DoubleClick sont exclus (déjà traités par le Consent Mode).
- Tests : scan Mustela ré-analysé (MNTN reconnu), 306 contrôles sur 20 scans.

## v0.37.14 (2026-11-25) · Taux d'arrivée, Google Tag Gateway, et corrections relevées sur Mustela

- Taux d'arrivée (nouveau, core/arrival.js) : le scénario « après acceptation » s'ouvre avec des UTM de contrôle (utm_source=trackmap, désactivable avec --no-utm-check). Le rapport dit s'ils survivent aux redirections et au chargement, et s'ils figurent dans le premier envoi Google Analytics. Il dit aussi si la page d'arrivée est mesurée dès l'acceptation ou seulement à la page suivante. Nouveaux constats « Paramètres de campagne perdus à l'arrivée » et « Page d'arrivée non mesurée après acceptation ». Scans antérieurs : seul le délai avant la première mesure est affiché.
- Google Tag Gateway : un conteneur GTM servi depuis le domaine du site (contrôle gtg_health, ou chargeur d'un relais server-side) est relevé, cité en point positif, et n'est plus compté dans « gestionnaire de balises chargé depuis un domaine tiers ». Visible sur les nouveaux scans ou après une ré-analyse.
- Cookie présent en fin de scénario refus, sans aucun envoi observé : « à vérifier » (point d'attention moyen, recommandation de rejouer un refus), plus jamais « non conforme ». Google Ads n'est plus cité dans « balises publicitaires actives sans consentement » sur cette seule base.
- Relais server-side sur un sous-domaine servi depuis une autre infrastructure : « relais en place », plus « envois directs aux éditeurs ». Nouveau constat « Relais server-side servi depuis une autre infrastructure que le site » et recommandation de servir le relais existant depuis l'infrastructure du site (au lieu de « mettre en place un relais »).
- Plusieurs propriétés GA4 : « doublon possible » seulement si elles reçoivent les mêmes événements ; sinon les événements de chacune sont cités.
- Mail d'approche : niveau d'abord (un constat élevé passe avant un moyen, l'angle média départage), aucun constat faible tant qu'il reste des constats élevés ou moyens.
- Balises Google publicitaires : identifiants lus aussi dans les envois (tous les Floodlight, Google Ads masqué signalé). Meta : quand l'event_id est déjà présent, la recommandation est de vérifier que l'API Conversions le reprend.
- Performances : liste de la page d'arrivée alignée sur le constat de synthèse (même total, gestionnaire de balises et CMP cités à part) ; « Pas de frein mesuré » ne s'affiche plus quand des balises ralentissent la page.
- Outils : mountain.com reconnu comme MNTN (publicité) au lieu de GA4 ; dwin1.com affiché « Awin (affiliation) ».
- Tests : 304 contrôles sur 20 scans (Mustela et un scan synthétique « taux d'arrivée » ajoutés).

## v0.37.13 (2026-11-24) · Rapport plus clair : axes en un coup d'œil, offres expliquées, GA4 et gestionnaire de balises

- Rapport, synthèse : bandeau des axes en couleur (Point bloquant / À améliorer / Peu d'écarts), à partir des niveaux existants (aucune note ajoutée).
- « Notre accompagnement » (rapport et audit) : 2 offres au plus, seulement celles portées par un constat élevé ou moyen ; pour chacune « Ce que nous avons vu », « Ce que nous faisons », « Ce que vous y gagnez ». Plus de « déclenché par ».
- Offres par défaut : livrables reformulés en langage client ; « Gouvernance du plan média » n'est plus déclenchée par le seul constat Safari. Profil personnalisé mis à jour seulement pour les offres non retouchées (les nouveaux déclencheurs sont ajoutés partout).
- Nouveau constat « Google Analytics actif sans consentement (pas d'exemption possible) » : GA4 n'est plus rangé dans « autres traceurs (CRO, vidéo…) ».
- Nouveau constat « Gestionnaire de balises chargé depuis un domaine tiers » (GTM, Launch, Commander Act hors du domaine du site) : bloqué par un bloqueur, plus aucune balise ne part.
- Tests : 264 contrôles sur 18 scans.

## v0.37.12 (2026-11-24) · Évolution entre deux audits d'un même site

- Audit, onglet Prospect : bloc « Évolution depuis un audit précédent » dès qu'un autre audit du même site existe (choix de l'audit dans la liste). Écarts calculés, sans IA : outils actifs sans choix et après refus, partenaires publicitaires, Consent Mode par balise (Mieux / Moins bien / Identique), combo cible, constats résolus, nouveaux et toujours présents.
- Avertissement si l'un des deux audits est « à vérifier » (l'écart peut venir du scan).
- Nouveau fichier core/compare.js.

## v0.37.11 (2026-11-24) · Conteneurs de balises dans l'audit

- Audit, onglet Détails techniques : bloc « Conteneurs de balises ». « Récupérer les conteneurs du site » télécharge les fichiers publics GTM (gtm.js), Adobe Launch / Tags et Commander Act repérés dans les pages scannées, les enregistre dans le dossier de l'audit (containers/) et les lit avec le moteur du plan de marquage (balises par outil, balises en pause, events GA4, règles Launch, events Commander Act).
- « Importer un export » : export GTM JSON du client (lecture complète : noms, déclencheurs, consentement), bibliothèque Launch ou conteneur Commander Act.
- Le scan n'est pas modifié : les conteneurs se récupèrent aussi sur les audits déjà faits.

## v0.37.10 (2026-11-24) · Modifier les pages depuis le suivi

- Suivi des sites, détail d'un site : bouton « Modifier les pages » qui ouvre le formulaire de scan pré-rempli (départ + pages du dernier scan) ; ajoute ou retire des pages, puis lance.

## v0.37.9 (2026-11-24) · Un seul scan à la fois

- Scans lancés pendant qu'un autre tourne (suivi des sites, formulaire, relances) : mis en file et lancés l'un après l'autre, au lieu d'ouvrir plusieurs navigateurs en même temps. État « En file » dans le suivi ; la page du scan affiche « En file » puis le journal quand il démarre.

## v0.37.8 (2026-11-24) · Tri du suivi des sites

- Suivi des sites : tri au choix (Priorité, Plus récents, Potentiel, Site A → Z), mémorisé dans ce navigateur.

## v0.37.7 (2026-11-24) · Suivi des sites compact, scans en cours visibles

- Suivi des sites : une ligne par site (site, état, potentiel, constat principal, statut commercial, Mail / relance) ; clic sur la ligne pour le détail (tous les constats, pages, note, Audit, Rapport, Relancer, Retirer).
- État en un mot : Prêt, À vérifier, À refaire, À scanner ; la raison détaillée au survol et dans le détail.
- Scans en cours visibles : « Scan en cours », « En file » ou « Action requise » (le scan attend un clic dans la fenêtre du navigateur), avec un lien pour suivre ; mise à jour automatique toutes les 8 s tant qu'un scan tourne.
- Lancer ou relancer depuis le suivi ne quitte plus la page.
- Tri : scans en cours, puis sites prêts par potentiel, à vérifier, à scanner, à refaire.

## v0.37.6 (2026-11-24) · Clic manuel vérifié, CMP maison affichée, collage de plusieurs sites

- Scan : après un clic manuel sur le bandeau, le choix n'est validé que si le site l'a enregistré (nouveau cookie ou clé de stockage, ou cookie de consentement modifié). Avant : un bandeau non reconnu valait « choix enregistré » au bout de 2 s, même sans clic, et la situation « après acceptation » était vide (Cofidis). Sinon le message orange reste affiché jusqu'à un vrai choix (2 min max).
- Audit, historique et rapport : « CMP maison » au lieu de « Aucune CMP détectée » quand un bandeau maison a été reconnu.
- Nouveau scan : plusieurs adresses collées dans « Site à scanner » → la 1re reste le départ, les autres passent en lignes.
- Tests : cas Cofidis, 259 contrôles sur 18 scans.

## v0.37.5 (2026-11-24) · Consent Mode : seules les balises fautives sont citées

- Nouveau constat « Consent Mode non appliqué à certaines balises Google » quand le détail par balise montre des balises conformes (Basic ou Advanced) et d'autres qui partent sans tenir compte du choix. Seules les balises fautives sont citées, avec le nombre d'envois avant choix et après refus, et la page quand elle est connue.
- « Consent Mode absent ou non appliqué » reste réservé aux cas où aucune balise Google ne respecte le choix.
- Mail d'approche : « certaines balises Google partent sans tenir compte du choix du visiteur (GA4 … ; Google Ads et Floodlight respectent le choix) » au lieu de « le Consent Mode de Google n'est pas appliqué » (cas Thoiry).
- Offres : le nouveau constat déclenche les mêmes offres que « Consent Mode absent » (profil par défaut et profil personnalisé).
- Tests : 247 contrôles sur 17 scans.

## v0.37.4 (2026-11-23) · Axe Performances recentré, page de chaque preuve, correctif Google Ads

### Rapport client
- Correctif : les cookies Google Analytics (_ga) étaient attribués à Google Ads, qui apparaissait « actif sans consentement, non conforme » à tort (Thoiry). GA4 et Google Ads sont maintenant séparés.
- Axe « Performances et capacité à tester » affiché seulement s'il a de la matière : Core Web Vitals mesurés, outil de test ou d'analyse comportementale chargé, ou balises marketing lourdes avant l'affichage.
- « Aucun outil de test observé » n'est plus un constat et ne déclenche plus d'offre : l'absence d'outil de test n'est pas un problème.
- Poids avant l'affichage : gestionnaire de balises et CMP exclus (nécessaires). Seules les balises marketing, de test ou d'analyse comptent ; recommandation formulée côté tag management (décaler, retirer).
- Preuves : page d'où part chaque collecte (« GA4 … sur billetterie.site.fr/… »), dans les contrôles, le tableau des situations et l'annexe. Nouveaux scans ou « Ré-analyser ».

### Offre
- « Performances et optimisation de la conversion » devient « Fiabilité des tests et allègement des balises » : fiabilisation de l'outil de test et de sa mesure, nettoyage et décalage des balises, analyse UX et backlog de tests. Plus de plan d'action vitesse mobile ; les Core Web Vitals restent un constat.
- Profil personnalisé mis à jour seulement si l'offre n'avait pas été modifiée.

### Tests
- Cas Thoiry (multi-sous-domaines). 17 scans, 245 contrôles.

## v0.37.3 (2026-11-23) · Type de page retiré du formulaire de scan

- Le sélecteur « Type de page » à côté de chaque adresse est retiré : saisi à la main, il n'était repris par aucune analyse ni par le rapport, et n'avait pas de sens pour un sous-domaine (billetterie., lesnuits.). Les types déjà enregistrés dans d'anciens audits ne sont plus affichés.

## v0.37.2 (2026-11-23) · Formulaire de scan multi-adresses, file d'audits, mise en page

### Nouveau scan
- « Site à scanner » + « Autres adresses » : pages, sous-domaines (billetterie., lesnuits.) ou autres domaines du même client, une ligne chacune. Coller plusieurs adresses dans une ligne les répartit en lignes.
- Résumé en direct sous les adresses : même domaine = un seul parcours ; autre domaine = un audit à part (le consentement est propre à chaque domaine), lancé automatiquement à la suite. Le bouton devient « Lancer les N audits ».
- File d'audits : la page de suivi affiche « Audit 1/2 · ensuite : … », puis bascule sur l'audit suivant, avec le lien vers le précédent.
- Cases à cocher : libellé et précision sur une seule colonne.

### Audit
- « Pages scannées » sous l'en-tête : la note combo cible reste à droite (elle passait à gauche en v0.37.1).
- Type de page conservé en entier (« Fiche produit / offre » était coupé à 20 caractères).

## v0.37.1 (2026-11-23) · Sites sur plusieurs sous-domaines, clients, pages retrouvables

### Suivi des sites
- Ajout de sites : les adresses d'un même domaine (sous-domaines comme billetterie., lesnuits., ou pages comme /tarifs) forment un seul site, scanné en un parcours. Départ sur www ou la racine si elle est dans la liste, les autres adresses deviennent ses pages (adresses complètes). Exemple : 6 adresses Thoiry et Safari de Peaugres = 2 sites.
- Champ Client (facultatif) : relie plusieurs domaines d'un même client ; affiché sous le site dans le suivi.
- Pages prévues visibles sous chaque site (« + N page(s) : … »), reprises au « Scanner » et au « Relancer ».
- Pages du dernier scan : adresse complète quand la page est sur un autre sous-domaine (avant : chemin seul, la page était perdue au « Relancer »).

### Audit
- Ligne « Pages scannées (n) » sous le titre, avec le type de page saisi, et lien « relancer avec ces pages » qui pré-remplit le formulaire (adresse, pages en lignes, types, contexte).

### Scan et rapport
- Pages dédoublonnées au lancement (même adresse avec ou sans / final, page de départ répétée).
- Rapport : « Pages analysées » affiche le sous-domaine quand il diffère de la page de départ.

## v0.37.0 (2026-11-19) · Axe « Performances et capacité à tester », contexte du scan, pages en lignes

### Rapport client
- Nouvel axe « Performances et capacité à tester », à la place de la section « Outils d'optimisation de la conversion » : une ligne dans la synthèse, des constats, des recommandations, une offre. Uniquement des constats déterministes : Core Web Vitals de visiteurs réels comparés aux seuils publiés par Google (LCP 2,5 s, INP 200 ms, CLS 0,1), poids transféré des outils tiers chargés avant l'affichage, outils de test (consentement, Safari, clignotement), échantillon des cartes de chaleur. Aucun jugement sur le design ni les textes : ce travail reste séparé (skills UX / SEO, dossier ux/).
- Conversion attendue (contexte saisi) : « observée » ou « non observée sur les pages visitées, à vérifier sur un parcours complet », jamais conclue absente (le diagnostic ne soumet aucun formulaire).
- Poids calculés avant la v0.36.1 ignorés tant que l'audit n'est pas ré-analysé.

### Constats et offre
- 8 constats (axe « Performances et capacité à tester » dans Profil agence), core/findings-perf.js.
- Offre « Performances et optimisation de la conversion » : profil par défaut, et ajoutée une fois à ton profil personnalisé (config/profile.json, copie dans backup-v0.36.1/). « Mise en conformité du consentement » se déclenche aussi sur « outil de test actif sans choix du visiteur ».

### Formulaire de scan
- Pages en lignes : une ligne par page, type de page, « + Ajouter une page », compteur.
- Case « Captures UX et Core Web Vitals » : encart Contexte (type de site, objectif principal, conversion attendue, notes), enregistré avec l'audit (summary.context), repris dans le rapport et la fiche de préparation (question « objectif » retirée quand elle est renseignée).

### Tests
- Cas synthétique de l'axe (Core Web Vitals, offre, contexte). 16 scans, 236 contrôles.

## v0.36.1 (2026-11-19) · Poids réel des scripts, PageSpeed

- Poids des outils tiers : le poids transféré est lu dans _transferSize (0 quand le navigateur sert le script depuis son cache), jamais la taille décompressée. Les poids de la v0.35-0.36 étaient gonflés (x3 à x10, cache compté à chaque page) : ré-analyser les audits concernés.
- PageSpeed : la page d'arrivée passe bien en premier (mobile et desktop). Quota gratuit sans clé épuisé : message clair dans la fiche de préparation, avec la marche à suivre (clé gratuite dans config/secrets.json, champ psiApiKey).
- Tests : scan Macif v0.36 (case UX), cas synthétique poids et cache. 15 scans, 220 contrôles.

## v0.36.0 (2026-11-19) · Module CRO, lot 4 : scan UX / CRO, PageSpeed, pré-score, questions de cadrage

### Scan
- Case « Scan UX / CRO » (formulaire d'audit, option --ux) : après les 3 situations, captures pleine page desktop (1440 px) et mobile (iPhone 13) et HTML de chaque page, sans bandeau (état du navigateur après acceptation, jamais écrit sur disque). Dossier ux/ de l'audit avec pages.json et LISEZMOI.txt : matière des skills cro-heatmap-tests et audit-page-web.
- Avec la case : Core Web Vitals des visiteurs réels (75e percentile, 28 jours, à la page ou au site entier) et test labo Lighthouse par l'API PageSpeed Insights, depuis ce poste (core/psi.js, summary.psi). Page d'arrivée en mobile et desktop, 3 autres pages en mobile. Clé facultative : TRACKMAP_PSI_KEY ou config/secrets.json « psiApiKey ».
- Bandeau maison : le cookie de choix posé après le refus (ex. eu-consent chez Monabanq) doit exister après l'acceptation ; sinon la situation « après acceptation » passe en « à vérifier ».

### Rapport client
- Section CRO : Core Web Vitals par page et appareil, outils tiers qui bloquent le plus la page d'arrivée (test labo), scripts servis par des domaines non identifiés signalés sous le tableau de poids.

### Fiche de préparation CRO (interne)
- Audit > Autres actions > « Fiche de préparation CRO » : pré-score de maturité (axes Outils et Mesure, 0 à 5, règle affichée), questions de cadrage (reformulées à partir d'un constat, à poser, déjà couvertes), outils et mesurabilité, Core Web Vitals, vignettes du dossier UX. Jamais dans le rapport client.
- Liste standard de 10 questions dans core/cro.js (QUESTIONS), à aligner sur le questionnaire de l'agence.

### Tests
- Scan Monabanq v0.35 (acceptation non enregistrée), attentes de pré-score et de questions. 13 scans, 199 contrôles.

## v0.35.1 (2026-11-19) · Module CRO aligné sur les skills cro-heatmap-tests et audit-page-web

- Outils de test : qui les charge (code de la page ou gestionnaire de balises, d'après les initiateurs réseau). Chargé par le gestionnaire de balises = risque de clignotement, à confirmer en navigation (point « Mesurabilité des tests »).
- Cartes de chaleur et enregistrements : limités aux visiteurs qui acceptent (biais d'échantillon, part de refus) ou actifs sans choix (renvoi à l'axe consentement).
- Poids des outils tiers : coût par outil reconnu (requêtes, poids, scripts), scripts terminés avant l'événement load de la page d'arrivée, en plus de ceux terminés avant la fin du chargement du document. Tableau « Outil (après acceptation) » dans le rapport.
- Tests : 168 contrôles.

## v0.35.0 (2026-11-19) · Module CRO, lot 3 : performance et mesurabilité des tests

### Scan
- core/perf.js, summary.perf : par situation de consentement, requêtes (dont domaines tiers), scripts d'outils tiers reconnus et leur poids, temps de réponse du serveur du site, familles d'outils, scripts d'outils chargés avant la fin du chargement de la page d'arrivée. Les domaines non reconnus (ex. aexp-static.com, ressources d'Amex) ne sont jamais comptés comme outils tiers.

### Rapport client (section « Outils d'optimisation de la conversion »)
- « Mesurabilité des tests » : part du trafic exclue quand l'outil de test attend le consentement (taux de refus du site ou moyenne France à recaler), outil actif sans choix, affectation dans le navigateur limitée à 7 jours sur Safari, affectation par le serveur, lecture des tests dans l'outil d'analyse comportementale.
- « Poids des outils tiers » : tableau par situation, poids par famille après acceptation, surcoût de l'acceptation, scripts susceptibles de ralentir la page, limites (une visite, pas de Core Web Vitals terrain).
- Les outils CRO sont toujours recalculés depuis les signaux du scan : un résultat enregistré par une version précédente n'est plus réutilisé.

### Tests
- HAR réduit de la fiche Platinum Amex (performance) et attentes de mesurabilité. 12 scans, 160 contrôles.

## v0.34.2 (2026-11-19) · Module CRO : moins de faux positifs

- Un mot-clé d'outil d'expérimentation ne vaut « outil présent » que dans un script dont l'adresse désigne l'outil ou un module d'expérimentation. Ailleurs, c'est une mention, listée en « cité dans le code de … » : Adobe Target dans le s_code Adobe (Amex), AB Tasty dans le conteneur Commander Act (Monabanq).
- Script chargé avant le choix mais aucun envoi ni cookie avant acceptation (AB Tasty chez Macif) : « attend le consentement », plus « actif sans choix du visiteur ».
- Module d'expérimentation maison sans outil identifié, chargé seulement après acceptation (Amex) : « attend le consentement ».
- Jeu de test : scans v0.34 d'Amex, Monabanq et Macif. 12 scans, 139 contrôles.

## v0.34.1 (2026-11-19) · Suppression d'audits

- Audit, menu « Autres actions » : « Supprimer cet audit » et « Supprimer les audits plus anciens de ce site » (garde celui affiché). Confirmation demandée.
- Rien n'est effacé : les dossiers sont déplacés dans output/corbeille/. Pour récupérer un audit, remettre son dossier dans captures/.
- API : POST /api/captures/<id>/delete, POST /api/captures/<id>/prune.

## v0.34.0 (2026-11-19) · Module CRO : outils d'expérimentation, stack CRO, CMP maison

### Scan
- CMP maison : reconnue seulement si le clic de choix réussit ET qu'un cookie de consentement apparaît après le clic (absent sans choix). Statut « propriétaire (non identifiée) » avec la preuve (ex. American Express : CookieConsent, ucm-*). Un clic sans cookie nouveau ne suffit plus.
- Lecture ciblée des scripts et réponses pendant le scan (core/cro.js) : seuls des signaux sont gardés, jamais le contenu. Rend visibles les outils pilotés par un module maison (Statsig chez Amex), les tests actifs et les réglages d'enregistrement de session, sans --full.
- summary.cro : outils d'expérimentation (chargement, affectation navigateur / serveur, consentement, tests observés, enregistrement de session), stack CRO (analyse comportementale, voix du client, chat, performance réelle) avec distinction script chargé / collecte, intégrations configurées chez un autre outil mais jamais chargées.
- Règle anti-faux-positif : un outil n'est présent que si son script est chargé ou s'il envoie un appel ; cité dans la configuration d'un autre outil (ex. VWO dans ContentSquare) = « intégration configurée, non chargée ».

### Rapport client
- Nouvelle section du rapport détaillé « Outils d'optimisation de la conversion », affichée si un outil est observé. Absente de la version courte.

### Tests
- Nouvelles attentes cmp et cro ; fiche Platinum Amex (signaux relevés sur un HAR manuel) et cas synthétique pour la règle des intégrations. 9 scans, 103 contrôles.

## v0.33.2 (2026-11-19) · Consent Mode absent, CMP propriétaire, Pinterest

### Rapport client
- Consent Mode absent (balises Google bloquées par la CMP mais aucun état de consentement transmis) : la synthèse disait « Signaux transmis correctement ». Elle dit maintenant « Aucun état de consentement transmis à Google : audiences et conversions Google Ads limitées en Europe, refus non modélisés », et l'axe Consent Mode explique la conséquence (performance publicitaire, pas conformité).

### Scan
- Bandeau de consentement non reconnu mais choix enregistré (boutons trouvés par leur texte, ex. American Express) : « bandeau propriétaire (non identifié) » au lieu de « Aucune CMP détectée ». Vaut pour les nouveaux scans.
- Pinterest (ct.pinterest.com) et LinkedIn (px.ads.linkedin.com) reconnus parmi les partenaires publicitaires.

### Tests
- Scan American Express ajouté au jeu de non-régression ; nouvelles attentes synthHas / synthHasNot sur la synthèse d'un axe.

## v0.33.1 (2026-11-18) · Jeu de non-régression des verdicts

### Tests
- `npm run test:regression` : rejoue 6 vrais scans (Qonto, Generali, Cogedim, coupure réseau, Didomi TCF) avec le code actuel et compare verdict Consent Mode, contrôle des scénarios, constats et points d'attention aux attentes validées (test/expected.json). Contrôle aussi sur chaque rapport : aucun emoji, aucune mention de l'outil ni de la méthode.
- Ajouter un cas : copier le summary.json dans test/fixtures/, regarder `node test/regression.js --show <nom>`, écrire les attentes dans test/expected.json.
- Limite : les HAR ne sont pas rejoués, donc l'analyse des traceurs (core/measurement.js) n'est pas recalculée.

### Scan
- Page du parcours qui ne charge pas (coupure réseau, site indisponible) : elle n'est plus comptée comme visitée, et le scénario passe en « à vérifier » avec la liste des pages, pour relancer le scan.
- Verdict Consent Mode : les appels du lecteur YouTube (doubleclick /pagead/id, /instream/) sont aussi ignorés dans le verdict, pas seulement à la capture : un ancien scan ré-analysé donne le même verdict qu'un scan récent.

## v0.33.0 (2026-11-15) · Setup allégé, rapport Court / Détaillé

### Profil agence
- Un consultant ne voit et ne modifie que l'identité : nom, signature, angle du rapport. Les offres et les textes du mail sont réservés à l'administrateur ; le serveur refuse aussi ces modifications (et la remise à zéro) pour un consultant.
- Déclencheurs des offres regroupés par axe (outils et consentement, Consent Mode, collecte, signaux publicitaires, autres) : une case par axe, détail constat par constat repliable.
- Profil par défaut : l'offre « Plan de marquage et recette » n'est plus « toujours proposée » (déclencheur `*` retiré). Un profil déjà personnalisé (config/profile.json) n'est pas modifié.

### Rapport client
- Bascule Détaillé / Court dans la barre du rapport, sans dupliquer le contenu. Court : synthèse, constats clés (les mêmes que le mail d'approche), recommandations P1, accompagnement, limites en 3 lignes. Ouverture directe : `?mode=court`.
- « Observations hors périmètre » devient une sous-partie de « Périmètre et limites ».

### Sources
- config/sources.json : ajout de cnil_replay (recommandation CNIL rejeu de session, délibération 2026-114), cnil_fnac_2026, google_gtm_release ; adresses canoniques de webkit_private et webkit_cname ; titre de webkit_ip corrigé.

## v0.31.1 (2026-11-04)

- Livraison complète : tous les fichiers de TrackMap dans un seul zip (corrige « Cannot find module '../core/profile' » après une mise à jour partielle).
- Suivi des sites : au premier lancement, les 5 sites de départ (cogedim, generali, monabanq, macif, qonto) sont listés depuis config/suivi.seed.json, prêts à scanner. Dès qu'un site est ajouté ou modifié, output/suivi.json prend le relais.

## v0.31.0 · Pages clés automatiques et scénarios contrôlés

### Pages clés
- Sans pages saisies, le scan choisit lui-même jusqu'à 3 pages clés dans les liens de la page de départ : une par famille (souscription / devis, panier, réservation, contact, offre / produit), les plus courtes d'abord. Liens écartés : connexion, espace client, mentions, cookies, CGU / CGV, recrutement, presse, blog, FAQ, aide, fichiers. Les mêmes pages sont parcourues dans les 3 situations (sans choix, refus, acceptation).
- Champ « Pages à analyser » : facultatif, pour imposer des pages précises (le choix automatique est alors désactivé). `--no-auto-pages` pour s'en tenir à la page de départ, `--auto-pages-max` (1 à 5, défaut 3).

### Contrôle des scénarios
- Chaque situation est contrôlée et le résultat est enregistré dans `summary.json` (`scenarioChecks`, `scanComplete`) : page bloquée (moins de 3 requêtes), bouton introuvable, bouton cliqué contraire au choix voulu (libellé), choix non enregistré par la CMP (cookie de choix absent : OneTrust, Didomi, TrustCommander, Axeptio, Cookiebot), aucune balise publicitaire après acceptation.
- Audit : bandeau « Scan incomplet » ou « Scan à vérifier » avant d'envoyer le rapport ou le mail, avec le détail par situation et un bouton de relance en navigateur visible.
- Suivi des sites : état « À vérifier » (orange) ou « Partiel » (rouge) avec la raison, au lieu de « Analysé ».
- Suivi du scan en direct : pages clés choisies et contrôles affichés sur l'étape concernée.
- Rapport client : une limite indique chaque situation qui n'a pas pu être reproduite de façon fiable.


## v0.30.0 · Comptes et connexion, sites suivis

### Comptes
- Connexion obligatoire : `npm run ui` lance `cli/server.js`, qui contrôle chaque requête (`core/auth.js`) avant l'interface habituelle (`cli/ui.js`, inchangée sur ce point).
- Premier lancement : création du compte administrateur. Ensuite, seul un administrateur crée les comptes (écran Administration > Comptes : création avec mot de passe provisoire généré, nouveau mot de passe, suppression). Rôles : administrateur, consultant. Les comptes partagent les mêmes audits, plans, suivi et profil agence.
- Menu en bas à gauche : utilisateur connecté, changement de mot de passe (déconnecte les autres appareils), déconnexion. Session expirée : retour à la page de connexion.
- Sécurité : mots de passe hachés (scrypt + sel), 10 caractères minimum ; session de 30 jours dans un cookie HttpOnly SameSite=Lax (Secure derrière HTTPS) ; 10 échecs de connexion par adresse IP sur 15 minutes au maximum ; requêtes venues d'un autre site refusées. Comptes et sessions dans `config/users.json` et `config/sessions.json` (droits 600, jamais dans le zip).
- `TRACKMAP_AUTH=off` ou `npm run ui:sans-connexion` : interface sans connexion, comme avant.

### Suivi des sites
- « Ajouter des sites au suivi » : une adresse par ligne, page de départ conservée telle quelle (ex. /fr, /programme-immobilier-neuf/). Les sites pas encore scannés apparaissent « À scanner ».
- Bouton « Scanner » / « Relancer » sur chaque ligne : adresse de départ et pages du dernier scan, navigateur visible, mesure des parcours. « Retirer » pour un site pas encore scanné.

### Corrigé
- Parcours enregistré : « Terminer » échouait avec le code 130 (arrêt intercepté par Playwright avant l'enregistrement).
- TrustCommander (Commander Act) : boutons du bandeau choisis par leur libellé et non plus par leur numéro (generali.fr : mauvais bouton cliqué, aucune balise publicitaire vue après acceptation). Libellé cliqué enregistré dans `summary.json` (`consent.label`).
- Interface : une erreur pendant l'envoi d'un fichier n'arrête plus le serveur.


## v0.29.0 · Prospection pour agences média

Positionnement : outil de prospection (détection chez le prospect), pas de monitoring.

### Profil agence et offres (marque blanche)
- Écran « Profil agence et offres » : nom, signature (rapport et mails), angle du rapport, introduction et conclusion du mail, catalogue d'offres (titre, promesse, contenu, prix facultatif, constats déclencheurs).
- `core/profile.js` : catalogue de 21 constats en langage client (`FINDINGS`), chargement / enregistrement du profil, correspondance constats → offres. Profil utilisateur dans `config/profile.json` (jamais écrasé par une mise à jour, exclu du zip), défaut dans `config/profile.default.json`. Aucun prix ni durée par défaut.

### Rapport client
- Angle « média » (par défaut) : titre « Audit signaux publicitaires & tracking », axes dans l'ordre Signaux publicitaires → Consent Mode → Collecte → Outils et consentement ; la conformité devient l'argument de risque. Angle « conformité » : ordre historique.
- Axe Signaux publicitaires enrichi : signaux de consentement Google Ads manquants, visiteurs qui refusent (taux publié Commanders Act 2025 ou taux recalé du site), absence de balise publicitaire signalée.
- Consent Mode nuancé (pas de recommandation systématique) : la déclaration des signaux par défaut et le passage en mode Advanced deviennent des actions « À étudier » avec le DPO (nouvelle priorité, après P3, jamais P1). La correction d'une mise à jour incohérente reste en P2 quand le Consent Mode est déjà en place. Les constats factuels ne changent pas. Même nuance dans l'écran d'audit, l'export Excel (ordre d'appel, consignes) et l'offre par défaut « Signaux de conversion publicitaires ».
- Impression PDF : marges haute et basse sur chaque page (titres et lignes de tableau n'étaient plus coupés en bord de page), titre jamais seul en bas de page, tableaux resserrés, tableau outils × consentement à largeurs fixes pour tenir sur A4.
- **Annexe — Preuves observées** en fin de rapport (nouvelle page à l'impression), pour les équipes techniques du prospect : envois vers les outils sans consentement (requête sans paramètres d'URL, délai depuis le chargement, réponse HTTP, heure de Paris, nombre de requêtes), cookies déposés sans consentement (noms, domaines), envois Google sans cookie, envois Google après acceptation avec un consentement incomplet (regroupés par état et événement), points de collecte (destination, envois, événements, rejets, hébergement en langage client). Aucune mention de l'outil ni de la méthode.
- Nouvelle section « Notre accompagnement » : offres de l'agence déclenchées par les constats, avec les constats concernés.
- Constats normalisés (`r.findings`) partagés par le rapport, l'audit, le lot et le mail.

### Prospection
- `core/prospect.js` : score d'opportunité expliqué (élevé 3, moyen 2, faible 1 ; Fort dès 12, Moyen dès 6), partenaires publicitaires actifs, mail d'approche (3 constats les plus parlants, offre qui les couvre, signature du profil). Aucun constat ni chiffre ajouté : tout vient du rapport.
- Audit : carte « Opportunité commerciale », bouton « Mail d'approche » (modifiable, copie, ouverture dans la messagerie), offres de l'agence.
- Vue audit en deux onglets : **Prospect** (par défaut : opportunité commerciale avec tous les constats, offres de l'agence) et **Détails techniques** (visites non mesurées, ID Safari, à retenir, combo cible, parcours, perte estimée, preuves cookies et réseau). Dernier onglet choisi mémorisé dans le navigateur ; un audit ouvert depuis un lot s'ouvre toujours sur Prospect. 
- Actions de l'audit regroupées : Rapport client et Mail d'approche en boutons principaux ; Ré-analyser, Plan de marquage détaillé, summary.json et Ouvrir le dossier dans « Autres actions ».
- Note combo cible : infobulle « ? » qui explique la configuration visée et le calcul (en place = 1, partiel = 0,5, absent = 0, non vérifiable ou sans objet hors barème), avec le détail du site : contrôles absents, partiels et hors barème.
- **Suivi des sites** (menu Audit prospect) : une ligne par site scanné, sur son dernier audit exploitable. On y voit la date, le nombre de scans, la CMP, l'état du scan (analysé, partiel, bloqué, avec la raison : page d'accueil seule, protection anti-bot…), le potentiel, les 3 constats principaux, les boutons mail et rapport. Statut commercial à tenir à jour (à qualifier, à contacter, mail envoyé, relancé, RDV pris, proposition envoyée, gagné, perdu, sans suite) et note libre, enregistrés dans `output/suivi.json` par site (conservés si le site est rescanné). Filtre par statut, export CSV. API : `GET /api/suivi`, `POST /api/suivi/<site>`, `GET /api/suivi/csv`.
- Suivi du scan par étape : sans choix du visiteur, après « Tout refuser », après acceptation, analyse et rapport, mesure des parcours. État de chaque étape (en attente, en cours, terminé, à vérifier, action requise, bloqué) avec le détail utile (requêtes, CMP, vérification anti-bot, bandeau à cliquer). Le journal brut passe dans « Journal technique », replié.
- Scan bloqué : carte « Scan bloqué » avec la protection détectée, le mode du scan et un bouton pour relancer au niveau suivant (navigateur visible, puis Chrome installé, avec les mêmes pages), ou importer des HAR. Même bouton de relance quand l'acceptation n'a pas été appliquée en navigateur invisible. Le mode du scan est enregistré dans `summary.json` (`scanMode`).
- Prospection en lot : retirée de l'interface (choix : un audit complet par site, puis rapport et mail relus). Le code reste en réserve (`cli/ui.js`, routes `/api/batches`), sans entrée de menu.


## v0.28.0 (suite) · Export Excel sur la structure du plan de marquage Malick

- Nouveaux onglets : **Sommaire & consignes** (contexte, scope prod / UAT, sommaire, consignes dev), **1. Container** (ordre d'appel consentement → dataLayer → container, code head / body selon le TMS, environnements, containers vus sur le site).
- Couche de données dans **un seul onglet 2. DataLayer**, en blocs dans l'ordre d'envoi : 1. Page & User (en premier, avant le container), 2. Interactions, 3. Ecommerce.
- Plus d'onglet Dictionnaire des variables (redondant avec l'onglet DataLayer) : le dictionnaire reste la source dans `core/properties.js`.
- Par variable : chemin réel dans le push (page.type, ecommerce.items…), objets parents, type, **valeur par défaut** (undefined), **règle de valeur** (`ruleOf` dans `core/properties.js`), exemple, paramètre outil.
- **Recette par gabarit de page** : une colonne par type de page vu pendant l'analyse, « A tester » là où l'event est attendu, vide sinon. Remplace l'onglet Recette dataLayer.
- **Page mapping** (remplace Template de page) : une ligne par page vue (path, titre, page.type, page.name proposé, events attendus, recette) + gabarits attendus pour le secteur et non vus, « À compléter avec le client ».
- **Listes de valeurs** réduite aux listes métier du client (form_name, step_name, item_list_name, lead_type, product_name, plan_name, quote_type, claim_type, content_category). Les listes techniques (oui / non, pdf / docx…) sont écrites directement dans la règle de valeur.
- Paramètres GA4 des variables de page : page_type, page_name, page_language (au lieu de type, name, language). Secteur affiché en français.
- Synthèse recette recalculée depuis les colonnes de recette par gabarit.
- Priorité en texte (Critique / Important / Secondaire), contrôles en texte (BLOQUANT / À CORRIGER / INFO) : aucun emoji dans le classeur.


## v0.28.0 · Plan de marquage : dictionnaire des variables

Idée reprise d'un data model Piano (pas sa présentation) : une variable est définie **une seule fois**, et tout le reste en dérive.

### Nouveau

- `core/properties.js` — dictionnaire des variables utilisées par `library.js` : type, description, exemple, valeurs possibles, portée, exemption (candidat), donnée sensible, nom GA4 / Piano / XDM. Partagé serveur + navigateur (UMD). Une variable absente du dictionnaire garde l'ancienne déduction par le nom et remonte dans les contrôles.
- `core/checks.js` — contrôles avant export, repris dans l'Avant-propos (« CONTRÔLES AVANT DIFFUSION ») : PII dans la couche de données, conversion sans `transaction_id`, conversion non qualifiée, events hors snake_case (regroupés en une ligne), variables absentes du dictionnaire, grille Adobe absente / incomplète / doublon d'eVar, propriétés Piano hors liste standard connue.
- `cli/adobe-grid.js` — charge la grille Adobe du client dans un plan (`plan.adobeGrid`). CSV `variable ; eVarN / propN` ou `event ; eventN`, ou JSON. Sans grille, l'Excel indique toujours « À ATTRIBUER (grille client) » : aucun numéro inventé.
  `npm run adobe-grid -- macif.fr grille.csv` · `--remove` pour la retirer.

### Export Excel (`core/xlsx.js`)

- Onglet **Dictionnaire des variables** : une ligne par variable du plan, nom dans l'outil choisi, events qui l'utilisent.
- Onglet **Valeurs** : valeurs autorisées des listes fermées (page.type = types vus pendant l'analyse, lead_type, method…), avec recette. Listes propres au client (form_name, step_name, item_list_name) en « À compléter avec le client ».
- Onglet **Synthèse recette** : par event, variables attendues / OK / KO / N/A / couverture, calculé par formules depuis les colonnes Statut des recettes. Neutre tant que rien n'est testé.
- Plan de marquage : Type et Valeur exemple depuis le dictionnaire ; paramètres outil nommés depuis le dictionnaire (Piano « (custom) », Web SDK chemin XDM, Adobe eVar / prop de la grille client). Colonne **Exemption (candidat)** seulement pour Piano.
- Structure inchangée pour GA4 / Adobe / Web SDK : 14 colonnes, zones COMMUN / DEV / CONSULTANT.

### Interface

- `cli/ui.js` sert `properties.js` avec `/snippets.js` (patch appliqué) : l'écran affiche les mêmes types / exemples que l'Excel.

### Corrigé après test sur le vrai plan macif.fr

- Piano : les events en notation pointée (`click.action`, `av.play`) sont le format natif Piano, plus signalés « hors snake_case ».
- Piano : la liste des propriétés « custom » est présentée comme « hors liste standard connue (partielle), à vérifier dans le Data Model du client » au lieu d'affirmer qu'elles sont à déclarer.
- Events hors snake_case regroupés en une seule ligne de contrôle (9 lignes auparavant sur macif.fr).

### Tests

- `node test/build-test.js` : plan type macif.fr + cas limites (PII, purchase sans transaction_id, event hors snake_case), 5 exports. 0 erreur de formule après recalcul LibreOffice.
- Vrai plan `output/macif.fr_reverse-pdm.json` exporté via l'API de l'interface (GA4, Piano, AppMeasurement) : 8 onglets, 0 erreur de formule, 34 variables toutes présentes dans le dictionnaire.

### À noter

- Exemption : la colonne indique des **candidats**, à confirmer avec la liste d'exemption de l'outil et le DPO.
- Matrice propriétés × events façon Piano : au parking (à repenser quand Validator / parcours enregistré rempliront la recette).
