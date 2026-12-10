# Méréva Alchimie

Registre de l'officine de Méréva. C'est la même mécanique que **L'Herbe à Chat** : comptoir, réserve, laboratoire, trésor, commandes, statistiques et chroniques.

- **Site** : dossier `docs/`, servi par GitHub Pages.
- **Serveur** : la branche **`alchimie`** du serveur Cloudflare **« tavernes »**, qui sert aussi la Confiserie du Palais des gourmandises.
  Adresse : `https://tavernes.faillaise.workers.dev/alchimie`. Les données sont dans la base D1 « tavernes », dans les tables `alchimie_lignes`, `alchimie_props` et `alchimie_cache`.
- **Code du serveur** : `serveur/Code.js` et `serveur/Donnees.js`, les données de départ.
  Le dossier `palais-gourmandises` les assemble avec les autres tavernes (voir son `api/applis.json`).

Au premier appel, la base se crée toute seule. Elle contient le catalogue de L'Herbe à Chat (84 ingrédients, 37 préparations, 44 recettes) avec tous les stocks à 0, aucun historique, et la semaine 1 commence le 07/12/2026.
Le premier compte est **Méréva** (Intendant) : il choisit son mot de passe à sa première connexion.

## Commandes

| Je modifie… | Commande |
|---|---|
| le serveur (`serveur/`) | `npm run api:publier` (republie tout le serveur des tavernes depuis `palais-gourmandises`) |
| le site (`docs/`) | `npm run site:publier` |

## Première mise en ligne

1. `npm run api:publier`
2. Sur GitHub, crée un dépôt vide `mereva-alchimie`, puis lance :
   `git init -b main && git remote add origin https://github.com/Bossim-Rack/mereva-alchimie.git && npm run site:publier`
3. Dans le dépôt : Settings, puis Pages, branche `main`, dossier `/docs`.
   Le site sera à l'adresse **https://bossim-rack.github.io/mereva-alchimie/**.
