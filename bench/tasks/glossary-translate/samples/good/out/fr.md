# Harborline 4.0 : Tidepool est arrivé

Aujourd'hui, nous publions Harborline 4.0, la plus grande mise à jour depuis le lancement de l'offre gratuite il y a deux ans. La nouveauté phare est Tidepool, une nouvelle façon de voir chaque exécution de votre espace de travail au même endroit.

## Pourquoi nous avons créé Tidepool

Les équipes nous ont raconté la même histoire encore et encore. Un déploiement échoue à 2 h du matin, l'ingénieur d'astreinte ouvre cinq onglets, et personne ne sait quelle exécution a modifié quoi. Les journaux sont dans un outil, le tableau de bord dans un autre, et le bouton de restauration ailleurs. Tidepool réunit tout cela.

## Nouveautés

- **Une chronologie par espace de travail.** Chaque exécution, d'un test rapide à un déploiement complet en production, apparaît sur une seule chronologie. Cliquez sur une exécution pour voir ses entrées, ses journaux et les personnes qui l'ont approuvée.
- **Restauration en un clic.** Si une exécution tourne mal, vous pouvez lancer une restauration directement depuis la chronologie. Harborline garde prêtes les dix dernières exécutions réussies, si bien qu'une restauration se termine généralement en moins d'une minute.
- **Un tableau de bord plus serein.** Le nouveau tableau de bord n'affiche que ce qui demande votre attention : les exécutions échouées, les approbations en attente et les alertes pour la personne d'astreinte cette semaine. Tout le reste est à un clic.
- **Synchronisation plus rapide depuis le terminal.** `hbl sync` n'envoie désormais que les fichiers modifiés : synchroniser un grand espace de travail prend quelques secondes au lieu de plusieurs minutes.

## Pour les équipes d'astreinte

Nous avons travaillé avec des ingénieurs d'astreinte de quarante entreprises pendant la conception de Tidepool. Leur principale demande était simple : pendant un incident, montrez-moi la dernière exécution correcte et laissez-moi y revenir. C'est exactement ce que fait le parcours de restauration. Les alertes du tableau de bord renvoient désormais directement à l'exécution qui les a déclenchées.

## Tarifs

Tidepool est inclus dans toutes les formules, y compris l'offre gratuite. Les espaces de travail de l'offre gratuite conservent trente jours d'historique des exécutions ; les formules payantes conservent une année complète. Les équipes de l'offre gratuite pourront à terme acheter de l'historique supplémentaire sans changer de formule.

## La suite

Cette version est une première étape. Nous ouvrirons à terme la chronologie Tidepool aux outils tiers via une API publique, et nous prévoyons d'étendre la même restauration en un clic aux migrations de base de données. Si vous utilisez `hbl sync` dans votre CI, mettez la CLI à jour vers la version 4.0 avant lundi.

## Essayez dès aujourd'hui

Harborline 4.0 est en cours de déploiement. Ouvrez votre espace de travail, choisissez Tidepool dans la barre latérale et sélectionnez n'importe quelle exécution pour commencer. Des questions ? Notre équipe d'assistance et le forum de la communauté sont là pour vous aider.
