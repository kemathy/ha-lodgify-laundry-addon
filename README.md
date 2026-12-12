# Lodgify Laundry — module complémentaire Home Assistant

Prévient automatiquement la blanchisserie à chaque départ de voyageurs
enregistré dans [Lodgify](https://www.lodgify.com) :

- **regroupe** les départs proches en un seul ramassage, sans laisser le linge
  sale attendre plus de quelques jours ;
- **annonce** chaque ramassage par mail (Brevo) avec le préavis voulu et le
  détail du linge, calculé à partir du nombre de voyageurs et des lits ;
- calcule à partir du **stock** la date limite de retour du linge propre ;
- envoie **correctifs** et **annulations** quand une réservation change ;
- gère **plusieurs logements**, regroupés en lieux (une adresse = un stock,
  une blanchisserie) ;
- s'utilise depuis une **interface web** intégrée à Home Assistant, aux
  couleurs de ton thème : « À faire » du jour, planning des séjours et des
  passages avec stock projeté, panneau de détail d'un ramassage, stock,
  configuration ;
- publie un **calendrier** pour l'intégration « Calendrier distant » ;
- s'intègre à **Home Assistant** : notifications avec boutons d'action
  (envoyer le correctif, acquitter, linge revenu), événements et capteurs ;
- gère le **ménage** : rotations calculées à chaque départ, intervenants
  (titulaire, remplaçants), absences, **SMS de rappel la veille** et alertes
  quand personne n'est disponible ;
- envoie un signal à **healthchecks.io** à chaque passage horaire.

![Aujourd'hui](docs/captures/etat.png)

| Panneau d'un ramassage | Planning (thème sombre) |
|---|---|
| ![Panneau](docs/captures/etat-panneau.png) | ![Planning](docs/captures/planning-sombre.png) |

## Installation

[![Ajouter le dépôt à Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fkemathy%2Fha-lodgify-laundry-addon)

Ou : Paramètres → Modules complémentaires → Boutique → ⋮ → Dépôts →
`https://github.com/kemathy/ha-lodgify-laundry-addon`, puis installer
**Lodgify Laundry**.

Nécessite Home Assistant OS (ou Supervised), sur aarch64 ou amd64.

## Documentation

[**Documentation complète**](lodgify_laundry/DOCS.md), également affichée dans
l'onglet Documentation du module : utilisation page par page, installation,
options, données, sécurité, dépannage.

## Données personnelles

Ce dépôt est public et ne contient aucune donnée personnelle : clés API,
adresses, lieux et stock vivent uniquement dans ton Home Assistant.

## Licence

MIT
