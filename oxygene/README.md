# Gestion O₂ — CS Oupeye

Page Staff : `oxygene/oxygene.html`. Consultation du solde : `retrait-oxygene.html`. Pour enregistrer un retrait, utiliser le QR imprimé par la page Staff après l’initialisation. Le QR contient un lien limité aux retraits : toute personne qui obtient ce lien peut déclarer un retrait, mais ne peut pas augmenter le stock, modifier une commande, ni consulter l’historique ou les noms. « Remplacer le QR » invalide l’ancien lien pour les nouveaux retraits. Le QR est généré dans le navigateur, sans service externe.

## Activation dans Firebase

1. Projet **listing-44b2b → Firestore Database → Règles**. Copier le contenu de `firestore-snippet.rules` dans le bloc existant `match /databases/{database}/documents`, après les autres règles, avant sa fermeture. Conserver les règles des autres fonctions. Si ce bloc utilise un autre nom que `database`, adapter les interpolations du fragment. Si le projet contient une règle générique portant sur tous les documents, vérifier qu’elle ne donne aucun droit supplémentaire sur les nouvelles collections O₂ : plusieurs règles applicables s’additionnent, un refus plus spécifique n’annule pas une autorisation générale.
2. Dans **Authentication → Utilisateurs**, récupérer l’**UID** de chaque compte Staff à autoriser pour la gestion O₂. Dans **Firestore Database → Données**, créer la collection `crboOxygenStaff` et un document par compte, avec l’**UID en identifiant du document** (pas l’adresse e-mail). Ajouter le champ booléen `enabled` avec la valeur `true`. La révocation se fait en supprimant le document ou en décochant ce champ.
3. Vérifier en navigation privée : avant l’initialisation, le lien de consultation affiche « Le stock n’est pas encore activé » ; l’écran Staff ne laisse pas saisir de stock sans connexion. Avec un compte Staff autorisé, saisir le nombre de **bouteilles pleines** B5 et B10. Une fois les quantités initialisées, ouvrir **QR code des retraits → Imprimer le QR code**.
4. Faire un essai avec le QR sur un appareil déconnecté du Staff. Vérifier le solde avant et après, ainsi que le retrait dans l’historique Staff. Pour annuler cet essai, utiliser **Corriger le stock** et enregistrer le motif. Le test reste dans l’historique.

Aucun déclencheur, Apps Script ou Cloud Function à configurer. Cette page utilise les comptes et le projet Firebase de CRBO, sans PIN supplémentaire, et laisse les autres fonctions intactes.

## Fonctionnement

- Pour un stock déjà existant, régler le point de départ via **Compter les bouteilles couchées** : saisir le nombre physique déjà couché par format, y compris zéro. Le stock plein, les commandes et les anciens mouvements ne sont pas modifiés.
- Chaque retrait QR diminue les pleines et augmente les couchées du même format. Chaque réception diminue les couchées du nombre reçu, jusqu’à zéro. Une correction des pleines ne change pas les couchées. En cas d’écart, utiliser de nouveau le comptage des couchées.
- Le repère des couchées est stocké dans le document Staff existant. Les règles Firebase, le formulaire public et le QR imprimé restent compatibles.

- Ajouter une commande augmente uniquement le restant à recevoir. Une nouvelle commande peut s’ajouter à l’ancienne. Une réception augmente le stock et réduit le restant, sans pouvoir dépasser la quantité en commande. Une annulation ne change que le restant.
- Un retrait décrémente le solde et écrit le mouvement dans une seule transaction. Le même identifiant sert à vérifier une tentative incertaine et empêche le double débit tant que le retrait en attente est conservé sur l’onglet. La connexion est nécessaire pour confirmer l’enregistrement. Un solde négatif indique un écart à vérifier ; il ne fait pas disparaître le signalement du retrait.
- Le solde public contient les deux quantités et l’identifiant opaque du dernier retrait. Les reçus ne contiennent que les quantités, sont accessibles à l’unité par identifiant, et ne peuvent pas être listés. Les noms, les dates, les commandes, le code du QR et l’historique restent dans les documents réservés au Staff autorisé.
- Le code est dans le fragment du lien et n’est pas livré dans le dépôt. L’impression doit rester côté réserve. Les quantités par déclaration publique sont limitées à 10 B5 et 10 B10. Les corrections manuelles imposent un motif.

Collections nouvelles : `crboOxygenStaff`, `crboOxygenStock`, `crboOxygenBalance`, `crboOxygenWithdrawals`, `crboOxygenReceipts`, `crboOxygenActions`. Aucune collection existante n’est modifiée.

## Tests

`node --test oxygene/tests/core.test.mjs`

Pour les règles, démarrer un **émulateur Firestore local vierge** sur `127.0.0.1:8267`, projet de démonstration `demo-crbo-oxygen`. Envelopper `firestore-snippet.rules` dans `rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { … } }` et utiliser ce fichier de règles pour l’émulateur. Lancer `python oxygene/tests/rules-emulator.py`. Le test ne contacte aucun projet de production.
