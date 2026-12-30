# Lodgify Laundry — documentation

Module complémentaire Home Assistant qui prévient automatiquement la
blanchisserie à chaque départ de voyageurs enregistré dans Lodgify : ramassages
groupés, stock de linge, dates limites de retour, correctifs et annulations,
calendrier.

- **Partie 1 — Utilisation** : le quotidien, page par page.
- **Partie 2 — Installation et administration** : mise en service, options,
  données, sécurité, dépannage.

> Les captures d'écran utilisent des données fictives.

# Partie 1 — Utilisation

## Sommaire de la partie 1

1. [À quoi sert l'application](#1-à-quoi-sert-lapplication)
2. [Ouvrir l'interface et s'y déplacer](#2-ouvrir-linterface-et-sy-déplacer)
3. [Ce qui se passe automatiquement](#3-ce-qui-se-passe-automatiquement)
4. [Aujourd'hui](#4-aujourdhui)
5. [Le panneau d'un ramassage](#5-le-panneau-dun-ramassage)
6. [Planning](#6-planning)
6 bis. [Messages et tâches](#6-bis-messages-et-tâches)
7. [Stock](#7-stock)
7 bis. [Ménage](#7-bis-ménage)
8. [Configuration](#8-configuration)
9. [Les mails envoyés à la blanchisserie](#9-les-mails-envoyés-à-la-blanchisserie)
10. [Que faire si…](#10-que-faire-si)
11. [Comment le linge est calculé](#11-comment-le-linge-est-calculé)

## 1. À quoi sert l'application

À chaque départ de voyageurs, il faut que la blanchisserie vienne chercher le
linge sale, puis rapporte du linge propre avant une prochaine arrivée.
L'application s'en charge à partir des réservations Lodgify :

- elle **regroupe** les départs proches en un seul ramassage ;
- elle **prévient la blanchisserie par mail**, avec quelques jours de préavis,
  en détaillant le linge à récupérer ;
- elle indique **jusqu'à quand** le linge propre peut revenir, grâce au stock :
  tant que le stock suffit, la blanchisserie n'a pas besoin de se presser ;
- elle envoie un **correctif** ou une **annulation** si une réservation change ;
- elle te **prévient** quand quelque chose mérite ton attention (stock
  insuffisant, nombre de voyageurs inconnu…).

Quelques mots utilisés partout :

| Terme | Signification |
|---|---|
| **Logement** | Un bien loué dans Lodgify. |
| **Lieu** | Une adresse. Elle regroupe un ou plusieurs logements qui partagent le même stock de linge, la même blanchisserie et les mêmes ramassages. |
| **Ramassage** | Passage de la blanchisserie pour emporter le linge sale d'un ou plusieurs départs. |
| **Retour** | Livraison du linge propre, séparée du ramassage. La blanchisserie la fait quand elle veut avant la date limite. |
| **Préavis** | Nombre de jours ouvrés entre le mail et le ramassage. |
| **Réserve** | Linge propre toujours gardé de côté, jamais compté comme disponible. |

## 2. Ouvrir l'interface et s'y déplacer

Dans Home Assistant, clique sur **Intendance** dans le menu latéral (ou
Paramètres → Modules complémentaires → Intendance (Lodgify) → **Ouvrir l'interface
web**). Elle s'ouvre aussi depuis l'application Home Assistant, chez toi comme
à distance, avec ta connexion Home Assistant habituelle : pas de mot de passe
supplémentaire. Ton nom Home Assistant apparaît dans le Journal à côté de
chaque modification.

L'interface suit le mode clair ou sombre de Home Assistant. Une couleur par
personne : vert pour le ménage, bleu pour la blanchisserie, orange pour toi.

**Cinq onglets** (en haut sur ordinateur, en bas sur téléphone) :

| Onglet | Pour |
|---|---|
| **Aujourd'hui** | ce qu'il faut faire maintenant et les prochains ramassages. Le compteur indique le nombre de points à traiter. |
| **Planning** | l’agenda en fil : séjours, ménages, ramassages et retours, jour par jour. |
| **Tâches** | réparations, achats, entretien, améliorations, administratif. |
| **Stock** | le stock de linge, sa projection, l'inventaire, les lots et les statistiques. |
| **Logement** | ménage, coûts, messages notés, journal, et tous les réglages. |

La barre **Colle ou dicte un message** est présente sur chaque onglet (bouton
**Noter un message** en haut sur ordinateur, touche <kbd>n</kbd>).

Un ramassage s'ouvre dans un **panneau latéral**, par-dessus la page (en plein
écran sur téléphone) : la liste ou le planning restent visibles derrière.

**Clavier** (ordinateur) : <kbd>/</kbd> ou <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>K</kbd>
ouvre la palette de commandes (aller à une page, lancer un passage) ;
<kbd>1</kbd> à <kbd>5</kbd> changent d'onglet ; dans le Planning, <kbd>←</kbd>
<kbd>→</kbd> changent de période et <kbd>t</kbd> revient à aujourd'hui ;
<kbd>Échap</kbd> ferme le panneau ; <kbd>?</kbd> affiche l'aide-mémoire.

L'icône **?** en haut à droite ouvre ce guide.

## 3. Ce qui se passe automatiquement

L'application tourne **toutes les heures**, sans que tu aies à intervenir.

| Quoi | Quand |
|---|---|
| Annonce d'un ramassage | Les jours ouvrés de la blanchisserie, entre 9 h et 19 h (réglable), dès que le préavis est atteint. |
| Correctif (linge ou date de retour modifiés) | Dans l'heure qui suit le changement, dans la plage d'envoi (sinon à son ouverture). Si tu as choisi « Correctifs à valider » (Réglages), il attend dans « À faire » que tu l'envoies ; si tu as choisi « Désactivés », rien ne part. |
| Annulation (toutes les réservations du ramassage annulées) | Dans l'heure, dans la plage d'envoi (sinon à son ouverture). |
| Mail « ⚠️ point à vérifier » | Quand la liste des alertes change. |

Exemple avec une blanchisserie ouverte du lundi au vendredi, un préavis de
2 jours ouvrés et un linge sale qui n'attend pas plus de 3 jours :

| Départs | Ramassage | Mail envoyé le |
|---|---|---|
| Vendredi et dimanche | Lundi (un seul passage) | Jeudi |
| Samedi | Lundi | Jeudi |
| Mercredi, puis dimanche suivant | Mercredi, puis lundi | Lundi, puis jeudi |

Les jours fériés français comptent comme le week-end.

Une réservation de dernière minute est annoncée au passage suivant, même si
son préavis est déjà dépassé.

Tu peux aussi envoyer une annonce ou un correctif **tout de suite** depuis
« À faire » ou le panneau d'un ramassage (bouton **Envoyer**).

## 4. Aujourd'hui

La page d'accueil se lit de haut en bas : ce qui m'attend, ce qui se passe
aujourd'hui et demain, puis les indicateurs.

![Aujourd'hui](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/etat.png)

1. **Bandeau d'état** : « N choses à traiter » (touche-le pour y aller) ou
   « Tout est en ordre », avec le prochain événement.
2. **À traiter** : les 3 plus urgentes, les autres repliées (détail ci-dessous).
   Une alerte se ferme par **Ignorer** (tant qu'elle ne change pas) ou
   **Plus tard** (masquée jusqu'à demain matin).
3. **Aujourd'hui** et **Demain** : un agenda unique, trié par heure, qui mêle
   départs et arrivées 🔑, ménages, ramassages, retours de linge, fermetures et
   SMS manuels, avec une ligne rouge « maintenant ». Chaque ligne a **une
   action principale** quand il y a quelque chose à faire (Annoncer, Reçu,
   Assigner, Envoyer / Renvoyer le SMS) et les autres dans **⋯**. Un statut
   n'est affiché que s'il sort de l'ordinaire.
4. **Cette semaine** : nombre de ménages, ramassages et retours des jours
   suivants, vers le Planning.
5. **Indicateurs** : stock le plus bas sur 14 jours (avec sa courbe) et linge
   chez la blanchisserie ; en pied de page, dernier e-mail, synchro Lodgify et
   dernier passage. **Lancer un passage** et **Envoyer un SMS** sont dans le
   menu **⋯** en haut.

**À traiter** : une liste triée par urgence.

- **Annonce à envoyer** et **Correctif à envoyer** : bouton **Envoyer
  maintenant** / **Envoyer le correctif** (confirmation demandée), ou laisse
  le passage horaire s'en charger ;
- **Annulation à envoyer** : partira au prochain passage ;
- **Alertes** (en rouge) : nombre de voyageurs inconnu, linge propre qui
  manquerait, stock insuffisant, aucune adresse de blanchisserie, dernier
  passage en échec, Lodgify qui refuse les appels… avec un lien **Détail** ;
- **Informations** : indisponibilité de la blanchisserie dans les 30 jours.

Chaque **alerte** explique la situation et propose des **actions pour y
remédier**, par exemple :

| Alerte | Actions proposées |
|---|---|
| Blanchisserie indisponible : le linge attendra sa réouverture | Gérer à la main, Ajouter une consigne au mail, Voir les indisponibilités |
| Nombre de voyageurs inconnu | Ouvrir Lodgify pour corriger la réservation, Ajuster le linge, Règle des voyageurs inconnus |
| Linge propre nécessaire avant son retour possible | Mettre à jour le stock, Ajuster le retour |
| Retour demandé trop tard ou avant le délai convenu | Revenir au retour automatique / Ajuster le retour |
| Fusion : le linge sale attendra trop | Séparer la fusion |
| Stock insuffisant | Mettre à jour le stock, Planning |
| Dernier passage en échec | Relancer un passage, Tester Brevo |

**Acquitter** une alerte la range dans « Alertes acquittées » (repliée, avec
la date et l'auteur) et la retire du compteur et des mails « point à
vérifier ». Elle **revient d'elle-même si elle change** (autre date, autre
réservation). **Réactiver** la remet dans « À faire ». Un acquittement expire
au bout de 90 jours.

Quand il n'y a rien à faire, un bandeau vert l'indique.

**Quatre indicateurs** : prochain ramassage, article le plus tendu sur 14 jours
(avec sa courbe et la réserve), ramassages non encore annoncés, dernier mail
envoyé.

**Prochains ramassages · 14 jours** : une ligne par ramassage, avec la date,
le nombre de pièces, le statut, les logements ou départs, la date de retour et
la première alerte. Clique une ligne pour ouvrir son panneau. Les ramassages
plus lointains sont repliés sous « Plus tard ».

**Lancer un passage** fait tout de suite ce que le passage horaire ferait,
même hors de la plage d'envoi.

**Actualiser** (touche `r`, aussi sur le Planning) relit tout de suite
les réservations Lodgify, sans rien envoyer. Sans ce bouton, l'interface
réutilise les données de moins de 5 minutes.

### Statuts

Chaque statut a une couleur, une icône et un libellé :

| Statut | Sens |
|---|---|
| Prévu · annonce le … | calculé, pas encore annoncé |
| À annoncer | le préavis est atteint : l'annonce part au prochain passage |
| Annoncé | mail envoyé, rien n'a changé depuis |
| Correctif en attente | le ramassage a changé depuis l'annonce |
| Modifié, non signalé | il a changé depuis l'annonce, correctifs désactivés |
| Annulation à envoyer | toutes ses réservations ont été annulées |
| Géré à la main | aucun mail automatique pour ce ramassage |

Badges complémentaires : **Fusionné**, **Ajusté**, **Manuel**.

Sur téléphone, chaque alerte n'affiche qu'un bouton **⋯** : il ouvre en bas
de l'écran l'explication et les actions disponibles (dont Acquitter). Touche
en dehors pour fermer. L'en-tête de l'interface est masqué, Home Assistant
affichant déjà le titre du panneau.

<img src="https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/etat-mobile.png" alt="Aujourd'hui sur téléphone" width="300"> <img src="https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/etat-mobile-actions.png" alt="Menu des actions" width="300">

## 5. Le panneau d'un ramassage

![Panneau d'un ramassage](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/etat-panneau.png)

En haut : statut, date, lieu, nombre de départs, date limite de retour et
alertes.

**Date du ramassage** : choisis une autre date puis **Changer la date**. La
date calculée est gardée et affichée (« prévu initialement le … », puce
« Date modifiée » dans le Planning) ; **Revenir au …** la rétablit. La date ne
peut pas précéder le dernier départ du lot ; un jour non ouvré de la
blanchisserie est accepté mais signalé. Si le ramassage était déjà annoncé,
l'annonce suit la nouvelle date et un **correctif** part à la blanchisserie
(sauf si les correctifs sont désactivés).
Aussi accessible par **⋯ → Changer la date…** dans l'Agenda.

Puis les **actions** :

- **Envoyer l'annonce** / **Envoyer le correctif** : tout de suite, même avant
  la date d'annonce prévue ;
- **Gérer à la main** : plus aucun mail automatique pour ce ramassage (il reste
  compté dans le stock) ; **Reprendre l'envoi auto** annule ;
- **Fusionner avec le …** : réunit ce ramassage et le suivant en un seul
  passage, à la date du second (alerte si le linge sale attend trop). Si le
  premier était annoncé, une annulation part pour lui et un correctif pour le
  second ; **Séparer** revient au calcul ;
- **Oublier l'annonce** : l'application considère que le mail n'est jamais
  parti et le renverra au prochain passage (après un test, ou si la
  blanchisserie ne l'a pas reçu).

**Linge à reprendre** : quantité calculée et quantité à reprendre, modifiable
avec **−** et **+**. Les lignes modifiées sont surlignées ; les autres suivent
le calcul.

**Retour du linge propre** : Automatique (la date calculée), J+2, J+3, J+5 ou
J+7 jours ouvrés, Aucune date, ou Date précise. **Chaque choix indique son
effet sur le stock** des 30 prochains jours (« stock suffisant », « réserve
entamée le … », « rupture le … ») : tu choisis en connaissance de cause.

**Mail** : une note ajoutée pour ce ramassage, ou un texte qui remplace son
bloc (variables `{date}`, `{linge}`, `{retour}`…), avec l'aperçu exact du mail.

**Enregistrer** applique les changements ; **Tout rétablir** les retire. Pour
un ramassage déjà annoncé, toute modification crée un correctif (envoyé au
prochain passage, à valider ou désactivé selon les Réglages).

Les ajustements sont rattachés aux réservations du ramassage : ils le suivent
même si sa date change.

**Historique** : les mails déjà envoyés pour ce ramassage.

### Retours du linge

Une fois le linge ramassé, il apparaît dans **Retours attendus** (page
Aujourd'hui) et dans le Planning, à sa date de retour attendue (date limite
demandée, sinon fin du délai convenu, sinon 7 jours après le ramassage).
Touche-le pour :

- **Marquer comme revenu** (aujourd'hui ou une date passée) : le linge repasse
  dans le stock propre à cette date, les calculs et alertes se mettent à jour ;
- **Reporter le retour** si la blanchisserie annonce un retard : +1, +2, +3 ou
  +5 jours ouvrés, ou une autre date. Aucun mail n'est envoyé ;
- **Revenir à la date prévue** pour annuler l'un ou l'autre.

Sans action de ta part, le linge est considéré comme revenu à sa date attendue.

<img src="https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/retour-mobile.png" alt="Retour du linge" width="300"> <img src="https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/planning-mobile.png" alt="Planning en liste sur téléphone" width="300">

## 6. Planning

![Planning](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/planning.png)

Une seule vue, l'**agenda en fil** : un trait vertical continu, un point par
jour (plein pour aujourd'hui), les événements posés le long du fil — départs
et arrivées, ménages, ramassages, retours de lots (« Retour prévu », « Retour
du linge », « Linge revenu »), SMS — avec leurs pastilles, alertes repliées et
menus ⋯, comme sur Aujourd'hui. Les jours sans rien de prévu sont regroupés en
un petit nœud dépliable. La ligne « maintenant » marque l'heure.

En haut, une **bande-semaine** (un point sous les jours chargés, orange ou
rouge s'il y a quelque chose à traiter ; touche un jour pour y aller), les
flèches pour changer de semaine (← remonte jusqu'à 9 semaines en arrière),
les filtres **Tout / Linge / Ménage** et le bouton de réglage (départs et
arrivées, SMS manuels, choix du lieu). **Charger 14 jours de plus** en bas.

**Détails du stock** (sous chaque jour, et sous les périodes sans rien de
prévu) : avec le linge propre au placard en fin de journée, réserve comprise,

- combien de **lits doubles** et de **lits simples** on peut encore faire, les
  serviettes pour combien de personnes et le linge de séjour pour combien
  d’arrivées, avec l’article qui limite ;
- la même chose en **hypothèse pessimiste** : tous les lits doubles du logement
  faits à chaque séjour (par exemple 2 adultes qui défont les 2 lits doubles) ;
- chaque article, sous la forme « 3 grandes serviettes (dont 2 de réserve) ».

Le stock dans le temps (courbes par article) et les lots sont dans l'onglet
**Linge**. Les anciennes vues (Frise, Stock, Semaine, Liste, Tableau) ont été
retirées ; leurs liens ouvrent l'agenda, ou Linge pour le stock et les lots.

Hypothèse de la projection : chaque lot revient à sa date limite, sinon à la
fin du délai convenu avec la blanchisserie, sinon 7 jours après le ramassage.

## 6 bis. Messages et tâches

### Noter un message

L'intervenant et la blanchisserie n'ont pas accès à l'application : tu y notes ce
qu'ils te disent par SMS, message vocal ou téléphone.

1. Touche **Colle ou dicte un message**, puis choisis de qui il vient.
2. Colle le texte, ou touche le micro du clavier pour dicter.
3. **Trouver les actions** : les passages reconnus sont surlignés, avec une action
   proposée pour chacun. Décoche, corrige ou ajoute une tâche.
4. **Enregistrer**. Le message est gardé avec ses actions (Logement → Messages notés).

| Exemple | Action proposée |
|---|---|
| « C'est fini » (ménage) | ménage terminé, sur le dernier départ |
| « Linge récupéré » (blanchisserie) | enlèvement confirmé, à la date du message (« hier » est compris) |
| « Linge déposé » (blanchisserie) | retour du plus ancien lot attendu |
| « 2 machines de 23 kg » | lessives du dernier lot sans saisie (tarifs du lieu nécessaires) |
| « Il reste 3 torchons » | stock propre corrigé, si l'article est suivi |
| « Plus de papier toilette », « il manque des éponges » | achat |
| « L'évier est bouché » | réparation |

La lecture se fait par mots-clés, dans le module, sans service externe. Elle peut
se tromper : c'est pour cela que tu valides.

### Tâches

Une tâche a un type, une date prévue, une échéance, une note, un coût et jusqu'à
8 photos. L'échéance **Avant la prochaine arrivée** est attachée à une
réservation : elle suit sa date, passe à l'arrivée suivante si elle est annulée,
et reste « en retard » une fois l'arrivée passée.

Si tu la reprogrammes après cette arrivée, ici ou dans Todoist, elle vise la première
arrivée à partir de sa nouvelle date et quitte l'encadré d'Aujourd'hui.

La carte verte d'**Aujourd'hui** montre les tâches en retard ou à finir avant la
prochaine arrivée. Le **Planning** les affiche au jour prévu, sinon à l'échéance
(filtre « Tâches »). La page d'une tâche propose les **jours sans voyageurs**.

Un rappel quotidien par notification Home Assistant se règle dans Logement →
Rappels des tâches. Le capteur `sensor.intendance_taches` compte les tâches à faire.

Les photos sont réduites par le navigateur, sans position GPS ni autres
métadonnées, et supprimées après 6 mois (sauf celles des tâches en cours).

### Todoist

Facultatif. **Logement → Todoist** envoie les tâches dans le projet de ton choix.

1. Dans Todoist : Paramètres → Intégrations → Développeur, copie le jeton API.
2. Colle-le dans l'option **Jeton API Todoist** du module, enregistre et redémarre.
3. Dans Logement → Todoist, touche **Découvrir mes projets**, puis choisis un projet
   ou une section. Un projet créé plus tard apparaît après **Redécouvrir**.
4. Règle **Envoi** sur **En service** : rien ne part en *Rodage* (qui montre ce qui serait
   envoyé) ni en *Désactivé*. L'encadré en haut de la page indique l'état et le dernier
   échange.

Chaque type de tâche a ses valeurs par défaut : envoi, destination, date prévue,
heure, échéance, priorité, durée et rappel. Une date choisie sur la tâche passe
toujours avant la règle. Avec la formule gratuite de Todoist, l'échéance est écrite
dans la description.

Une tâche terminée ou redatée d'un côté l'est de l'autre. Ce qui est fait ici part
aussitôt ; ce qui est fait dans Todoist est repris quand tu ouvres Aujourd'hui, Planning ou
Tâches (ou que tu reviens dans l'application), et toutes les 10 minutes. Si la
date a changé des deux côtés, celle saisie ici l'emporte. Titre, note et échéance
suivent toujours ce module. Une tâche supprimée dans Todoist reste à faire ici.
Les autres tâches **planifiées** (date ou échéance) des projets et sections choisis
s'affichent dans l'onglet Tâches et à leur jour dans Aujourd'hui et Planning, relues
toutes les 10 minutes environ. Tu peux les terminer ici ; le reste se modifie dans
Todoist. Celles en retard ne figurent que dans l'onglet Tâches. Case à décocher dans
Logement → Todoist si tu ne les veux pas.

La note part avec la tâche (elle peut reprendre un passage du message reçu) ; les
photos ne partent pas.

### Rupture de stock

Dans **Stock**, touche un article en rupture : date, cause, stock propre autour de
cette date, et effet de chaque achat possible. **Créer l'achat** l'ajoute aux tâches.

## 7. Linge (stock, lots, statistiques)

L'onglet **Stock** a trois volets : **Stock**, **Lots** et **Statistiques**.

**Lots** : les lots **à la blanchisserie** (enlevés, retour attendu), **à
enlever** (prochains ramassages) et **revenus** (60 derniers jours). Pour
chaque lot : date d'enlèvement, date de retour prévue, séjours concernés
(nom, dates, voyageurs, lits) et un **commentaire** libre (taches, facture…).
Tout se fait par le menu **⋯** de chaque lot (ou en touchant le lot) :
**Enlèvement réalisé** / **Enlevé un autre jour…** (le jour venu, une fois
annoncé), **Reçu aujourd'hui** / **Reçu un autre jour…** quand la
blanchisserie a déposé, **Pas reçu…** (nouvelle date attendue), **Revenir à la
date prévue**, **SMS…** et **Commentaire…**. Sans clic, l'enlèvement est
considéré comme fait à sa date et le retour comme reçu à sa date prévue
(« non confirmé »).

**Statistiques** : enlèvements par mois (12 mois), durée de traitement
(moyenne, médiane, extrêmes, en jours calendaires de l'enlèvement au retour),
durée sur les seuls retours confirmés à la main, et part des lots revenus
avant leur date limite. Un résumé de chaque lot est gardé environ 13 mois ;
l'historique commence avec la version 3.9.0 (plus les lots encore en mémoire).

### Lessives et coûts

**Tarifs** : *Configuration → Lieux → tarifs de la blanchisserie*. Une ligne
par prestation (par défaut « Machine 18 kg » et « Machine 23 kg », prix à
renseigner), prix unitaire TTC. On peut en ajouter (séchage, repassage…) ou en
retirer.

**Saisir les lessives d'un lot** : au retour, d'après le ticket laissé par la
blanchisserie (ou la photo envoyée par le personnel de ménage). Menu **⋯** du
lot → **Lessives du ticket…**, ou le lien « Saisir les lessives du ticket » sur
les lots revenus. Une ligne − / + par prestation, la date du ticket, puis
Enregistrer. Le prix est figé à la saisie : un changement de tarif ne réécrit
pas les lots déjà saisis. Chaque saisie est notée dans le Journal.

Un réglage du même bloc choisit comment la facture mensuelle regroupe les lots :
par **date du ticket** (retour, par défaut) ou par **date d'enlèvement**.

**Statistiques → Coûts de la blanchisserie** : coût sur 12 mois, nombre de
lessives (et par lot), coût moyen par lot et par séjour, répartition par
prestation. **Contrôle de la facture** : pour chaque mois (selon ce réglage), le
montant calculé d'après les tickets ; saisis le montant de la facture reçue,
l'écart s'affiche (positif = facturé en plus). Les lots revenus sans lessives
saisies sont signalés, car le contrôle est alors incomplet.

### Stock

**Corriger une valeur** : dans « Détail et corrections du stock », touche un
nombre (Total, Sorti, Propre ou Réserve) ; un sélecteur − / + s'ouvre, avec
Valider et Annuler. Les calculs automatiques repartent de la valeur corrigée :

- **Total** : linge possédé (achat, perte) ;
- **Propre** : ce qui est au placard ; le linge sorti ne change pas, le total
  s'ajuste ;
- **Sorti** : le total ne change pas ; l'écart est rattaché au linge sale qui
  attend le prochain ramassage, sinon au dernier lot à la blanchisserie, et
  revient propre avec ce lot ;
- **Réserve** : fixée à la main pour cet article (bouton « Revenir à
  l'automatique »).

**Inventaire** : bouton **Inventaire** en haut de l'onglet Linge. Un article
par écran, « combien de … propres au placard ? » avec − / + (ou **Pas
compté**), puis un récapitulatif des écarts et **Valider l'inventaire**. Les
totaux des articles comptés sont ajustés, l'inventaire est daté, enregistré
(historique repliable sur la page) et journalisé dans les modifications de
configuration.

![Stock](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/stock.png)

### Explorer dans le temps

En haut de chaque lieu, un graphique montre le linge propre jour par jour
sur 60 jours, pour **un ou plusieurs articles à la fois** : une courbe de
couleur par article, sa réserve en pointillé de la même couleur, ▲ ramassages,
▼ retours de linge propre, point rouge les jours de manque. Avec un seul
article, la zone sous la réserve est en orange.

- Coche ou décoche les articles dans les pastilles au-dessus du graphique
  (un point orange ou rouge signale ceux qui passent sous la réserve ou
  manquent) ; « Tous » les affiche tous, « Un seul » revient au dernier
  touché. L'article le plus tendu est choisi par défaut, puis ta sélection
  est retenue sur l'appareil.
- **Touche ou glisse** sur le graphique (survol à la souris) pour choisir un jour,
  ou utilise ‹ ›, le sélecteur de date et « Aujourd'hui ». Au clavier : ← →.
- Sous le graphique, l'état de **tous les articles** ce jour-là : pièces propres
  sur le total, barre avec la réserve, mouvements du jour (lits faits, retour),
  et les événements (ramassage, retour, lits faits, alertes).
- Toucher un article de la liste l'ajoute au graphique ou l'en retire ; toucher une petite projection du tableau l'affiche seul.
- Lien direct vers un jour : `/stock?jour=AAAA-MM-JJ`.

### Tableau

Un tableau par lieu (la colonne Article reste visible quand on fait défiler sur téléphone) :

| Colonne | Signification |
|---|---|
| **Total** | Tout le linge du lieu, où qu'il soit. **La seule colonne que tu modifies.** |
| **Sorti** | Dans les lits, sale en attente ou à la blanchisserie. |
| **Propre** | Au placard (total moins sorti). |
| **Réserve** | Linge toujours gardé de côté (réglée dans Lieux). |
| **Dispo** | Propre moins réserve. |
| **Min. 30 j** | Plus bas stock propre projeté sur 30 jours, et sa date. |
| **Rupture prévue** | Premier jour où l'article manquerait, s'il y en a un. |
| **Projection 30 j** | Courbe du stock propre, avec la réserve en pointillé. |

Mets le total à jour **après chaque achat, perte, linge abîmé ou inventaire**,
avec un **motif** (visible dans le Journal).

## 7 bis. Ménage

La page **Ménage** (onglet Logement) gère qui fait le ménage à chaque départ de voyageurs, les
absences, et envoie à l'intervenant un **SMS de rappel la veille** (Lodgify
prévient quand une tâche est assignée, mais ne rappelle pas la veille). Les
tâches Lodgify restent la référence pour le reste (photos de fin de ménage).

![Ménage](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/menage.png)

Les ménages apparaissent aussi sur **Aujourd'hui** et dans le **Planning**
(filtre « Ménage ») : intervenant, arrivée le même jour, état du SMS, et
« Assigner » quand personne n'est prévu.

**Rotations** (60 prochains jours). Une rotation = un départ, calculé à partir des
réservations Lodgify : date, logement, heure de départ, arrivée suivante
(heure si le même jour, voyageurs, lits à préparer issus du calcul du linge),
intervenant, origine (auto / manuel) et état du SMS. Les rotations sans
personne remontent en tête.

- Le menu de l'intervenant permet de choisir quelqu'un (la rotation passe en
  **manuel** : le calcul ne la change plus), « Personne », ou « Auto » pour la
  rendre au calcul.
- **Envoyer / Renvoyer** envoie le rappel tout de suite.
- **Date…** (ou **⋯ → Changer la date…** dans l'Agenda) : déplace le ménage
  entre le départ et l'arrivée suivante, et/ou change son heure. La date et
  l'heure calculées restent affichées (« prévu initialement le … ») ;
  **Revenir au …** les rétablit. Si le rappel de l'ancienne date était déjà
  parti, une annulation est envoyée et le nouveau rappel part la veille de la
  nouvelle date.

**Affectation automatique**, recalculée à chaque passage : le **titulaire** du
lieu s'il est actif et disponible, sinon le premier **remplaçant** disponible
(ordre 1, 2…), sinon la rotation est **non couverte**.

**Intervenants** : nom, téléphone, actif, et pour chaque lieu un rôle
(titulaire ou remplaçant, avec son ordre). **SMS de test** vérifie le numéro.
**Supprimer** efface aussi ses absences et son numéro dans l'historique.

**Indisponibilités** : calendrier mensuel par intervenant. Ajouter une période
affiche d'abord **l'impact** (rotations qui changent d'intervenant ou
deviennent non couvertes) avant de valider. Le motif est facultatif : n'y mets
pas de raison médicale.

**Réglages** (Configuration → Ménage)

| Réglage | Rôle |
|---|---|
| **SMS de rappel** | *Désactivé* (rotations et alertes seulement), *Rodage* (tous les SMS partent vers le numéro du gérant, préfixés « [TEST Nom] »), *En service* (vers les intervenants). |
| **Heure d'envoi la veille** | 18h00 par défaut. Une rotation qui apparaît après cette heure (réservation de dernière minute) part tout de suite. |
| **Alerter à moins de (jours)** | 90 par défaut : au-delà, une rotation non couverte n'est pas signalée. |
| **Numéro du gérant** | Cité dans chaque SMS (l'expéditeur alphanumérique ne permet pas de répondre) ; reçoit les SMS en rodage. |
| **Expéditeur SMS** | Nom d'expéditeur Brevo, 11 caractères. Il faut des crédits SMS chez Brevo. |
| **Retirer les accents** | Un caractère comme ê, î ou ç fait passer le SMS en Unicode et le coupe à 70 caractères. |
| **Horaires par lieu** | Heures habituelles de départ et d'arrivée (11h et 16h par défaut), reprises dans les SMS. |
| **Libellés courts** | Nom du logement dans les SMS (pas forcément le nom commercial). |
| **Modèles** | Rotation, rappel, changement, annulation, avec aperçu et nombre de SMS. |

**Rappels SMS**

- Un SMS par intervenant et par jour, regroupant toutes ses rotations du lendemain.
  Exemple : `Rappel menage demain 12/01 : Pins - depart 11h. Arrivee 16h (4 pers., 2 lits doubles + 1 simple). Questions : 06 …`
- Si une rotation change après l'envoi (dates, voyageurs, intervenant, absence
  saisie après coup), un SMS de **changement** part ; si l'intervenant n'a plus
  rien ce jour-là (réservation annulée, remplacé), un SMS d'**annulation**.
- Un rappel envoyé n'est jamais renvoyé après un redémarrage, une mise à jour du
  module ou un changement de réglage (libellés, horaires, modèles) : seul un vrai
  changement de la rotation déclenche un SMS de changement, au plus un par heure
  et 3 par intervenant et par jour (au-delà, tu es alerté pour prévenir à la main).
- En cas d'échec, 3 essais espacés de 10 minutes, puis alerte.
- Remise suivie chez Brevo comme pour la blanchisserie : l'état du SMS passe à
  « délivré » ou « non délivré » dans les Rotations (touche-le pour le Suivi
  détaillé). Un rappel non délivré déclenche une alerte pour prévenir
  l'intervenant à la main.
- Historique des SMS (numéros masqués) dans le Journal, conservé 12 mois.

**Alertes au gérant** (notification Home Assistant et mail d'alerte) :
rotation non couverte à moins de 90 jours (à la détection, puis à J-7 et J-2),
SMS non envoyé après 3 essais, réservations Lodgify non mises à jour depuis
plus de 6 heures. Les rotations non couvertes apparaissent aussi sur Aujourd'hui.

**Fiabilité** : l'option `healthchecks_menage_url` est pingée chaque soir une
fois les rappels du lendemain partis (même s'il n'y en a pas). Règle le check
sur une période d'un jour et une marge de 30 minutes : sans ping à 18h30, tu
es prévenu et peux appeler l'intervenant.

**Capteurs Home Assistant** : `sensor.blanchisserie_prochaine_rotation`
(date, logement, intervenant, état du SMS) et
`sensor.blanchisserie_rotations_non_couvertes` (nombre).

**Données personnelles** : noms, numéros et absences des intervenants restent
dans le stockage du module sur Home Assistant. Les numéros sont masqués dans
le Journal et le journal des modifications ne contient pas de noms.

### SMS exceptionnel

Le bouton **SMS** (Aujourd'hui, Journal, palette `/`) et les liens **SMS…**
(rotations de ménage, cartes de la vue Lots, détail d'un ramassage) ouvrent un
assistant en quatre étapes :

1. **Sujet** : une rotation de ménage, un ramassage, un retour attendu, ou un message libre.
2. **Destinataire** : l'intervenant affecté ou le numéro SMS de la blanchisserie
   est proposé en premier, puis les autres intervenants, toi, ou un autre numéro.
   Le numéro s'affiche et peut être **modifié pour cet envoi seulement** (la fiche
   n'est pas changée).
3. **Message** : texte proposé selon le sujet (rappel de ménage, annonce du
   ramassage…), modifiable, avec le nombre de caractères et de SMS, et un bouton
   pour retirer les accents.
4. **Confirmation** : récapitulatif (destinataire, numéro, expéditeur, texte) puis envoi.

L'envoi est noté au **Journal** (« SMS manuel », avec le suivi de remise et la
mention « numéro modifié pour cet envoi » le cas échéant, conservé 12 mois),
dans le **Planning** (filtre « SMS manuels », vues Liste, Tableau et Semaine),
sur la rotation dans l'onglet **Ménage** et sur **Aujourd'hui**.

## 8. Configuration

L'onglet Configuration regroupe tout ce qui se règle une fois, puis de temps
en temps :

![Configuration](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/configuration.png)

### Logements

La liste est récupérée automatiquement depuis Lodgify. Un logement ajouté
dans Lodgify apparaît ici, « non suivi ».

![Page Logements](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/logements.png)

Pour chaque logement :

1. choisis son **lieu** ;
2. coche **Suivre ce logement** ;
3. indique le nombre de **lits doubles** et de **lits simples** ;
4. si besoin, ouvre **Linge par séjour** pour changer une quantité pour ce
   logement uniquement (par exemple 1 serviette à mains au lieu de 2 dans un
   studio). Une case vide reprend la valeur par défaut de l'article.

Un logement non suivi est ignoré : ni calcul, ni mail. Un logement supprimé de
Lodgify est signalé « absent de Lodgify ».

### Lieux

Un lieu correspond à une adresse : un stock, une blanchisserie, des ramassages
communs à ses logements.

![Page Lieux](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/lieux.png)

| Champ | Rôle |
|---|---|
| **Nom du lieu** | Apparaît dans l'objet et le texte des mails. |
| **Mail(s) de la blanchisserie** | Destinataires des annonces. Plusieurs adresses possibles, séparées par des virgules. Sans adresse, rien n'est envoyé et une alerte te prévient. |
| **Copie à** | Pour garder une trace des mails (par exemple ta propre adresse). |
| **Formule d'appel**, **Signature** | Début et fin des mails. |
| **SMS en plus** | Facultatif : numéro au format +33… et expéditeur SMS (11 caractères, lettres et chiffres). Il faut des crédits SMS chez Brevo. Le texte se règle dans **Modèle des SMS** : message d'annonce, ligne de chaque ramassage (`{ramassages}`), message d'annulation, avec aperçu et nombre de SMS facturés. Un SMS refusé est noté au Journal sans bloquer le mail. |
| **Jours ouvrés** | Jours où la blanchisserie ramasse et livre. |
| **Exclure les jours fériés français** | Les jours fériés sont traités comme le week-end. |
| **Préavis** | Jours ouvrés entre le mail et le ramassage. |
| **Linge sale : attente maximale** | Nombre de jours au-delà duquel le linge sale ne doit pas rester au lieu. Plus il est grand, plus les ramassages sont regroupés. |
| **Réserve de sécurité** | Nombre de jeux complets (du plus grand logement du lieu) toujours gardés propres. |
| **Délai de retour convenu** | Jours ouvrés dont la blanchisserie a besoin pour rendre le linge propre (0 = aucun). Le linge d'un ramassage n'est jamais demandé avant ce délai ; s'il manquerait plus tôt, une alerte le signale. Les calculs de stock comptent son retour à la fin de ce délai. |
| **Indisponibilités de la blanchisserie** | Sous chaque lieu : périodes de vacances ou de fermeture (du, au inclus, motif). Voir ci-dessous. |
| **Modèle des mails d'annonce** | Format (complet ou court), objet, introduction, bloc de chaque ramassage et conclusion, avec des variables. Voir [Les mails envoyés](#9-les-mails-envoyés-à-la-blanchisserie). |

**Indisponibilités de la blanchisserie** : ajoute une période (dates de début
et de fin incluses, motif facultatif) dans la carte sous le lieu. Ces jours
comptent comme non ouvrés dans **tous les calculs** :

- aucun ramassage ni retour n'est placé pendant la période : le linge des
  départs qui précèdent est ramassé avant la fermeture si l'attente maximale
  le permet, sinon au premier jour ouvert ensuite (avec un avertissement) ;
- le **préavis** se compte en jours ouverts : l'annonce d'un ramassage prévu
  juste après la fermeture part avant celle-ci. Les annonces partent aussi
  pendant la fermeture si besoin (la blanchisserie les lira à son retour) ;
- les **dates limites de retour** et le **délai convenu** ne comptent que les
  jours ouverts ; si le linge propre manquerait pendant la fermeture, une
  alerte propose de puiser dans la réserve ou d'acheter du linge ;
- le **stock projeté**, la page Aujourd'hui (bandeau 30 jours avant), le Planning
  (jours surlignés) et le calendrier (événement « Blanchisserie
  indisponible ») en tiennent compte.

Supprimer une période recalcule tout ; un ramassage déjà annoncé et déplacé
part en correctif ou en annulation comme pour un changement de réservation.

**Créer un lieu** : en bas de la page. **Supprimer un lieu** : possible
seulement quand plus aucun logement n'y est rattaché.

Pour **tester** sans déranger la blanchisserie, mets ta propre adresse comme
blanchisserie, lance un passage depuis la page Aujourd'hui, puis remets la bonne
adresse.

### Articles

Le catalogue des articles de linge suivis.

![Page Articles](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/articles.png)

Chaque article a une **règle de calcul** et une **quantité par défaut** :

| Règle | Exemple |
|---|---|
| par lit double | 1 parure, 1 drap housse, 1 taie de traversin par lit double occupé |
| par lit simple | 1 parure, 1 drap housse par lit simple occupé |
| par lit | 1 alèse par lit occupé, double ou simple |
| par voyageur | 1 grande et 1 petite serviette par voyageur |
| par séjour | 2 serviettes à mains, 1 tapis de bain, 3 torchons par séjour |
| par canapé-lit utilisé | 1 parure de canapé-lit quand les lits ne suffisent pas |

Le nombre de lits occupés et de voyageurs dépend des règles de la page
[Calculs](#calculs).

Pour **ajouter** un article (serviettes de plage, alèses…), remplis la
dernière ligne. Pour **retirer** un article, coche « retirer » : il disparaît
aussi du stock et des quantités par logement. Pense ensuite à saisir son stock
dans la page Stock.

### Calculs

Règle comment les voyageurs d'une réservation sont répartis dans les lits, et
montre le résultat avant de l'appliquer aux vraies réservations.

![Page Calculs](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/calculs.png)

**Règles de répartition**

| Règle | Par défaut | Effet |
|---|---|---|
| Les adultes dorment par deux dans les lits doubles | oui | Décoché : les adultes sont traités comme les enfants (lits simples d'abord). |
| Une ou deux personnes n'occupent qu'un lit double | oui | Décoché : un adulte et un enfant prennent un double et un simple, par exemple. |
| Un adulte seul dort en priorité dans un lit double libre | non | Coché : l'adulte qui reste seul (nombre impair d'adultes, ou adulte seul avec des enfants) prend un lit double libre avant les simples. Exemple : 3 adultes avec 2 doubles et 4 simples occupent 2 doubles au lieu d'1 double + 1 simple. |
| Les enfants dorment en priorité dans les lits simples | oui | Les enfants vont d'abord dans les simples, quel que soit l'ordre de remplissage ci-dessous ; ils ne passent dans un double que s'il ne reste plus de simple. Décoché : ils suivent l'ordre de remplissage. |
| Un adulte et un enfant peuvent partager un lit double | oui | Décoché : un lit double accueille deux adultes ou deux enfants, jamais un de chaque. Exemple : 3 adultes + 1 enfant avec 2 lits doubles et aucun simple occupent les 2 doubles et le canapé. |
| Personnes restantes après ces règles : d'abord les… | lits simples, puis lits doubles libres | « lits doubles libres, puis lits simples » : 2 adultes + 2 enfants occupent 2 doubles au lieu de 1 double + 2 simples. |
| Bébés | ne comptent pas | « serviettes seulement » : une grande et une petite serviette en plus par bébé. « comptés comme des enfants » : un lit et des serviettes. |
| Nombre de voyageurs inconnu | 0 = logement plein | Un nombre N : on prévoit le linge de N adultes. Le logement plein est plus prudent. |

S'il ne reste plus de lit, l'application compte un **canapé-lit**. Pour en
prévoir le linge, crée un article « par canapé-lit utilisé » dans la page
Articles.

**Revenir aux valeurs par défaut** rétablit les règles d'origine.

**Simulation** : choisis un logement (ou « Autre configuration de lits… »),
éventuellement une composition à tester, puis **Calculer**. Le tableau montre,
avec les règles enregistrées, les lits utilisés et le linge du séjour pour
les compositions courantes, la capacité maximale et le cas « voyageurs
inconnus ».

Les règles s'appliquent à tous les logements et à tous les ramassages non
encore ramassés : si une annonce déjà envoyée change, un correctif part au
passage suivant. La réserve de sécurité reste calculée sur le logement plein.

### Calendrier

Pour voir ramassages et retours dans un calendrier.

![Page Calendrier](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/calendrier.png)

**Dans Home Assistant (recommandé)** :

1. crée un abonnement nommé « Home Assistant » et choisis les lieux (tous, ou
   un seul) ;
2. **copie l'adresse affichée** (`http://…-lodgify-laundry:8100/calendrier/….ics`) :
   elle ne sera plus jamais montrée ;
3. Paramètres → Appareils et services → **Ajouter une intégration** →
   « Calendrier distant » (Remote Calendar) → colle l'adresse.

Le calendrier apparaît dans le panneau Calendrier de Home Assistant et dans
son application, chez toi comme à distance. Tu peux aussi t'en servir dans des
automatisations (une notification la veille d'un ramassage, par exemple).

**Dans l'agenda d'un téléphone (réseau local seulement)** : si
l'administrateur a activé le port du calendrier (voir la partie 2), l'adresse
affichée est une adresse locale et un bouton **S'abonner sur cet appareil**
apparaît. iPhone : Réglages → Calendrier → Comptes → Ajouter un compte → Autre
→ Calendrier avec abonnement. L'agenda ne se met à jour que lorsque le
téléphone est sur le réseau de la maison.

Le calendrier contient, sur la journée entière :

- **Ramassage linge** : statut, départs, linge, date limite de retour ;
- **Retour linge propre (limite)** : à la date limite ;
- **Annonce blanchisserie** : le jour où le mail partira.

Crée **une adresse par usage ou par appareil** : si un téléphone est perdu
ou si quelqu'un ne doit plus y avoir accès, clique sur **Révoquer** à sa
ligne, sans toucher aux autres. La colonne « Dernière lecture » montre si un
abonnement est encore utilisé.

L'adresse donne accès au calendrier sans connexion : ne la partage pas.

### Apparence

Logement → **Apparence** : couleur dominante de l'interface, parmi huit ou au choix.
La nuance est ajustée pour rester lisible en clair et en sombre. Les couleurs des
alertes, du ménage et de la laverie ne changent pas.

### Réglages

![Page Réglages](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/reglages.png)

| Champ | Rôle |
|---|---|
| **Adresse d'expédition** | Adresse qui envoie les mails. Elle doit appartenir au domaine authentifié chez Brevo (partie 2). |
| **Nom d'expéditeur** | Nom affiché dans la boîte de réception de la blanchisserie. |
| **Alertes envoyées à** | Qui reçoit les mails « ⚠️ point à vérifier ». |
| **Plage d'envoi des messages** | Heures où partent les messages automatiques : annonces, correctifs et annulations à la blanchisserie, SMS de changement et d'annulation du ménage. En dehors, ils attendent l'ouverture. Le rappel de ménage de la veille part à l'heure choisie pour lui ; un ménage du jour prévu avant l'ouverture est signalé tout de suite. Les envois à la main, « Lancer un passage maintenant » et tes propres alertes ne sont pas limités. |
| **Réservations provisoires** | Compter aussi les réservations au statut « tentative » dans Lodgify. |
| **Tester Brevo** | **Vérifier la connexion** contrôle la clé API sans rien envoyer et affiche le compte, l'offre et les crédits restants, l'état de l'adresse d'expédition et l'authentification de son domaine. **Envoyer le test** envoie un vrai mail à l'adresse choisie (noté « test » dans le Journal) et affiche l'identifiant Brevo du message, ou l'erreur expliquée (clé refusée, adresse IP non autorisée, expéditeur refusé, Brevo injoignable…). Aussi dans la palette de commandes. |
| **Correctifs** | *Envoyés automatiquement* au passage suivant (par défaut), ou *à valider* : ils attendent dans « À faire » jusqu'à ce que tu cliques sur « Envoyer le correctif », ou *désactivés* : rien ne part et rien n'est à valider ; le stock suit le changement et le ramassage indique « Modifié, non signalé » (un correctif reste possible depuis son menu ⋯). Les annonces et les annulations restent automatiques. |

### Home Assistant : notifications, boutons, événements, capteurs

Dans **Réglages → Home Assistant** :

![Home Assistant](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/home-assistant.png)

1. choisis le **service de notification** (par exemple
   `notify.mobile_app_iphone`, l'application Home Assistant de ton téléphone) ;
2. coche les cas à notifier : nouvelle alerte, correctif à valider ou envoyé,
   annonce envoyée, annulation, **SMS envoyé** (tout SMS : blanchisserie,
   rappels, changements et annulations de ménage, SMS manuels et de test, avec
   le destinataire et le texte ; un SMS refusé est notifié aussi), retour de
   linge attendu aujourd'hui, passage en échec ;
3. **Enregistrer**, puis **Envoyer une notification de test**.

### Suivi des SMS en direct (Nabu Casa)

L'API de statistiques de Brevo publie les événements des SMS avec du retard.
Pour les voir en quelques secondes, **Configuration → Suivi des SMS en direct →
Configurer automatiquement** : le module lit l'adresse d'accès à distance
(Nabu Casa) dans Home Assistant, crée l'automatisation « Lodgify Laundry · suivi
des SMS Brevo », fait un essai de bout en bout et active le suivi.

Si Home Assistant refuse la création de l'automatisation, la **configuration
manuelle** reste possible :

1. renseigne l'**adresse externe** de Home Assistant (Nabu Casa :
   `https://xxxxxxxx.ui.nabu.casa`) ;
2. crée une automatisation dans Home Assistant avec le **YAML affiché** (il
   contient l'identifiant de webhook propre à ton installation) ;
3. **Tester**, puis **Activer**.

Chaque SMS demande alors à Brevo d'appeler ce webhook ; l'automatisation
publie un événement `lodgify_laundry_brevo_sms` que le module lit.

Sécurité : aucun port ouvert par le module ; le webhook ne fait que publier cet
événement ; identifiant aléatoire et **signature à usage unique par SMS**
(HMAC avec un secret qui reste dans le module) ; données filtrées (état,
identifiant, heure) ; un événement non signé ou étranger est ignoré.
**Régénérer** change identifiant et secret.

Toucher une notification ouvre le panneau Blanchisserie. Avec **Boutons
d'action**, l'application mobile propose aussi d'agir sans ouvrir l'interface :

| Notification | Boutons |
|---|---|
| Correctif à valider | Envoyer le correctif |
| Alerte | Acquitter (et Gérer à la main pour une fermeture de la blanchisserie) |
| Retour de linge attendu aujourd'hui | Linge revenu, Reporter d'un jour |

Une confirmation (« ✓ Correctif envoyé »…) remplace la notification, et
l'action est notée dans le Journal (« Notification Home Assistant »). Chaque
alerte n'est notifiée qu'une fois ; le retour du jour, une fois par jour.

**Événements** (pour tes automatisations) : `lodgify_laundry_announced`,
`lodgify_laundry_corrected`, `lodgify_laundry_cancelled`,
`lodgify_laundry_correction_pending`, `lodgify_laundry_alert`,
`lodgify_laundry_return_due`, `lodgify_laundry_run_failed`, avec le lieu, la
date et le nombre de pièces.

**Capteurs** (mis à jour à chaque passage) :

| Capteur | Valeur | Attributs |
|---|---|---|
| `sensor.blanchisserie_prochain_ramassage` | date | lieu, pièces, annonce, retour avant |
| `sensor.blanchisserie_alertes` | nombre | liste des alertes |
| `sensor.blanchisserie_a_annoncer` | nombre de ramassages non annoncés | |
| `sensor.blanchisserie_retours_attendus` | nombre de lots | prochain retour, pièces |
| `sensor.blanchisserie_stock_marge` | marge minimale au-dessus de la réserve sur 14 j | article, stock propre, date, lieu |

Home Assistant oublie ces capteurs quand il redémarre : le module renvoie leurs
dernières valeurs dès qu'il s'y reconnecte, en moins d'une minute en général.

Exemple d'automatisation : allumer une lampe en orange quand une alerte
apparaît.

```yaml
automation:
  - alias: Blanchisserie – alerte
    triggers:
      - trigger: event
        event_type: lodgify_laundry_alert
    actions:
      - action: light.turn_on
        target: { entity_id: light.entree }
        data: { color_name: orange }
```

### Journal

![Page Journal](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/journal.png)

- **Envois** (90 derniers jours) : chaque mail et SMS envoyé, avec son type
  (annonce, correctif, annulation, alerte), ses destinataires, son texte et
  son **état chez Brevo** (délivré, ouvert, différé, rejeté…). L'état suit le
  destinataire principal, pas la copie à toi-même ; il est mis à jour après
  chaque passage pendant 3 jours.
- **Suivi** : parcours horodaté de l'envoi par destinataire (accepté, délivré,
  ouvert, lien cliqué, rejet et sa raison), réponse à un SMS, crédits SMS restants.
  « Ouvert » dépend du logiciel du destinataire : un mail délivré mais jamais
  « ouvert » a pu être lu.
- Un envoi non remis dans les 7 derniers jours remonte aussi sur Aujourd'hui.
- **Modifications** : qui a changé quoi et quand (stock avec son motif,
  lieux, logements, articles, réglages, abonnements au calendrier).

## 9. Les mails envoyés à la blanchisserie

**Annonce**

```
Objet : Gîte des Pins – linge : ramassage du lundi 7 décembre

Bonjour Madame,

RAMASSAGE le lundi 7 décembre (linge des départs du vendredi 4 décembre (Gîte des Pins), samedi 5 décembre (Studio des Pins) et dimanche 6 décembre (Gîte des Pins))
Linge à récupérer : 4 × Parure lit double ; 4 × Drap housse lit double ; 4 × Taie de traversin ; 2 × Parure lit simple ; 2 × Drap housse lit simple ; 10 × Grande serviette ; 10 × Petite serviette ; 5 × Serviette à mains ; 3 × Tapis de bain ; 8 × Torchon.
Retour du linge propre : au plus tard le vendredi 11 décembre au matin (arrivée de 8 pers., Gîte des Pins).

Merci et bonne journée,
L'équipe du Gîte des Pins
```

Le nom du logement n'apparaît entre parenthèses que si le lieu en compte
plusieurs.

Le texte ci-dessus est le **format complet** par défaut. Dans **Lieux →
Modèle des mails d'annonce**, tu peux :

- choisir le **format court** : une ligne par ramassage
  (« Ramassage le lundi 7 décembre : 55 pièces (départs du …), retour avant le
  vendredi 11 décembre. ») ;
- modifier l'**objet**, ajouter une **introduction**, réécrire le **bloc** de
  chaque ramassage et la **conclusion**.

Variables utilisables :

| Variable | Contenu |
|---|---|
| `{lieu}` | nom du lieu |
| `{date}` | date du ramassage |
| `{departs}` | dates des départs (et logements) |
| `{linge}` | linge à récupérer, sur une ligne |
| `{linge_liste}` | linge à récupérer, une ligne par article |
| `{pieces}` | nombre total de pièces |
| `{retour}` | phrase complète sur le retour du linge propre |
| `{retour_court}` | « avant le … » ou « sans urgence » |
| `{retour_date}` | date limite de retour, ou « sans date » |

Un bloc vide reprend le modèle du format choisi. L'aperçu de chaque mail est
sur la page Aujourd'hui (panneau du ramassage, « Aperçu du mail »). Pour un seul ramassage, utilise une
note ou un texte personnalisé (page du ramassage).

**Correctif** : même contenu, objet préfixé par « CORRECTIF – » et la mention
« Ce message annule et remplace le précédent. ».

**Annulation** : « ANNULATION – … : Le ramassage du lundi 7 décembre est
annulé (réservation annulée). »

## 10. Que faire si…

**healthchecks.io t'alerte (l'application ne tourne plus)**
Cause probable : Home Assistant, la box internet ou le module est arrêté.
Si Home Assistant répond, ouvre la page Aujourd'hui : la carte « Dernier passage »
affiche l'erreur, et le journal du module (onglet Journal du module dans Home
Assistant) donne le détail. En attendant le retour à la normale, préviens la
blanchisserie à la main.

**« Lodgify limite le nombre d'appels » (HTTP 429)**
Lodgify refuse temporairement les appels. L'application réessaie seule et, si
elle a des données de moins de 24 h, les affiche avec un avertissement.
Patiente une minute puis recharge la page. Les passages horaires rattrapent
les envois.

**« Stock insuffisant le … »**
Même si tout le linge revient à temps, il n'y en a pas assez pour les
arrivées prévues. Achète du linge (puis mets à jour le stock), ou demande un
retour plus rapide à la blanchisserie.

**« Nombre de voyageurs inconnu »**
La réservation ne précise pas le nombre de voyageurs (blocage propriétaire,
canal qui ne le transmet pas). L'application prévoit la capacité maximale du
logement (ou le nombre réglé dans la page Calculs). Corrige la réservation dans Lodgify si possible : un correctif
partira tout seul.

**« Linge propre nécessaire dès le … : retour le jour même ou hors jour ouvré »**
Le stock ne permet pas d'attendre un retour normal : le linge propre doit
venir de la réserve ou d'un retour exceptionnel. Vérifie avec la
blanchisserie, ou augmente le stock.

**« Aucune adresse de blanchisserie »**
Renseigne le mail de la blanchisserie dans la page Lieux, puis lance un
passage depuis la page Aujourd'hui.

**La blanchisserie ferme pour congés**
Ajoute la période dans **Lieux → Indisponibilités de la blanchisserie** : les
ramassages, retours, annonces et le stock projeté sont recalculés. Vérifie
ensuite les alertes de la page Aujourd'hui et de le Planning (linge sale qui
attend, linge propre qui manquerait pendant la fermeture).

**La blanchisserie dit ne pas avoir reçu le mail**
Vérifie dans le Journal qu'il est parti et à quelle adresse. Pour le renvoyer :
« Oublier l'annonce » dans le panneau du ramassage, puis « Envoyer l'annonce ».
Si les mails arrivent en spam chez elle, signale-le à l'administrateur.

**Changer de blanchisserie**
Modifie les adresses dans Lieux. Les ramassages déjà annoncés ne sont pas
renvoyés à la nouvelle : utilise « Oublier l'annonce » si nécessaire.

**Ajouter un nouveau logement**
Crée-le dans Lodgify, puis dans la page Logements : rattache-le à un lieu,
coche « Suivre », indique ses lits. Ajoute son linge au stock du lieu.

## 11. Comment le linge est calculé

**Répartition dans les lits**, avec les règles par défaut (modifiables dans
la page [Calculs](#calculs)) : les adultes vont par deux dans les lits
doubles ; les enfants et l'adulte resté seul vont dans les lits simples ; le
surplus déborde vers les lits doubles encore libres, puis vers le canapé. Une
ou deux personnes n'occupent qu'un lit double. Les bébés ne comptent pas (lit
parapluie).

| Voyageurs (logement 2 doubles + 4 simples, règles par défaut) | Lits utilisés |
|---|---|
| 2 adultes | 1 double |
| 2 adultes + 2 enfants | 1 double + 2 simples |
| 3 adultes | 1 double + 1 simple |
| 4 adultes | 2 doubles |
| 6 adultes | 2 doubles + 2 simples |
| 8 personnes | 2 doubles + 4 simples |

**Sortie du linge propre** : le linge d'un séjour quitte le placard le jour
du départ précédent dans le même logement (les lits sont refaits juste après
le ménage), ou le jour de l'arrivée s'il n'y a pas de séjour juste avant.

**Regroupement** : le premier départ non ramassé fixe une limite (départ +
attente maximale) ; tous les départs jusqu'au dernier jour ouvré avant cette
limite partent dans le même ramassage, placé le premier jour ouvré après le
dernier de ces départs.

**Date limite de retour** : l'application simule le stock jour après jour.
La date limite est le dernier jour ouvré avant la première préparation de lits
que le stock propre, réserve déduite, ne couvrirait plus sans ce linge. Si
aucune arrivée connue n'est concernée : « sans urgence ». Avec un délai de
retour convenu, la date limite n'est jamais avant la fin de ce délai (alerte
si le linge manquerait plus tôt).

---

# Partie 2 — Installation et administration

## Sommaire de la partie 2

12. [Fonctionnement](#12-fonctionnement)
13. [Prérequis](#13-prérequis)
14. [Installation](#14-installation)
15. [Options du module](#15-options-du-module)
16. [Première configuration](#16-première-configuration)
17. [Calendrier sur le réseau local](#17-calendrier-sur-le-réseau-local)
18. [Données et sauvegardes](#18-données-et-sauvegardes)
19. [Sécurité](#19-sécurité)
20. [Mises à jour](#20-mises-à-jour)
21. [Dépannage](#21-dépannage)
22. [Développement](#22-développement)

## 12. Fonctionnement

```
 Lodgify API ◄──── module « Lodgify Laundry » (conteneur Node.js) ────► Brevo ──► blanchisseries
                    ├─ passage toutes les heures                         (mails, SMS)
                    ├─ interface web ◄── Ingress ◄── Home Assistant ◄── utilisateurs
                    ├─ calendrier, port 8100 ◄── « Calendrier distant » de Home Assistant
                    └─ données : /data/state.json
                              │ signal à chaque passage
                              ▼
                       healthchecks.io ──► alerte si aucun signal
```

Chaque heure (et 30 secondes après le démarrage), le module :

1. lit sa configuration ;
2. interroge Lodgify, appel par appel : logements, séjours en cours et à
   venir, départs des derniers jours ;
3. calcule, lieu par lieu, les ramassages, les dates limites de retour et les
   alertes ;
4. envoie les mails par Brevo et met à jour le registre des annonces ;
5. envoie un signal à healthchecks.io.

Les appels à Lodgify partent de ta connexion internet, comme depuis un
ordinateur de la maison.

## 13. Prérequis

| Élément | Usage |
|---|---|
| Home Assistant OS ou Supervised | Les modules complémentaires n'existent pas sur Home Assistant Container ou Core. Architectures : aarch64 (Home Assistant Green, Yellow, Raspberry Pi 4/5) et amd64. |
| Lodgify | Clé API : Paramètres → Public API. |
| Brevo (gratuit pour ce volume) | Envoi des mails ; SMS facultatifs, payants à l'unité. |
| Un nom de domaine | Adresse d'expédition authentifiée chez Brevo. |
| healthchecks.io (gratuit, recommandé) | Alerte si les passages s'arrêtent : panne de Home Assistant, de courant ou d'internet. |

### Brevo

1. Crée un compte sur brevo.com.
2. **Expéditeurs, domaines → Domaines** : ajoute ton domaine et crée chez ton
   hébergeur DNS les enregistrements DKIM et DMARC proposés. Attends la
   validation.
3. **SMTP & API → Clés API** : crée une clé dédiée à ce module.
4. SMS (facultatif) : achète des crédits et enregistre un expéditeur
   alphanumérique (11 caractères maximum).

### healthchecks.io

Crée un check de type **Cron** : `0 * * * *`, fuseau **Europe/Paris**, marge
(*grace*) **2 h**, puis choisis le canal d'alerte. Choisis un canal qui ne
dépend pas de Home Assistant (mail, Telegram, ntfy…) : l'alerte doit arriver
justement quand Home Assistant ne répond plus. Note l'URL de ping
`https://hc-ping.com/<uuid>`.

## 14. Installation

1. Home Assistant → Paramètres → Modules complémentaires → **Boutique des
   modules complémentaires** → menu ⋮ → **Dépôts** → ajoute
   `https://github.com/kemathy/ha-lodgify-laundry-addon`.
2. Recharge la page, ouvre **Lodgify Laundry** → **Installer**. Home Assistant
   construit l'image sur place (quelques minutes sur un Home Assistant Green).
3. Onglet **Configuration** : renseigne les options (section suivante) →
   Enregistrer.
4. Onglet **Informations** : active **Démarrage au boot**, **Chien de garde**
   et **Afficher dans la barre latérale**, puis **Démarrer**.
5. Onglet **Journal** : tu dois lire « Interface (Ingress) sur le port 8099 »
   et, 30 secondes plus tard, le résultat du premier passage.
6. Dans l'interface, **Configuration → Réglages → Tester Brevo** : vérifie la
   connexion, puis envoie-toi un mail de test.

## 15. Options du module

| Option | Obligatoire | Rôle |
|---|---|---|
| `lodgify_api_key` | oui | Clé API Lodgify. |
| `brevo_api_key` | oui | Clé API Brevo. |
| `todoist_api_token` | non | Jeton API Todoist (voir § 6 bis). |
| `healthchecks_url` | non, recommandé | URL de ping `https://hc-ping.com/<uuid>`. |
| `calendar_url` | non | Adresse locale du calendrier, par exemple `http://192.168.1.10:8100`, si le port 8100 est activé (voir § 17). |
| `healthchecks_menage_url` | non, recommandé si SMS ménage | Ping du soir des rappels ménage (voir § 7 bis). |

Le fuseau horaire est celui de Home Assistant. Tout le reste (lieux,
logements, stock, articles, calculs, adresses, messages) se règle dans
l'interface. Après une modification des options, redémarre le module.

## 16. Première configuration

Dans l'interface, dans cet ordre :

1. **Réglages** : adresse d'expédition (domaine authentifié chez Brevo), nom
   d'expéditeur, destinataires des alertes ;
2. **Lieux** : un lieu par adresse, avec **ta propre adresse** comme
   blanchisserie pour commencer ;
3. **Logements** : rattacher et suivre chaque logement, avec ses lits ;
4. **Stock** : quantités totales ;
5. **Calculs** : vérifier la simulation ;
6. **Aujourd'hui** : « Envoyer l'annonce » d'un ramassage (panneau) ou « Lancer un passage », vérifier le mail reçu,
   « Oublier l'annonce », puis mettre la vraie adresse de la blanchisserie ;
7. **Calendriers** : créer l'abonnement pour Home Assistant (partie 1, Configuration → Calendrier).

## 17. Calendrier sur le réseau local

Par défaut, le port du calendrier (8100) n'est joignable que par Home
Assistant, sur son réseau interne : c'est ce qu'utilise l'intégration
« Calendrier distant ». Pour s'abonner depuis l'agenda d'un téléphone **sur le
réseau de la maison** :

1. onglet **Réseau** du module : indique `8100` pour « Calendrier par
   abonnement » → Enregistrer ;
2. onglet **Configuration** : `calendar_url: http://<adresse IP de Home Assistant>:8100` ;
3. redémarre le module, puis crée un nouvel abonnement dans la page Calendrier.

N'ouvre pas ce port sur internet (pas de redirection sur ta box) : il n'est
protégé que par les jetons et ne chiffre pas les échanges.

## 18. Données et sauvegardes

Toutes les données sont dans `/data/state.json`, dans le dossier du module :

| Clé | Contenu | Durée de vie |
|---|---|---|
| `config` | Configuration complète (réglages, règles de calcul, articles, lieux et stocks, logements) | permanente |
| `configlog:<date>:<id>` | Modification de configuration : qui, quand, quoi | 1 an |
| `pickup:<lieu>:<date>` | Ramassage annoncé : départs, linge, date limite, empreinte | jusqu'à 30 jours après le ramassage |
| `log:<date>:<id>` | Mail envoyé : type, destinataires, objet, texte | 90 jours |
| `caltok:<sha256>` | Abonnement au calendrier (jamais le jeton en clair) | jusqu'à révocation |
| `cache:ics:<portée>` | Calendrier généré | 15 minutes |
| `cache:lodgify` | Dernières données Lodgify | 24 h (réutilisées 5 min, ou en secours si Lodgify refuse) |
| `notified:<clé>` | Notifications Home Assistant déjà envoyées (évite les doublons) | 1 à 30 jours |
| `ack:<id>` | Alerte acquittée : date, auteur, texte | 90 jours |
| `adjust:<lieu>` | Ajustements manuels : fusions, ramassages gérés à la main, linge, retour et texte imposés | jusqu'à suppression |
| `meta:lastRun`, `meta:lastAlerts` | Dernier passage, dernières alertes envoyées | écrasées |
| `task:<id>` | Tâche ; une tâche close est gardée 13 mois | permanente tant qu'elle est ouverte |
| `message:<id>` | Message noté et ses actions | 13 mois |
| `menagefait:<clé>` | Ménage signalé terminé | 13 mois |
| `tasks:settings` | Rappels des tâches | permanente |
| `todoist:settings`, `todoist:catalog`, `todoist:status` | Réglages Todoist, projets découverts, dernière erreur | permanente |
| `todoist:others` | Tâches Todoist planifiées affichées ici | relue toutes les 10 min |
| `todoist:link:<id>` | Lien entre une tâche et Todoist | 13 mois après la fin |
| `ui:settings` | Couleur dominante | permanente |
| `meta:schema` | Version du module qui a ouvert les données en dernier | écrasée |

Les **sauvegardes Home Assistant** incluent ce dossier : restaurer une
sauvegarde restaure la configuration et le registre. Si le registre des
annonces est perdu, les ramassages à venir sont simplement réannoncés au
passage suivant.

Les photos des tâches sont dans `/data/photos`.

**Copies automatiques** dans `/data/backups`, en plus des sauvegardes Home
Assistant :

- `state-version-…` : avant la première utilisation d'une nouvelle version
  (5 gardées) ;
- `state-jour-…` : une par jour (3 gardées) ;
- `state-illisible-…` : fichier abîmé, mis de côté et jamais supprimé.

Si le fichier de données est illisible au démarrage, le module reprend la copie
lisible la plus récente et te prévient par notification. Vérifie alors le stock
et les ramassages récents : une annonce envoyée après cette copie peut repartir
une seconde fois.

Le nom des voyageurs est gardé avec les séjours et les lots (environ 13 mois pour
l'archive des lots), donc aussi dans les copies. Leurs coordonnées (téléphone,
e-mail) ne sont pas stockées.

## 19. Sécurité

- **Interface** : servie uniquement par Ingress. Le module refuse toute
  connexion au port 8099 qui ne vient pas de Home Assistant (172.30.32.2) ;
  c'est Home Assistant qui authentifie l'utilisateur. Les formulaires envoyés
  depuis un autre site sont refusés.
- **Calendrier** : un jeton aléatoire de 256 bits par abonné ; seule son
  empreinte SHA-256 est stockée ; révocation immédiate depuis l'interface.
  Le port 8100 ne sert que les calendriers, jamais l'interface.
- **Home Assistant** : le module utilise l'API de Home Assistant
  (`homeassistant_api`) uniquement pour envoyer des notifications, publier ses
  capteurs et événements, et écouter les boutons de ses propres notifications
  (actions préfixées `LL|`, vérifiées avant exécution).
- **Clés API** : dans les options du module, masquées dans l'interface de Home
  Assistant. Si une clé est compromise, régénère-la chez Lodgify, Brevo ou Todoist et
  mets à jour l'option.
- **Todoist** : le jeton donne accès à tout le compte, Todoist n'en propose pas de
  plus limité. Le module lit la liste des projets, sections et étiquettes, les tâches
  qu'il a créées et, si l'affichage est activé, celles des projets et sections choisis.
- **Utilisateurs** : toute personne qui a un compte Home Assistant avec le
  panneau Blanchisserie y a accès. Pour restreindre, réserve le panneau aux
  administrateurs (Paramètres → Personnes) ou ne l'affiche pas dans la barre
  latérale.

## 20. Mises à jour

Les nouvelles versions apparaissent dans Home Assistant comme pour les autres
modules (Paramètres → Mises à jour). La configuration est conservée. Avant une
mise à jour, Home Assistant propose une sauvegarde du module : accepte-la. Le
module fait aussi sa propre copie (voir [Données et sauvegardes](#18-données-et-sauvegardes)).

## 21. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| Journal du module : « Clé API Lodgify absente » | Option non renseignée | Onglet Configuration, puis redémarrer |
| Dernier passage en échec : « Lodgify … HTTP 401 » | Clé Lodgify invalide | Nouvelle clé dans les options |
| « Lodgify limite le nombre d'appels… (HTTP 429) » | Trop d'appels avec la même clé (autre outil, par exemple une intégration Home Assistant qui interroge Lodgify souvent) | Le module réessaie seul ; espacer les appels de l'autre outil ou lui donner une clé distincte |
| « Brevo /smtp/email : HTTP 401 » | Clé Brevo invalide, ou adresse IP de ta connexion non autorisée chez Brevo | Réglages → Tester Brevo pour le diagnostic ; nouvelle clé dans les options, ou autoriser l'IP dans Brevo → Sécurité |
| « Brevo … HTTP 400 » | Adresse d'expédition hors du domaine authentifié | Corriger dans Réglages, ou authentifier le domaine chez Brevo |
| Mails reçus en spam | DKIM ou DMARC absents | Vérifier le domaine dans Brevo ; demander à la blanchisserie d'ajouter l'adresse à ses contacts |
| « Calendrier distant » refuse l'adresse | Adresse mal copiée ou abonnement révoqué | Créer un nouvel abonnement |
| healthchecks alerte | Home Assistant, internet ou le module arrêté | Vérifier Home Assistant et le journal du module ; activer le chien de garde |
| L'interface affiche « Accès réservé à Home Assistant » | Port 8099 ouvert directement | Passer par le panneau Blanchisserie de Home Assistant |

## 22. Développement

Code source : dossier `lodgify_laundry/` du dépôt.

| Fichier | Rôle |
|---|---|
| `src/main.js` | Démarrage : options, magasin, serveurs, passage horaire |
| `src/server.js` | Serveurs HTTP (Ingress et calendrier), minuteur |
| `src/store.js` | Magasin clé-valeur dans un fichier JSON |
| `src/backup.js` | Copies de sécurité, reprise d'un fichier illisible, version du schéma |
| `src/app.js` | Appels Lodgify et Brevo, registre, passage horaire, routage |
| `src/linen.js` | Dates, jours fériés français, voyageurs, répartition dans les lits |
| `src/planning.js` | Séjours, regroupement des ramassages, stock, dates de retour, mails |
| `src/config.js` | Modèle de configuration et normalisation des saisies |
| `src/calendar.js` | Calendrier iCal, jetons, cache |
| `src/tasks.js`, `src/tasksRun.js` | Tâches, échéances, messages, rappels |
| `src/capture.js` | Lecture d'un message par mots-clés |
| `src/uiTasks.js`, `src/photos.js` | Pages Tâches, Noter, Rupture, Logement ; photos |
| `src/theme4.js` | Couleurs et style de la version 4 |
| `src/ui.js` | Interface web (HTML rendu côté serveur, sans JavaScript) |

```sh
cd lodgify_laundry
npm install
npm test        # tests (vitest)
mkdir -p dev && echo '{"lodgify_api_key":"…","brevo_api_key":"…"}' > dev/options.json
npm run dev     # interface sur http://localhost:8099, calendrier sur :8100
```

En mode développement (`DEV=1`), le contrôle de l'origine Ingress est
désactivé. Le dossier `dev/` est ignoré par git : n'y laisse pas de vraie clé
si tu partages ton poste.
