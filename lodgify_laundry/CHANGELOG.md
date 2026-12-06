# Changelog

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
