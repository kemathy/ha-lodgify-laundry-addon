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
2. [Ouvrir l'interface](#2-ouvrir-linterface)
3. [Ce qui se passe automatiquement](#3-ce-qui-se-passe-automatiquement)
4. [Page État](#4-page-état) (et [Chronologie](#page-chronologie))
5. [Page Stock](#5-page-stock)
6. [Page Logements](#6-page-logements)
7. [Page Lieux](#7-page-lieux)
8. [Page Articles](#8-page-articles)
9. [Page Calculs](#9-page-calculs)
10. [Page Calendrier](#10-page-calendrier)
11. [Page Réglages](#11-page-réglages)
12. [Page Journal](#12-page-journal)
13. [Les mails envoyés à la blanchisserie](#13-les-mails-envoyés-à-la-blanchisserie)
14. [Que faire si…](#14-que-faire-si)
15. [Comment le linge est calculé](#15-comment-le-linge-est-calculé)

---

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

## 2. Ouvrir l'interface

Dans Home Assistant, clique sur **Blanchisserie** dans le menu latéral (ou
Paramètres → Modules complémentaires → Lodgify Laundry → **Ouvrir l'interface
web**). Elle s'ouvre aussi depuis l'application Home Assistant, chez toi comme
à distance, avec ta connexion Home Assistant habituelle : pas de mot de passe
supplémentaire. Ton nom Home Assistant apparaît dans le Journal à côté de
chaque modification.

Le lien **Aide ↗** en haut de chaque page renvoie vers ce guide.

## 3. Ce qui se passe automatiquement

L'application tourne **toutes les heures**, sans que tu aies à intervenir.

| Quoi | Quand |
|---|---|
| Annonce d'un ramassage | Les jours ouvrés de la blanchisserie, entre 9 h et 19 h (réglable), dès que le préavis est atteint. |
| Correctif (linge ou date de retour modifiés) | Dans l'heure qui suit le changement de réservation, à toute heure. |
| Annulation (toutes les réservations du ramassage annulées) | Dans l'heure, à toute heure. |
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

## 4. Page État

C'est la page d'accueil : elle montre ce qui va se passer.

![Page État](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/etat.png)

**En haut, quatre indicateurs** : dernier passage (OK ou en échec), prochain
ramassage, nombre de ramassages prévus, nombre d'alertes.

**Lancer un passage maintenant** exécute tout de suite ce que le passage
horaire ferait, y compris en dehors de la plage d'envoi. Utile après une
modification, ou pour tester.

**Alertes** : la liste des points à vérifier (voir [Que faire si…](#14-que-faire-si)).

**Un bloc par lieu**, avec ses ramassages. Pour chacun :

- un **statut** :
  - *Annoncé* : le mail est parti (date et heure indiquées) ;
  - *À annoncer au prochain passage* : le préavis est atteint, le mail partira
    au prochain passage dans la plage d'envoi ;
  - *Annonce prévue le …* : le mail partira ce jour-là ;
- les **départs** concernés, avec le logement et le nombre de voyageurs ;
- la **date limite de retour** du linge propre, ou « sans urgence » ;
- les éventuels **avertissements**, en rouge ;
- **Contenu du mail** : le texte exact envoyé (ou qui sera envoyé) à la
  blanchisserie ;
- des **boutons d'action** :
  - **Ajuster** : ouvre la page du ramassage (voir ci-dessous) ;
  - **Gérer à la main (aucun mail)** : l'application n'envoie plus rien pour
    ce ramassage, ni annonce, ni correctif, ni annulation. Il reste compté dans
    le stock. Le même bouton devient **Reprendre l'envoi automatique** ;
  - **Fusionner avec le …** : réunit ce ramassage et le suivant en un seul
    passage, à la date du second. Un avertissement apparaît si le linge sale
    attend plus longtemps que l'attente maximale du lieu. Si le premier était
    déjà annoncé, une annulation part pour lui et un correctif pour le second ;
  - **Séparer la fusion** : revient au regroupement calculé ;
  - **Oublier l'annonce** (ramassages déjà annoncés) : l'application considère
    que le mail n'est jamais parti et l'enverra de nouveau au prochain passage.
    À utiliser après un test, ou si la blanchisserie dit ne pas avoir reçu le
    mail.

Des badges signalent les ramassages **Fusionné**, **Ajusté** ou **Géré à la
main**.

### Ajuster un ramassage

![Page d'un ramassage](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/ramassage.png)

- **Linge à reprendre** : chaque article affiche la quantité calculée et la
  quantité à reprendre, modifiable avec **−** et **+**. Les lignes modifiées
  sont surlignées ; les autres continuent de suivre le calcul (une réservation
  modifiée les met à jour).
- **Retour du linge propre** :
  - *Automatique* : la date limite calculée à partir du stock ;
  - *Aucune date* : « pas de date imposée » dans le mail ;
  - *Dans 2, 3, 5 ou 7 jours ouvrés* après le ramassage ;
  - *Date précise*, avec le calendrier du téléphone ou de l'ordinateur.

  Si la date choisie est plus tardive que le besoin calculé, ou plus tôt que
  le délai convenu avec la blanchisserie, un avertissement l'indique.
- **Mail** : une **note** ajoutée au mail de ce ramassage (horaire, code du
  portail…), ou un **texte personnalisé** qui remplace le bloc de ce
  ramassage. Les variables du modèle (`{date}`, `{linge}`, `{retour}`…) y
  fonctionnent. L'aperçu montre le mail tel qu'il partira.
- **Gérer ce ramassage à la main** : même effet que le bouton de la page État.

**Tout rétablir** supprime les ajustements du ramassage. Si le ramassage était
déjà annoncé, toute modification enregistrée envoie un correctif au passage
suivant.

Les ajustements suivent le ramassage même si sa date change : ils sont
rattachés à ses réservations.

Sur téléphone, la page s'affiche sur une colonne :

<img src="https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/etat-mobile.png" alt="Page État sur mobile" width="320">

### Page Chronologie

Vue d'ensemble d'un lieu, jour par jour, sur 14, 28, 42 ou 60 jours (boutons en
haut ; un bouton par lieu s'il y en a plusieurs).

![Page Chronologie](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/chronologie.png)

- **Bandeau d'alertes** : les jours où un article passe sous la réserve ou
  manque, et les avertissements des ramassages.
- **Planning** : un rang par logement avec les séjours (nombre de voyageurs,
  « ? » si inconnu) et les jours où les lits sont préparés ; un rang
  Blanchisserie avec les ramassages (▲ orange à annoncer, vert annoncé, gris
  géré à la main), les annonces prévues (□) et les retours limites (▼). Les
  jours non ouvrés sont grisés, ceux où la blanchisserie est indisponible
  surlignés en orange. Survole un élément pour son détail.
- **Stock propre projeté** : une courbe par article sur la période, avec la
  réserve en pointillés et le minimum atteint.
- **Jour par jour** : départs, arrivées, linge sorti pour préparer les lits,
  ramassages, retours attendus, annonces, alertes, et le stock propre de chaque
  article en fin de journée (orange sous la réserve, rouge en manque).
  « Afficher tous les jours » montre aussi les jours sans événement.

Hypothèse de la projection : chaque lot de linge revient à sa date limite,
sinon à la fin du délai convenu avec la blanchisserie, sinon 7 jours après le
ramassage.

## 5. Page Stock

Un stock par lieu, article par article.

![Page Stock](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/stock.png)

| Colonne | Signification |
|---|---|
| **Total** | Tout le linge du lieu, où qu'il soit : placard, lits, sale, blanchisserie. **C'est la seule colonne que tu modifies.** |
| **Sorti** | Linge dans les lits, sale en attente de ramassage ou à la blanchisserie. |
| **Propre** | Linge propre au placard (total moins sorti). |
| **Rés.** | Réserve de sécurité (réglée dans Lieux). |
| **Dispo** | Propre moins réserve. En rouge s'il est négatif. |

Mets le total à jour **après chaque achat, perte, linge abîmé ou inventaire**,
et indique un **motif** : il apparaît dans le Journal. Les dates de retour
annoncées à la blanchisserie dépendent directement de ces chiffres.

« Sorti » suppose que le linge revient au plus tard à la date limite annoncée.
S'il revient plus tôt, l'application ne le sait pas, mais ses calculs restent
prudents.

## 6. Page Logements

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

## 7. Page Lieux

Un lieu correspond à une adresse : un stock, une blanchisserie, des ramassages
communs à ses logements.

![Page Lieux](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/lieux.png)

| Champ | Rôle |
|---|---|
| **Nom du lieu** | Apparaît dans l'objet et le texte des mails. |
| **Mail(s) de la blanchisserie** | Destinataires des annonces. Plusieurs adresses possibles, séparées par des virgules. Sans adresse, rien n'est envoyé et une alerte te prévient. |
| **Copie à** | Pour garder une trace des mails (par exemple ta propre adresse). |
| **Formule d'appel**, **Signature** | Début et fin des mails. |
| **SMS en plus** | Facultatif : numéro au format +33… et expéditeur SMS enregistré chez Brevo. Le SMS reprend l'essentiel du mail. |
| **Jours ouvrés** | Jours où la blanchisserie ramasse et livre. |
| **Exclure les jours fériés français** | Les jours fériés sont traités comme le week-end. |
| **Préavis** | Jours ouvrés entre le mail et le ramassage. |
| **Linge sale : attente maximale** | Nombre de jours au-delà duquel le linge sale ne doit pas rester au lieu. Plus il est grand, plus les ramassages sont regroupés. |
| **Réserve de sécurité** | Nombre de jeux complets (du plus grand logement du lieu) toujours gardés propres. |
| **Délai de retour convenu** | Jours ouvrés dont la blanchisserie a besoin pour rendre le linge propre (0 = aucun). Le linge d'un ramassage n'est jamais demandé avant ce délai ; s'il manquerait plus tôt, une alerte le signale. Les calculs de stock comptent son retour à la fin de ce délai. |
| **Indisponibilités de la blanchisserie** | Sous chaque lieu : périodes de vacances ou de fermeture (du, au inclus, motif). Voir ci-dessous. |
| **Modèle des mails d'annonce** | Format (complet ou court), objet, introduction, bloc de chaque ramassage et conclusion, avec des variables. Voir [Les mails envoyés](#13-les-mails-envoyés-à-la-blanchisserie). |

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
- le **stock projeté**, la page État (bandeau 30 jours avant), la Chronologie
  (jours surlignés) et le calendrier (événement « Blanchisserie
  indisponible ») en tiennent compte.

Supprimer une période recalcule tout ; un ramassage déjà annoncé et déplacé
part en correctif ou en annulation comme pour un changement de réservation.

**Créer un lieu** : en bas de la page. **Supprimer un lieu** : possible
seulement quand plus aucun logement n'y est rattaché.

Pour **tester** sans déranger la blanchisserie, mets ta propre adresse comme
blanchisserie, lance un passage depuis la page État, puis remets la bonne
adresse.

## 8. Page Articles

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
[Calculs](#9-page-calculs).

Pour **ajouter** un article (serviettes de plage, alèses…), remplis la
dernière ligne. Pour **retirer** un article, coche « retirer » : il disparaît
aussi du stock et des quantités par logement. Pense ensuite à saisir son stock
dans la page Stock.

## 9. Page Calculs

Règle comment les voyageurs d'une réservation sont répartis dans les lits, et
montre le résultat avant de l'appliquer aux vraies réservations.

![Page Calculs](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/calculs.png)

**Règles de répartition**

| Règle | Par défaut | Effet |
|---|---|---|
| Les adultes dorment par deux dans les lits doubles | oui | Décoché : les adultes sont traités comme les enfants (lits simples d'abord). |
| Une ou deux personnes n'occupent qu'un lit double | oui | Décoché : un adulte et un enfant prennent un double et un simple, par exemple. |
| Un adulte et un enfant peuvent partager un lit double | oui | Décoché : un lit double accueille deux adultes ou deux enfants, jamais un de chaque. Exemple : 3 adultes + 1 enfant avec 2 lits doubles et aucun simple occupent les 2 doubles et le canapé. |
| Personnes restantes : d'abord les… | lits simples, puis lits doubles libres | « lits doubles libres, puis lits simples » : 2 adultes + 2 enfants occupent 2 doubles au lieu de 1 double + 2 simples. |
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

## 10. Page Calendrier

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

## 11. Page Réglages

![Page Réglages](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/reglages.png)

| Champ | Rôle |
|---|---|
| **Adresse d'expédition** | Adresse qui envoie les mails. Elle doit appartenir au domaine authentifié chez Brevo (partie 2). |
| **Nom d'expéditeur** | Nom affiché dans la boîte de réception de la blanchisserie. |
| **Alertes envoyées à** | Qui reçoit les mails « ⚠️ point à vérifier ». |
| **Annonces à partir de / jusqu'à** | Plage horaire d'envoi des nouvelles annonces. Les correctifs et annulations partent à toute heure. |
| **Réservations provisoires** | Compter aussi les réservations au statut « tentative » dans Lodgify. |

## 12. Page Journal

![Page Journal](https://raw.githubusercontent.com/kemathy/ha-lodgify-laundry-addon/main/docs/captures/journal.png)

- **Envois** (90 derniers jours) : chaque mail envoyé, avec son type
  (annonce, correctif, annulation, alerte), ses destinataires et son texte.
- **Modifications** : qui a changé quoi et quand (stock avec son motif,
  lieux, logements, articles, réglages, abonnements au calendrier).

## 13. Les mails envoyés à la blanchisserie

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
sur la page État (« Contenu du mail »). Pour un seul ramassage, utilise une
note ou un texte personnalisé (page du ramassage).

**Correctif** : même contenu, objet préfixé par « CORRECTIF – » et la mention
« Ce message annule et remplace le précédent. ».

**Annulation** : « ANNULATION – … : Le ramassage du lundi 7 décembre est
annulé (réservation annulée). »

## 14. Que faire si…

**healthchecks.io t'alerte (l'application ne tourne plus)**
Cause probable : Home Assistant, la box internet ou le module est arrêté.
Si Home Assistant répond, ouvre la page État : la carte « Dernier passage »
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
passage depuis la page État.

**La blanchisserie ferme pour congés**
Ajoute la période dans **Lieux → Indisponibilités de la blanchisserie** : les
ramassages, retours, annonces et le stock projeté sont recalculés. Vérifie
ensuite les alertes de la page État et de la Chronologie (linge sale qui
attend, linge propre qui manquerait pendant la fermeture).

**La blanchisserie dit ne pas avoir reçu le mail**
Vérifie dans le Journal qu'il est parti et à quelle adresse. Pour le renvoyer :
« Oublier l'annonce » sur la page État, puis « Lancer un passage maintenant ».
Si les mails arrivent en spam chez elle, signale-le à l'administrateur.

**Changer de blanchisserie**
Modifie les adresses dans Lieux. Les ramassages déjà annoncés ne sont pas
renvoyés à la nouvelle : utilise « Oublier l'annonce » si nécessaire.

**Ajouter un nouveau logement**
Crée-le dans Lodgify, puis dans la page Logements : rattache-le à un lieu,
coche « Suivre », indique ses lits. Ajoute son linge au stock du lieu.

## 15. Comment le linge est calculé

**Répartition dans les lits**, avec les règles par défaut (modifiables dans
la page [Calculs](#9-page-calculs)) : les adultes vont par deux dans les lits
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

16. [Fonctionnement](#16-fonctionnement)
17. [Prérequis](#17-prérequis)
18. [Installation](#18-installation)
19. [Options du module](#19-options-du-module)
20. [Première configuration](#20-première-configuration)
21. [Calendrier sur le réseau local](#21-calendrier-sur-le-réseau-local)
22. [Données et sauvegardes](#22-données-et-sauvegardes)
23. [Sécurité](#23-sécurité)
24. [Mises à jour](#24-mises-à-jour)
25. [Dépannage](#25-dépannage)
26. [Développement](#26-développement)

## 16. Fonctionnement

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

## 17. Prérequis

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

## 18. Installation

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

## 19. Options du module

| Option | Obligatoire | Rôle |
|---|---|---|
| `lodgify_api_key` | oui | Clé API Lodgify. |
| `brevo_api_key` | oui | Clé API Brevo. |
| `healthchecks_url` | non, recommandé | URL de ping `https://hc-ping.com/<uuid>`. |
| `calendar_url` | non | Adresse locale du calendrier, par exemple `http://192.168.1.10:8100`, si le port 8100 est activé (voir § 21). |

Le fuseau horaire est celui de Home Assistant. Tout le reste (lieux,
logements, stock, articles, calculs, adresses, messages) se règle dans
l'interface. Après une modification des options, redémarre le module.

## 20. Première configuration

Dans l'interface, dans cet ordre :

1. **Réglages** : adresse d'expédition (domaine authentifié chez Brevo), nom
   d'expéditeur, destinataires des alertes ;
2. **Lieux** : un lieu par adresse, avec **ta propre adresse** comme
   blanchisserie pour commencer ;
3. **Logements** : rattacher et suivre chaque logement, avec ses lits ;
4. **Stock** : quantités totales ;
5. **Calculs** : vérifier la simulation ;
6. **État** : « Lancer un passage maintenant », vérifier le mail reçu,
   « Oublier l'annonce », puis mettre la vraie adresse de la blanchisserie ;
7. **Calendrier** : créer l'abonnement pour Home Assistant (§ 10).

## 21. Calendrier sur le réseau local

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

## 22. Données et sauvegardes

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
| `adjust:<lieu>` | Ajustements manuels : fusions, ramassages gérés à la main, linge, retour et texte imposés | jusqu'à suppression |
| `meta:lastRun`, `meta:lastAlerts` | Dernier passage, dernières alertes envoyées | écrasées |

Les **sauvegardes Home Assistant** incluent ce dossier : restaurer une
sauvegarde restaure la configuration et le registre. Si le registre des
annonces est perdu, les ramassages à venir sont simplement réannoncés au
passage suivant.

Les noms et coordonnées des voyageurs ne sont ni stockés ni envoyés.

## 23. Sécurité

- **Interface** : servie uniquement par Ingress. Le module refuse toute
  connexion au port 8099 qui ne vient pas de Home Assistant (172.30.32.2) ;
  c'est Home Assistant qui authentifie l'utilisateur. Les formulaires envoyés
  depuis un autre site sont refusés.
- **Calendrier** : un jeton aléatoire de 256 bits par abonné ; seule son
  empreinte SHA-256 est stockée ; révocation immédiate depuis l'interface.
  Le port 8100 ne sert que les calendriers, jamais l'interface.
- **Clés API** : dans les options du module, masquées dans l'interface de Home
  Assistant. Si une clé est compromise, régénère-la chez Lodgify ou Brevo et
  mets à jour l'option.
- **Utilisateurs** : toute personne qui a un compte Home Assistant avec le
  panneau Blanchisserie y a accès. Pour restreindre, réserve le panneau aux
  administrateurs (Paramètres → Personnes) ou ne l'affiche pas dans la barre
  latérale.

## 24. Mises à jour

Les nouvelles versions apparaissent dans Home Assistant comme pour les autres
modules (Paramètres → Mises à jour). La configuration est conservée. Avant une
mise à jour, Home Assistant propose une sauvegarde du module : accepte-la.

## 25. Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| Journal du module : « Clé API Lodgify absente » | Option non renseignée | Onglet Configuration, puis redémarrer |
| Dernier passage en échec : « Lodgify … HTTP 401 » | Clé Lodgify invalide | Nouvelle clé dans les options |
| « Lodgify limite le nombre d'appels… (HTTP 429) » | Trop d'appels avec la même clé (autre outil, par exemple une intégration Home Assistant qui interroge Lodgify souvent) | Le module réessaie seul ; espacer les appels de l'autre outil ou lui donner une clé distincte |
| « Brevo /smtp/email : HTTP 401 » | Clé Brevo invalide | Nouvelle clé dans les options |
| « Brevo … HTTP 400 » | Adresse d'expédition hors du domaine authentifié | Corriger dans Réglages, ou authentifier le domaine chez Brevo |
| Mails reçus en spam | DKIM ou DMARC absents | Vérifier le domaine dans Brevo ; demander à la blanchisserie d'ajouter l'adresse à ses contacts |
| « Calendrier distant » refuse l'adresse | Adresse mal copiée ou abonnement révoqué | Créer un nouvel abonnement |
| healthchecks alerte | Home Assistant, internet ou le module arrêté | Vérifier Home Assistant et le journal du module ; activer le chien de garde |
| L'interface affiche « Accès réservé à Home Assistant » | Port 8099 ouvert directement | Passer par le panneau Blanchisserie de Home Assistant |

## 26. Développement

Code source : dossier `lodgify_laundry/` du dépôt.

| Fichier | Rôle |
|---|---|
| `src/main.js` | Démarrage : options, magasin, serveurs, passage horaire |
| `src/server.js` | Serveurs HTTP (Ingress et calendrier), minuteur |
| `src/store.js` | Magasin clé-valeur dans un fichier JSON |
| `src/app.js` | Appels Lodgify et Brevo, registre, passage horaire, routage |
| `src/linen.js` | Dates, jours fériés français, voyageurs, répartition dans les lits |
| `src/planning.js` | Séjours, regroupement des ramassages, stock, dates de retour, mails |
| `src/config.js` | Modèle de configuration et normalisation des saisies |
| `src/calendar.js` | Calendrier iCal, jetons, cache |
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
