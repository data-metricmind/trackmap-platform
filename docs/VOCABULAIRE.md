# TrackMap — Vocabulaire et échelle

Référence unique des mots et des couleurs affichés par TrackMap (page d'audit, suivi, validation, profil, rapport client, mail). Un changement ici se répercute dans le code : `core/findings.js`, `core/target.js`, `core/report.js` (constantes `AXN`, `STATUS`) et `ui/index.html` (`STEP_ST`).

## Le parcours cible : 4 étapes, toujours dans cet ordre

| # | Étape | Axe dans le registre | Ce qui est « en place » |
|---|---|---|---|
| 1 | Conformité | `consent` | Rien ne collecte avant le choix du visiteur ni après un refus ; les outils exemptés sont documentés. |
| 2 | Consent Mode | `cm` | Les balises Google reçoivent l'état de consentement par défaut et sa mise à jour, sur toutes les pages ; le mode retenu est validé par le DPO. |
| 3 | Signaux de conversion | `ads` | Les conversions arrivent complètes aux plateformes : conversions améliorées, API Conversions Meta dédupliquée, étapes du tunnel envoyées. |
| 4 | Collecte first-party | `collect` | Les données passent par un relais sur un sous-domaine servi par l'infrastructure du site (reverse proxy ou Google Tag Gateway) : identifiant 13 mois sur Safari, campagnes rattachées à leur source. |
| — | Performances et tests | `perf` | En complément, affiché seulement s'il y a des constats. |

L'ordre est le même quel que soit l'angle du profil agence (média ou conformité) : l'angle joue sur le choix des constats du mail et le classement des offres.

### Paliers de la collecte (étape 4)

À l'écran, ces paliers s'affichent uniquement dans les constats de l'étape 4 (« Collecte aujourd'hui… À viser… »), jamais sous les 4 étapes : on les confondait avec elles.

| Palier | Nom | Safari |
|---|---|---|
| 1 | Domaine tiers | 7 jours |
| 2 | Sous-domaine du site, hébergé ailleurs (CNAME ou autre adresse IP) | 7 jours |
| 3 | Même infrastructure que le site (même plage d'adresses IP) : la cible | jusqu'à 13 mois |
| 4 | Même origine (chemin du site) | jusqu'à 13 mois |

Ne pas dire « même site » : un sous-domaine est déjà le même site, c'est l'infrastructure qui compte pour Safari. Calcul : `collectTier` dans `core/target.js`.

## Une seule échelle

| Niveau d'un constat | Statut d'une étape | Couleur |
|---|---|---|
| Élevé | Prioritaire | rouge |
| Moyen | À traiter | orange |
| Faible, ou constat à confirmer | À vérifier | gris |
| aucun constat | En place | vert |
| l'étape ne s'applique pas | Sans objet | gris clair |

Une étape prend le statut de son pire constat observé. « En place » et « Sans objet » se prouvent aussi : si la situation nécessaire (sans choix, refus, acceptation) n'a pas été observée de façon fiable, l'étape est « À vérifier ». Le menthe Metricmind sert aux actions et à la marque, jamais à un statut.

## Un constat

- **Observé** : la preuve, en clair (outil, page, requête ou cookie).
- **Impact** : ce que ça change pour l'entreprise.
- **Action** : ce qu'il faut faire.
- **À confirmer** : déduit ou invisible depuis le navigateur. Reste dans le rapport, jamais dans le mail.

## Typographie

- Aucun tiret long (— ou –) dans un livrable (rapport, mail, page d'audit, préparation du rendez-vous) : « : » pour un titre, « · » pour séparer, « à » pour une fourchette. Contrôlé par `test/registry.js`.
- Pas d'emoji dans un livrable.

## Mots à employer

| Dire | Plutôt que |
|---|---|
| mesure d'audience | analytics, tracking |
| balises publicitaires | pixels, tags ads |
| relais sur votre domaine | sGTM, server-side container |
| visiteurs qui refusent les cookies | refusants, opt-out |
| identifiant visiteur | client ID, cookie _ga |
| paramètres de campagne | UTM |
| parcours cible, prochaine étape (rapport et mail) | combo cible (réservé à la page d'audit, usage interne), score |

## Règle de priorité (décidée le 14/12)

La gravité passe d'abord, quelle que soit l'étape. À gravité égale, l'ordre du parcours départage (conformité, Consent Mode, signaux de conversion, collecte first-party, performances et tests) : un risque légal n'est donc jamais devancé par un constat de même niveau.

- **Élevé** : données publicitaires, CRM ou de mesure collectées sans base légale (outil actif avant le choix ou après refus, hors exemption) ; ou une destination qui ne reçoit pas le consentement, ou une collecte en erreur (perte de signal certaine).
- **Moyen** : point à justifier ou documenter (exemption de mesure d'audience, envois sans cookie à valider avec le DPO) ; perte de signal partielle.
- **Faible** : à confirmer (preuve indirecte) ou optimisation.

Statut d'une étape = son constat le plus grave (Élevé : Prioritaire, Moyen : À traiter, Faible : À vérifier). Prochaine étape = la plus grave ; à égalité, la première du parcours. Les offres suivent le même ordre.

Repères de sanctions CNIL : uniquement des décisions publiées par la CNIL (core/benchmarks.js, avec la source), affichés seulement si le site présente le même type de manquement.

## Charte d'écran (v0.37.48)

L'interface est montrée à des clients et partagée avec des consultants. Avant d'ajouter un élément, vérifier :

1. **Une information, un endroit.** Combo cible : où en est le site. « À corriger en premier » : quoi faire. Constats : la preuve.
2. **Une seule flèche**, à droite, et seulement sur ce qui se replie. Rien d'ouvert par défaut n'a de flèche. Pas de « tout replier ».
3. **Un seul bouton vert par écran** : l'action attendue. Les autres sont blancs ; les actions rares vont dans « Autres actions ».
4. **La couleur pleine est réservée aux statuts** (Prioritaire, À traiter, À vérifier, En place). Le niveau d'un constat est un mot, sans pastille.
5. **Pas d'icône** devant un titre, une entrée de menu ou un bouton.
6. **Une phrase d'aide au plus** sous un titre. Le reste va dans l'info-bulle « ? » ou dans un bloc replié.
7. **On signale l'exception, pas la norme** : un site prêt n'affiche rien, un site à refaire l'affiche.

## Tests guidés (v0.38.0)

| Résultat | Ce que ça veut dire |
|---|---|
| Vérifié | L'action a été vue et envoyée à au moins un outil, complète et une seule fois |
| Alerte | L'action a été faite, et l'envoi manque, part en double ou est incomplet |
| À vérifier | L'action a été faite, mais un événement inconnu ou un envoi non lisible est parti au même moment |
| Non testé | L'action n'a pas été faite : on n'en conclut rien |

| Type de site | Parcours principal | À tester aussi | Sites déjà vus |
|---|---|---|---|
| Assurance, banque, crédit | Devis ou souscription | Contact, création de compte | Macif, Generali, Aesio, Cofidis, Monabanq, American Express |
| Tourisme, loisirs, réservation | Réservation | Contact, achat | Thoiry |
| E-commerce | Achat en ligne | Contact, création de compte | Mustela |
| Immobilier, service, B2B | Demande de contact | Devis, réservation | Cogedim |
| Logiciel, abonnement, compte en ligne | Création de compte | Contact, devis | Qonto |
| Marque ou média | Contenu et marque | Contact, achat | Teisseire |

Définition : `SITES` et `WORDS` dans `core/sites.js`, `TYPES` dans `core/guided.js` ; sites déjà classés : `config/typologies.json`.

« Aucun envoi observé » ne s'écrit que si le consultant a cliqué « C'est fait » et que rien d'autre n'est parti.

## Mots par type de site (v0.38.1)

Le type de site adapte l'objet et l'introduction du mail et la ligne « Pour vous » de la première page. Il ne change jamais un constat, un niveau, un statut ni une phrase factuelle. Il n'est utilisé que s'il est sûr : choisi sur la page d'audit, saisi au scan, importé ou déjà classé. « Pour vous » dit « peuvent » : le volume n'est pas mesuré.
