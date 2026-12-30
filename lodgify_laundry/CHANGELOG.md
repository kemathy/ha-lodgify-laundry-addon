# Changelog

## 4.2.2

- **Corrigé** : une tâche « avant l'arrivée » reprogrammée après cette arrivée, ici ou dans Todoist, restait dans l'encadré coloré d'Aujourd'hui. Son échéance passe maintenant à la première arrivée à partir de la nouvelle date, aussi dans Todoist.

## 4.2.1

- **Todoist relu à l'ouverture** : ouvrir Aujourd'hui, Planning ou Tâches, ou revenir dans l'application, relit Todoist (au plus toutes les 30 secondes) et met la page à jour si quelque chose a changé. La relecture toutes les 10 minutes reste en place.

## 4.2.0

- **Tâches Todoist dans l'application** : les tâches planifiées (date ou échéance) des projets ou sections choisis s'affichent dans l'onglet Tâches, et à leur jour dans Aujourd'hui et Planning. Tu peux les terminer ici ; toucher le titre les ouvre dans Todoist. Se désactive dans Logement → Todoist.
- **Envoi vers Todoist plus clair** : la page dit si l'envoi est en service et quand a eu lieu le dernier échange. S'il est désactivé ou en rodage, elle le signale avec un bouton **Mettre en service**, et chaque tâche l'indique aussi. L'envoi est proposé « En service » à la première configuration.

## 4.1.4

- **Flèche retour** en haut à gauche de toutes les pages intérieures, avec le nom de la page précédente. Elle ramène toujours à la page d'où tu viens, à l'endroit où tu l'avais laissée, même après un enregistrement.
- Les bulles qui listaient tous les réglages en haut de chaque page disparaissent : la liste est dans **Logement**.

## 4.1.3

- **Correctifs désactivables** : Réglages → Mails et correctifs → **Désactivés**. Quand un ramassage déjà annoncé change, rien ne part à la blanchisserie et rien n'est à valider. Le stock suit le changement, et le ramassage indique « Modifié, non signalé » ; tu peux toujours envoyer un correctif depuis son menu ⋯. Les annonces et les annulations restent automatiques.
- **Plage d'envoi pour tous les messages** : Réglages → Mails et correctifs. Elle ne valait que pour les annonces ; elle s'applique maintenant aussi aux correctifs, aux annulations et aux SMS de changement ou d'annulation du ménage, qui attendent l'ouverture au lieu de partir la nuit. Le rappel de la veille garde son heure.
- **Corrigé** : enregistrer « Mails et correctifs » remettait à zéro les réglages de notification Home Assistant.
- Si tu reviens à une version antérieure, les correctifs redeviennent automatiques.

## 4.1.2

- **iPhone** : la marge sous les onglets est bien retirée dans l'application Home Assistant ; la correction de la 4.1.1 n'y agissait pas.

## 4.1.1

- **Couleur dominante au choix** : Logement → Apparence, huit couleurs ou la tienne. Les nuances claires et sombres sont ajustées pour rester lisibles.
- **Aujourd'hui** : une fermeture de la blanchisserie n'apparaît plus que dans le bandeau du haut. « Prochaine étape » montre le vrai prochain événement (arrivée, ménage, ramassage…).
- **iPhone** : la marge vide sous les onglets n'est plus comptée deux fois, et la barre du bas prend la couleur de fond de Home Assistant au lieu de laisser une bande noire.

## 4.1.0

Les tâches peuvent partir dans **Todoist** (facultatif).

- **Connexion** : colle ton jeton dans la nouvelle option **Jeton API Todoist**, puis ouvre Logement → Todoist.
- **Découverte des projets** : le module liste tes projets, sous-projets et sections ; tu choisis la destination. Un type de tâche, ou une seule tâche, peut aller ailleurs.
- **Valeurs par défaut** par type : envoi automatique, à la demande ou jamais, date prévue, heure, échéance, priorité, durée, rappel ; étiquettes communes.
- **Rodage** : montre ce qui serait envoyé, sans rien écrire dans Todoist.
- **Suivi dans les deux sens** : une tâche terminée ou redatée d'un côté l'est de l'autre. L'échéance suit la réservation.
- Les tâches créées avant la mise en service ne partent que si tu le demandes.
- Sans jeton, rien ne change et aucun appel n'est fait. Retour à la 4.0 possible.

## 4.0.0

Le module devient **Intendance** : il suit toutes les tâches du logement, en plus du linge et du ménage. Même module, mêmes données ; seul le nom affiché change.

- **Noter un message** : colle ou dicte un SMS, un message vocal ou un appel. Les passages reconnus sont surlignés et deviennent des actions à valider : ménage terminé, linge enlevé ou revenu, lessives du ticket, stock corrigé, réparation, achat. Rien n'est enregistré sans validation.
- **Tâches** : réparation, achat, entretien, amélioration, administratif, avec date prévue, note, coût et photos.
- **Échéance « avant la prochaine arrivée »** : elle suit la réservation si sa date change, et passe à l'arrivée suivante si elle est annulée.
- **Jours sans voyageurs** proposés pour placer une réparation ou une amélioration.
- **Rupture de stock** : nouvel écran avec la date, la cause et les achats possibles, qui deviennent une tâche.
- **Ménage terminé** se confirme depuis le fil ou un message.
- **Rappel quotidien** des tâches par notification Home Assistant (Logement → Rappels des tâches) et capteur `sensor.intendance_taches`.
- **Nouvelle interface** : cinq onglets (Aujourd'hui, Planning, Tâches, Stock, Logement), une couleur par personne, clair et sombre selon Home Assistant. Les couleurs du thème Home Assistant ne sont plus reprises.
- **Rien n'est retiré** : le Ménage, les réglages et le journal sont dans l'onglet Logement ; le linge, l'inventaire, l'explorateur, les lots et les statistiques dans Stock.
- Retour à la 3.x possible : les tâches et messages sont dans des clés à part, ignorées par les versions antérieures.

## 3.20.0

Préparation de la version 4 : protection des données, sans changement à l'écran.

- **Copie de sécurité avant chaque nouvelle version** : au premier démarrage, les données sont copiées dans `/data/backups` (5 dernières gardées).
- **Copie quotidienne** des données (3 dernières gardées), incluse dans les sauvegardes Home Assistant.
- **Fichier de données illisible** : il n'est plus écrasé. Il est mis de côté, la copie lisible la plus récente est reprise, et une notification Home Assistant le signale.
- Écriture des données confirmée sur le disque avant de remplacer le fichier (coupure de courant) ; si le disque est plein, les données restent en mémoire et l'écriture est retentée.
- **Home Assistant 2027.12** : prise en charge de `X-Forwarded-Prefix`, qui remplace `X-Ingress-Path`.
- Retour à la 3.19 possible : aucune donnée existante n'est modifiée. Un test compare stocks, ruptures, dates de retour, lots, coûts et ménages à ceux calculés par la 3.19.

## 3.19.0

- **Planning : une seule vue, l’agenda en fil.** Frise, Stock et « Autres vues » (Semaine, Liste, Tableau) sont retirées ; leurs anciens liens ouvrent l’agenda, ou l’onglet Linge pour le stock et les lots.
- **Linge → Explorer dans le temps : plusieurs articles sur le même graphique.** Les articles au-dessus du graphique se cochent et se décochent (« Tous » / « Un seul ») ; une couleur par article, réserve de chacun en pointillé de sa couleur, infobulle avec la valeur de chaque article au jour choisi. Toucher une ligne du détail du jour l’ajoute ou la retire. La sélection est mémorisée sur l’appareil.

## 3.18.0

- **Planning en fil** : l’agenda devient une ligne de temps continue — un point par jour (plein pour aujourd’hui), les événements le long du fil sans cartes empilées, les jours sans rien de prévu en petits nœuds repliés. Les ménages sans intervenant restent signalés (titre et icône en rouge) sans bloc rouge plein.
- L’accueil utilise le même fil pour Aujourd’hui et Demain.

## 3.17.0

- **Nouvel accueil** (mélange « prochaine étape » + « fil du jour ») : statut en tête (« N à traiter » ou « rien d’urgent »), informations (fermeture de la blanchisserie…) en bandeau fin et non plus comme tâche, une **grande carte** pour ce qui demande l’attention — la première chose à traiter, sinon la prochaine étape avec son action —, les autres tâches repliées, puis **Aujourd’hui / Demain en ligne de temps**, et les indicateurs en pastilles cliquables (semaine, stock au plus bas, lots à la blanchisserie). Le bandeau « Tout est en ordre » qui pouvait côtoyer une tâche disparaît.

## 3.16.0

- **Panneau d’un ramassage épuré** : un résumé en tête (enlèvement et son statut, retour limite, départs), les alertes repliées en pastille, une seule action principale selon le moment (envoyer l’annonce, ou confirmer l’enlèvement) et toutes les autres dans le menu ⋯ (enlevé un autre jour, annuler la confirmation, voir le lot, SMS, gérer à la main, fusionner, séparer, oublier l’annonce). En dessous, deux groupes compacts : **Ajuster** (date, linge, retour, mail) et **Détails** (pourquoi, séjours, historique). « Enregistrer » n’apparaît qu’après une modification.
- **Accueil allégé** : plus de bandeau « N choses à traiter » en doublon de la section À traiter, textes des tâches limités à deux lignes, lignes d’annonce blanchisserie discrètes, « Rien de prévu » sans encadré, « Cette semaine » rangé dans les Indicateurs (lignes cliquables), état du service (synchro, dernier passage, dernier e-mail) déplacé dans le menu ⋯.

## 3.15.1

- **Réglage du mois de facturation** (Configuration → Lieux → tarifs de la blanchisserie) : la facture mensuelle regroupe les lots par **date du ticket** (retour, par défaut) ou par **date d’enlèvement**. Le contrôle de la facture et les coûts mensuels suivent ce choix.

## 3.15.0

- **Lessives par lot** : au retour, saisie d’après le ticket de la blanchisserie (− / + par prestation, date du ticket), depuis le menu ⋯ du lot (« Lessives du ticket… ») ou le lien sur les lots revenus. Prix figés à la saisie, entrée au Journal.
- **Tarifs de la blanchisserie** par lieu (Configuration → Lieux) : prestations et prix unitaires TTC ; « Machine 18 kg » et « Machine 23 kg » proposées par défaut.
- **Statistiques → Coûts** : coût sur 12 mois, lessives (et par lot), coût moyen par lot et par séjour, répartition par prestation, et **contrôle de la facture mensuelle** (calculé d’après les tickets, montant facturé saisi, écart). Les lots revenus sans saisie sont signalés.

## 3.14.1

- **Planning / Aujourd’hui : alertes repliées.** Les alertes d’un ramassage (délai de retour convenu, retour demandé trop tôt…) ne s’affichent plus en lignes rouges séparées : un indicateur « ⚠ N alertes · Voir » sous le ramassage les déplie à la demande. La pastille du jour reste rouge.

## 3.14.0

- **Stock : correction par valeur.** Touche un nombre (Total, Sorti, Propre, Réserve) : un sélecteur − / + s’ouvre par-dessus, avec Valider / Annuler (et motif). Les calculs automatiques continuent depuis la valeur corrigée : Propre ajuste le total sans toucher au sorti ; Sorti garde le total et rattache l’écart au lot concerné (linge sale en attente, sinon dernier lot à la blanchisserie), qui le rend propre à son retour ; Réserve fixable par article, retour à l’automatique possible.
- **Inventaire pas à pas** : un article par écran (compter le propre au placard, − / +, « Pas compté »), récapitulatif des écarts, validation. Inventaire daté, historique sur la page Linge, entrée dans le Journal.
- Échappement des guillemets dans les attributs HTML.

## 3.13.1

- Correctif : après un redémarrage de Home Assistant, les capteurs `sensor.blanchisserie_*` disparaissaient jusqu’au passage suivant (jusqu’à une heure). Leurs dernières valeurs sont renvoyées dès la reconnexion, sans relancer de passage ni envoyer de mail.

## 3.13.0

Interface épurée : les gros blocs se replient, avec un titre et un résumé d’une ligne, et se déplient à la demande (aucune information retirée).

- **Panneau d’un ramassage** : « Pourquoi un retour avant… », date du ramassage, départs, linge à reprendre, retour du linge propre, mail et historique sont repliés avec leur résumé ; plusieurs alertes se replient derrière la première.
- **Linge → Stock** : une ligne par article (au placard, dont réserve, sorti, rupture ou passage sous la réserve) ; les articles sans souci se replient ; l’explorateur et le tableau de saisie se déplient.
- **Linge → Lots** : au-delà de 2 séjours, les autres se replient ; statistiques : détail par mois replié.
- **Ménage** : rotations des 14 prochains jours visibles, les suivantes repliées ; réglages ménage (horaires, libellés, modèles, variables) repliés.
- **Configuration** : lieux, indisponibilités, nouveau lieu, logements, règles de calcul, réglages (Brevo, Home Assistant, mails et correctifs) en blocs repliables résumés ; dans la simulation, le linge de chaque cas se déplie ; Journal : modifications de configuration repliées.
- Un lien vers une section (ex. « Changer la date… ») ouvre le bloc correspondant.

## 3.12.0

- Aujourd’hui : sous « Aujourd’hui » et « Demain », une ligne dit si une **annonce à la blanchisserie** est prévue (envoi automatique), déjà envoyée (avec l’heure), à faire à la main, ou s’il n’y en a pas ; elle ouvre le ramassage concerné.

## 3.11.0

- **Retour d’un lot enlevé aujourd’hui** : dès le jour du ramassage (enlevé confirmé ou d’office), le lot passe dans « À la blanchisserie » et son menu ⋯ propose Reçu aujourd’hui / Reçu un autre jour / Pas reçu ; le panneau du lot aussi.
- **Planning (Agenda) : retours de lots** prévus et effectifs. « Retour prévu » pour les lots pas encore enlevés (avec la date limite), « Retour du linge » pour les lots à la blanchisserie, « Linge revenu » (Reçu ou Reçu · auto) pour les retours faits ; enlèvements passés affichés avec leur état.
- Agenda : ← permet de remonter jusqu’à 9 semaines en arrière (d’abord les jours passés de la semaine en cours).

## 3.10.4

- Panneau d’un ramassage : la bulle d’état montre l’état réel (« Enlevé · auto » ou « Enlevé ») ; nouvelle carte **Enlèvement** (confirmer, autre jour, annuler) ; l’**Historique** inclut désormais les confirmations d’enlèvement et de retour (date, auteur), en plus des envois.

## 3.10.3

- Bulle d’état d’un ramassage (Aujourd’hui, Planning, Linge → Lots) : le jour venu, « Enlevé · auto » (considéré comme fait) ou « Enlevé » une fois confirmé, à la place de « Annoncé ».

## 3.10.2

- Le menu ⋯ d’un ramassage ou d’un retour est le même partout : Aujourd’hui, Planning (Agenda) et Linge → Lots (enlèvement réalisé / autre jour, reçu aujourd’hui / autre jour, pas reçu, détail, SMS, commentaire). L’Agenda garde en plus « Annoncer maintenant » et « Gérer à la main ». Toucher un retour attendu ouvre le panneau du lot.

## 3.10.1

- Enlèvement : date réelle plus souple. Jusqu’à 30 jours avant la date prévue (et n’importe quel jour après, jusqu’à aujourd’hui), même si tu confirmes plusieurs jours plus tard ; un ramassage annoncé parti en avance peut aussi être indiqué (« Déjà enlevé (en avance)… »).

## 3.10.0

- Linge → Lots : un menu **⋯** par lot regroupe toutes les actions : **Enlèvement réalisé** / **Enlevé un autre jour…**, **Reçu aujourd’hui** / **Reçu un autre jour…**, **Pas reçu…**, **Revenir à la date prévue**, **SMS…**, **Commentaire…**. Sans clic, enlèvement et retour sont considérés faits à leur date (« non confirmé »).
- Nouveau panneau de lot (enlèvement, retour, commentaire). La durée de traitement part de la date d’enlèvement confirmée.

## 3.9.0

- L’onglet **Stock** devient **Linge**, avec trois volets : **Stock**, **Lots** et **Statistiques**.
- **Lots** (déplacés depuis le Planning) : à la blanchisserie, à enlever, revenus (60 jours), avec date d’enlèvement, retour prévu, séjours concernés. Nouveau : **Reçu un autre jour…** pour indiquer la vraie date de dépôt, **commentaire** libre par lot (suit le lot si sa date est changée), durée de traitement affichée pour chaque lot revenu.
- **Statistiques** : enlèvements par mois sur 12 mois, durée de traitement (moyenne, médiane, min–max), durée sur les retours confirmés à la main, part des lots revenus dans les délais. Un résumé de chaque lot est archivé ~13 mois (le registre s’efface 30 jours après le retour).

## 3.8.0

- Suivi des SMS en direct : **Configurer automatiquement**. Le module lit l’adresse d’accès à distance Nabu Casa dans Home Assistant, crée lui-même l’automatisation de relais (API de configuration de HA), teste de bout en bout et active. Régénérer l’identifiant met l’automatisation à jour. La configuration manuelle (YAML) reste disponible en repli.

## 3.7.0

- **Suivi des SMS en direct** (Configuration → Suivi des SMS en direct) : Brevo appelle un webhook de Home Assistant (Nabu Casa) à chaque étape d’un SMS ; une automatisation (YAML fourni) relaie un événement au module, qui met l’état à jour en quelques secondes au lieu d’attendre l’API de statistiques de Brevo. Bouton de test de bout en bout, activation après test réussi.
- Sécurité : aucun port ouvert, identifiant de webhook aléatoire, signature HMAC à usage unique par SMS (secret gardé dans le module), données filtrées, événements non signés ou inconnus ignorés, identifiant et secret régénérables.

## 3.6.5

- Suivi des SMS : l’API de Brevo publie les événements SMS avec du retard (ceux du jour n’y sont pas encore, alors que le site Brevo les montre). Le détail l’explique ; l’état se met à jour tout seul au passage horaire, pendant 3 jours.

## 3.6.4

- Suivi des SMS : avec « days », Brevo ne renvoyait pas les événements du jour (le plus récent datait de la veille). La recherche utilise une période explicite jusqu’à aujourd’hui (date UTC, que Brevo accepte), puis « days » en secours. Le diagnostic indique la date de l’événement le plus récent reçu.

## 3.6.3

- Suivi des SMS : Brevo renvoyait bien les événements mais pas avec l’identifiant reçu à l’envoi. L’application garde aussi la référence de l’envoi, tolère un identifiant arrondi, et en dernier recours retrouve le SMS par numéro et heure (dans l’heure suivant l’envoi, s’il n’y a qu’un SMS vers ce numéro). Sinon, le détail affiche quelques événements reçus pour comprendre.

## 3.6.2

- Suivi des SMS : Brevo refusait la recherche (« End date should not be greater than current date »). La période est maintenant donnée en nombre de jours, du plus récent au plus ancien ; une requête refusée n’empêche plus d’essayer les suivantes.

## 3.6.1

- Suivi des SMS : l’état Brevo (envoyé, accepté, délivré…) ne remontait pas toujours dans l’application alors qu’il était visible sur Brevo. La recherche essaie maintenant plusieurs formats de numéro sur la période de l’envoi, puis sans filtre de numéro, en retrouvant le SMS par son identifiant. Si rien n’est trouvé, le détail indique combien d’événements Brevo a renvoyés, pour diagnostiquer.

## 3.6.0

- Nouvelle notification Home Assistant **« SMS envoyé »** (cochée par défaut) : à chaque SMS, quel qu’en soit le motif ou le destinataire (blanchisserie, rappel / changement / annulation de ménage, SMS manuel ou de test), avec le destinataire et le texte. Un SMS refusé par Brevo est notifié aussi (« ⚠️ SMS non envoyé »).
- Journal : les SMS à la blanchisserie précisent leur motif (annonce, correctif, annulation).

## 3.5.0

- **Changer la date d’un ramassage** (panneau du ramassage, ou ⋯ → Changer la date… dans l’Agenda) : la date calculée est gardée (« prévu initialement le … », puce « Date modifiée ») et peut être rétablie. Déjà annoncé : l’annonce suit la nouvelle date et un correctif part. Deux ramassages le même jour sont réunis ; date avant le dernier départ refusée, jour non ouvré signalé.
- **Changer la date ou l’heure d’un ménage** (bouton Date… dans Ménage, ou ⋯ dans l’Agenda), entre le départ et l’arrivée suivante, avec « prévu initialement le … ». Le rappel déjà envoyé pour l’ancienne date est annulé et le nouveau part la veille. Changer d’intervenant garde la date choisie.

## 3.4.1

- Planning : la bande-semaine va du **lundi au dimanche** (jours passés grisés) ; les flèches passent d’une semaine à l’autre en commençant le lundi. Vue Semaine alignée de même.
- Toucher un jour sans rien de prévu dans la bande-semaine fait bien défiler jusqu’à lui.

## 3.4.0

- **Planning · Détails du stock** sous chaque jour : lits doubles et simples qu’on peut encore préparer avec le linge propre (réserve comprise), serviettes pour combien de personnes, linge de séjour pour combien d’arrivées, article limitant, et la même chose en **hypothèse pessimiste** (tous les lits doubles faits à chaque séjour).
- Le stock se lit désormais « 3 grandes serviettes (dont 2 de réserve) » (Indicateurs, vue Stock, explication des dates de retour).
- **Plus de nombre de pièces estimé pour les lots** : ni dans l’application, ni dans les notifications, le calendrier, ni dans les mails et SMS à la blanchisserie (les anciens modèles par défaut sont remplacés automatiquement ; la variable {pieces} reste disponible). Le suivi du stock continue d’estimer le linge à partir du nombre de voyageurs de chaque réservation.

## 3.3.1

- Le menu ⋯ d’une ligne déjà passée s’affichait transparent (le texte en dessous se voyait au travers) : seule la ligne est grisée désormais, plus son menu.

## 3.3.0

Refonte d’Aujourd’hui et du Planning pour une lecture plus rapide :

- **Aujourd’hui** se lit de haut en bas : bandeau d’état (« N choses à traiter » ou « Tout est en ordre » avec le prochain événement), **À traiter** (3 visibles, le reste replié), puis un **agenda Aujourd’hui / Demain** qui mêle départs et arrivées, ménages, ramassages, retours, fermetures et SMS manuels, trié par heure avec une ligne « maintenant ». Résumé de la semaine, puis **Indicateurs** en bas (stock le plus bas, linge chez la blanchisserie) et pied de page technique. « Lancer un passage » et « Envoyer un SMS » passent dans le menu ⋯.
- **Une action principale par ligne** (Annoncer, Reçu, Assigner, Envoyer / Renvoyer le SMS), le reste dans ⋯ ; après une action, retour sur la même page. Statut affiché seulement quand il sort de l’ordinaire.
- **Planning** : nouvelle vue **Agenda** par défaut (jours groupés avec en-têtes collants, bande-semaine, jours calmes repliés, filtres Tout / Linge / Ménage, chargement de 14 jours de plus), vue **Stock** en barres par article, **Frise** conservée ; Lots, Semaine, Liste et Tableau dans « Autres vues ».
- Alertes : **Ignorer** (tant qu’elle ne change pas) ou **Plus tard** (jusqu’à demain matin).

## 3.2.1

Correctif important (rappels SMS du ménage envoyés plusieurs fois) :

- L’empreinte d’un rappel ne tient plus compte des réglages (libellés, horaires, modèles) : mettre à jour le module ou changer un réglage ne renvoie plus de SMS. Seul un vrai changement (réservation, arrivée, voyageurs, lits) en déclenche un. Les rappels déjà envoyés par une version précédente sont repris sans SMS.
- Pas de nouvel SMS si le même numéro a déjà été prévenu pour les mêmes rotations (intervenant supprimé puis recréé).
- Au plus un SMS de changement par heure et 3 SMS par intervenant et par jour ; au-delà, alerte au gérant.
- Un seul traitement ménage à la fois (passage horaire, minuterie, actions de l’interface) : plus de doublon possible.

## 3.2.0

- **SMS exceptionnel** : assistant pas à pas (sujet → destinataire → message → confirmation) pour envoyer un SMS à tout moment, lié à une rotation de ménage, un ramassage, un retour attendu, ou libre. Destinataire proposé selon le sujet, numéro visible et modifiable pour cet envoi seulement, texte prérempli et modifiable avec compteur. Accessible depuis Aujourd’hui, le Journal, la palette, les rotations, la vue Lots et le détail d’un ramassage.
- Trace de chaque SMS manuel dans le Journal (suivi de remise, 12 mois), le Planning (nouveau filtre « SMS manuels »), l’onglet Ménage et Aujourd’hui.
- Les réglages du ménage passent dans **Configuration → Ménage** (l’onglet Ménage garde rotations, intervenants et indisponibilités).
- Le numéro SMS de la blanchisserie accepte aussi les formats 06…, collés depuis l’iPhone, etc.

## 3.1.0

- Ménages visibles sur **Aujourd’hui** (bloc « Ménages · 7 jours » : intervenant, arrivée le même jour, état du SMS) et dans le **Planning** : nouveau filtre « Ménage », ligne Ménage dans la frise, pastilles et détail dans la vue Semaine, étiquettes dans Liste et Tableau.

## 3.0.2

- Ménage : un numéro collé depuis les Contacts de l’iPhone était refusé (caractères invisibles, espaces ou tirets insécables, « (0) »). Seuls les chiffres et le « + » initial sont désormais retenus.
- En cas d’erreur sur la fiche d’un intervenant, le formulaire reste affiché avec la saisie, au lieu de tout effacer.

## 3.0.1

- Ménage : remise des SMS de rappel suivie chez Brevo (comme pour la blanchisserie). L’état passe à « délivré » ou « non délivré » dans les Rotations, avec le Suivi détaillé ; un rappel non délivré déclenche une alerte au gérant.
- Ménage : heure de départ par défaut 11h (arrivée 16h).

## 3.0.0

Nouveau module **Ménage** (onglet dédié) :

- **Rotations** : un départ de voyageurs = une rotation, calculée à partir des réservations, avec l’arrivée suivante (heure si le même jour, voyageurs, lits à préparer). Affectation automatique (titulaire, puis remplaçants par priorité), affectation manuelle jamais écrasée, rotations non couvertes en tête.
- **Intervenants** (rôle par lieu, ordre des remplaçants, actif, SMS de test) et **indisponibilités** (calendrier mensuel, aperçu de l’impact avant validation).
- **Rappels SMS la veille** (18 h par défaut), un SMS par intervenant et par jour ; envoi immédiat si la rotation apparaît après l’heure ; SMS de changement ou d’annulation après envoi ; 3 essais espacés de 10 minutes ; jamais renvoyé après un redémarrage. Modes Désactivé, Rodage (vers le gérant) et En service.
- **Alertes** : rotation non couverte (à la détection, J-7, J-2), SMS en échec, réservations Lodgify non mises à jour depuis plus de 6 h. Notification Home Assistant, mail et Aujourd’hui.
- **Fiabilité** : ping healthchecks.io du soir (option `healthchecks_menage_url`), capteurs `sensor.blanchisserie_prochaine_rotation` et `sensor.blanchisserie_rotations_non_couvertes`.
- **Données personnelles** : stockées sur Home Assistant uniquement, numéros masqués dans le Journal, historique des SMS 12 mois, suppression d’un intervenant = absences et numéro effacés.

## 2.12.0

- Suivi des envois (Journal) : état de chaque mail et SMS d’après Brevo (accepté, délivré, ouvert, différé, rejeté…), et bouton **Suivi** avec le parcours horodaté par destinataire, la raison d’un rejet, la réponse à un SMS et les crédits SMS restants.
- L’état suit le destinataire principal (la blanchisserie), pas la copie à soi-même. Il est mis à jour après chaque passage pour les envois des 3 derniers jours.
- Aujourd’hui : alerte « Mail non remis » / « SMS non remis » si Brevo n’a pas pu délivrer un envoi des 7 derniers jours.

## 2.11.0

- SMS personnalisables par lieu (Lieux et blanchisseries → Modèle des SMS) : message d’annonce, ligne de chaque ramassage, message d’annulation. Aperçu en direct sur un exemple, nombre de caractères et de SMS facturés (bascule Unicode signalée).
- Nouvelles variables `{date_courte}` (lun. 14/12) et `{retour_date_courte}`, utilisables aussi dans les mails.

## 2.10.3

- SMS : un SMS refusé par Brevo (crédits SMS épuisés, expéditeur refusé…) ne fait plus échouer le passage. Avant, le mail déjà parti était renvoyé à chaque passage. Les SMS envoyés ou refusés sont notés dans le Journal.

## 2.10.2

- Fiabilité : un refus passager de Brevo (429, 502, 503, 504, connexion impossible) est réessayé quelques secondes plus tard ; s’il persiste, le passage planifié est refait 5 minutes après, sans doublon d’envoi.
- « Le dernier passage a échoué » : message lisible et explication quand il s’agit d’un incident passager du service.

## 2.10.1

- Fiabilité : un appel Lodgify qui ne répond pas à temps (ou une coupure réseau) est maintenant réessayé comme une erreur 5xx, avec un délai porté à 30 s.
- Si Lodgify reste injoignable, le passage planifié est refait 5 minutes plus tard ; l’échec n’est signalé à Healthchecks et à Home Assistant que s’il persiste.
- Message d’erreur lisible (« Lodgify /v2/properties : pas de réponse en 30 s après 4 essais ») au lieu de la pile technique.

## 2.10.0

- Vue **Lots** refondue : trois groupes (à la blanchisserie, à enlever, revenus sur 30 jours). Chaque lot indique sa date d’enlèvement, les réservations concernées (nom du voyageur, dates, composition, lits), la date de retour prévue et pourquoi.
- Retour accepté d’office à la date prévue ; **Reçu** pour un retour anticipé, **Pas reçu…** pour fixer la vraie date, même après la date prévue. Retour sur la vue Lots après chaque action.
- Le nom du voyageur est lu dans Lodgify, et les séjours sont mémorisés avec chaque annonce pour rester affichés une fois la réservation passée.

## 2.9.0

- « Pourquoi cette date ? » : chaque alerte de date de retour (délai convenu, blanchisserie indisponible, retour trop tard) explique d’où vient le besoin de linge propre : arrivée concernée, composition (adultes, enfants, bébés), lits à préparer et date de préparation, et pour chaque article ce qu’il faut, ce qui restera propre au placard et la réserve. Dans le mail d’alerte, dans l’app (bloc dépliable sur Aujourd’hui, encadré dans le détail du ramassage) et en une ligne dans la notification Home Assistant.

## 2.8.0

- Stock : « Explorer dans le temps ». Grand graphique interactif du linge propre par article sur 60 jours (réserve, ramassages, retours, alertes) ; touche, glisse ou survole pour choisir un jour, et vois l’état de tous les articles et les mouvements ce jour-là. Navigation ‹ ›, sélecteur de date, flèches du clavier, lien `?jour=`.
- Stock : la colonne Article reste visible en faisant défiler le tableau sur téléphone ; toucher une projection l’ouvre en grand dans l’explorateur.

## 2.7.0

- Bouton « Actualiser » (Aujourd’hui et Planning, touche `r`, palette) : relit les réservations Lodgify tout de suite, sans rien envoyer. Affiché aussi quand Lodgify a refusé, pour réessayer.
- Le Planning indique l’heure des données Lodgify.

## 2.6.3

- Correctif (ordinateur) : le menu « Actions » s’affichait en doublon des boutons et son panneau était masqué par la carte. Sur grand écran, seuls les boutons restent ; le menu ne s’ouvre plus jamais coupé (et s’ouvre vers le haut s’il manque de place).

## 2.6.2

- Correctif : toucher une notification ouvrait l’accueil de Home Assistant au lieu du panneau Blanchisserie. L’adresse du panneau est désormais lue auprès du Supervisor (`/<slug>` si le module est dans la barre latérale, sinon `/hassio/ingress/<slug>`).
- Le module demande l’accès à l’API du Supervisor (`hassio_api`), en lecture de ses propres informations.

## 2.6.1

- Correctif : les boutons « Envoyer une notification de test », « Tout rétablir » (ramassage) et « Supprimer » (lieu) renvoyaient une erreur 404 dans Home Assistant (adresse non adaptée à l’Ingress).

## 2.6.0

- Intégration Home Assistant (Réglages → Home Assistant) :
  - notifications push via un service `notify.*` (nouvelle alerte, correctif
    à valider ou envoyé, annonce, annulation, retour attendu aujourd'hui,
    passage en échec), avec test ;
  - boutons d'action dans l'application mobile : Envoyer le correctif,
    Acquitter, Gérer à la main, Linge revenu, Reporter d'un jour ; confirmation
    et journalisation ;
  - événements `lodgify_laundry_*` pour les automatisations ;
  - capteurs `sensor.blanchisserie_*` (prochain ramassage, alertes, à annoncer,
    retours attendus, marge de stock).
- Le module demande l'accès à l'API Home Assistant (`homeassistant_api`).

## 2.5.0

- Planning : vue **Lots** (par défaut sur téléphone), une carte par lot de
  linge avec ses étapes sale → ramassage → retour.
- Planning : vue **Semaine**, bandeau de 7 jours avec points colorés par type
  d'événement et détail du jour choisi ; balayage pour changer de semaine.
- Planning (Liste) : libellés courts avec pictogrammes sur téléphone au lieu
  des retours à la ligne ; filtres repliés sous « Afficher » sur téléphone.

## 2.4.0

- Retours du linge : section « Retours attendus », panneau pour marquer un
  retour comme effectué (date) ou le reporter (+1 à +5 jours ouvrés, autre
  date) ; pris en compte dans le stock, la projection et les alertes. Le
  linge sans date limite est attendu au délai convenu (sinon 7 jours).
- Planning : filtres « Afficher » (ramassages et retours, annonces, stock,
  alertes, séjours, lits préparés), mémorisés sur l'appareil ; séjours et lits
  masqués par défaut ; Liste par défaut sur téléphone ; étiquettes cliquables.
- Planning : libellés complets sur téléphone (retour à la ligne), « Lits
  préparés » sans nombre de pièces.

## 2.3.1

- Téléphone : un bouton « ⋯ » par alerte ouvre une feuille d'actions en bas
  de l'écran (explication, actions, acquitter) au lieu d'une rangée de
  boutons ; sur ordinateur, menu déroulant équivalent disponible.
- Téléphone : en-tête de l'interface masqué (Home Assistant affiche déjà le
  titre), boutons « Détail » et « Envoyer » alignés.

## 2.3.0

- Alertes : actions proposées pour remédier, selon la nature de l'alerte
  (gérer à la main, consigne dans le mail, indisponibilités, stock, retour,
  Lodgify, règle des voyageurs inconnus, séparer une fusion, relancer, tester
  Brevo), avec une explication.
- Alertes : acquittement (retirée du compteur et des mails « point à
  vérifier », revient si elle change), réactivation, liste des alertes
  acquittées.

## 2.2.0

- Règles de calcul : « un adulte seul dort en priorité dans un lit double
  libre » (désactivée par défaut) et « les enfants dorment en priorité dans les
  lits simples » (activée par défaut, prioritaire sur l'ordre de remplissage).
- Simulation : exemples 1 adulte + 2 enfants et 3 adultes + 2 enfants.

## 2.1.0

- Réglages : « Tester Brevo » — vérification de la clé sans envoi (compte,
  crédits, expéditeur, domaine authentifié) et envoi d'un mail de test, avec
  erreurs expliquées (clé refusée, IP non autorisée, expéditeur refusé…).

## 2.0.0

Refonte complète de l'interface :

- quatre onglets (Aujourd'hui, Planning, Stock, Configuration), en bas sur
  téléphone ; thème Home Assistant repris (clair et sombre) ;
- **Aujourd'hui** : liste « À faire » triée par urgence avec envoi immédiat,
  indicateurs, prochains ramassages ;
- **panneau latéral** d'un ramassage : actions, linge (− / +), choix du retour
  annoté de son effet sur le stock, mail et aperçu, historique ;
- **Planning** : frise multi-lieux sur un même axe (séjours, ligne
  blanchisserie cliquable, bandes de stock en escalier, indisponibilités
  hachurées), vues Liste et Tableau, 7 à 60 jours, navigation dans le temps ;
- **Stock** : minimum projeté, rupture prévue, courbe sur 30 jours ;
- statuts en couleur + icône + libellé ; palette de commandes (/ ou Ctrl+K)
  et raccourcis clavier ; cibles tactiles de 44 px sur mobile ;
- envoi immédiat d'une annonce ou d'un correctif ;
- option « correctifs à valider » (Réglages).

## 1.3.0

- Lieux : périodes d'indisponibilité de la blanchisserie (vacances,
  fermetures). Prises en compte partout : regroupement et date des
  ramassages, préavis, dates limites de retour, délai convenu, stock projeté,
  alertes dédiées, bandeau sur la page État, Chronologie et calendrier.
- Les annonces partent aussi pendant une fermeture.

## 1.2.0

- Nouvelle page Chronologie : planning des séjours et des passages de la
  blanchisserie, stock propre projeté par article (courbes), tableau jour par
  jour (réservations, linge consommé, ramassages, retours, annonces, alertes).

## 1.1.0

- Calculs : option « un adulte et un enfant peuvent partager un lit double ».
- Ramassages : fusion manuelle de deux ramassages (et séparation).
- Ramassages : gestion à la main, sans aucun mail automatique.
- Ramassages : page d'ajustement — linge à reprendre (boutons − et +), retour
  imposé (aucune date, dans 2 à 7 jours ouvrés, date précise), note ou texte
  personnalisé dans le mail. Un ajustement d'un ramassage annoncé envoie un
  correctif.
- Lieux : délai de retour convenu avec la blanchisserie, pris en compte dans
  les dates de retour et les calculs de stock.
- Lieux : modèle des mails (format complet ou court, objet, introduction,
  bloc, conclusion, variables).
- Correctif : les annonces enregistrées expirent bien 30 jours après le
  ramassage.

## 1.0.0

Première version du module complémentaire, reprise du Worker Cloudflare
`lodgify-blanchisserie` :

- interface servie par Ingress (connexion Home Assistant), sans Cloudflare Access ;
- données dans `/data/state.json`, incluses dans les sauvegardes Home Assistant ;
- passage horaire interne ;
- calendrier sur le port 8100, pour l'intégration « Calendrier distant » ou le
  réseau local ;
- appels à Lodgify depuis la connexion de la maison, en série, avec nouvelles
  tentatives sur HTTP 429 et cache de 5 minutes.
