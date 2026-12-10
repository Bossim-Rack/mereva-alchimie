/**
 * ============================================================
 *  MÉRÉVA ALCHIMIE — Données de départ (catalogue repris de L'Herbe à Chat, stocks à 0, sans historique)
 * ============================================================
 *  Reprises du registre Google Sheets « L'Herbe à Chat » (onglet PRIX)
 *  le 16/10/2026. Utilisées UNIQUEMENT par la fonction « installer »
 *  pour remplir une base vide. Ensuite, tout se modifie dans le Sheets « Base ».
 * ============================================================
 */

const DONNEES_PARAMETRES = [
  ['nom_boutique', 'Méréva Alchimie', "Nom affiché en haut de l'application"],
  ['monnaie', 'septims', 'Unité monétaire'],
  ['semaine_courante', 1, 'Numéro de la semaine en cours (augmente à chaque clôture)'],
  ['debut_semaine', '07/12/2026', 'Date du lundi de la semaine en cours (jj/mm/aaaa)'],
  ['tresorerie_initiale', 0, 'Coffre de départ'],
  ['loyer_hebdo', 0, 'Loyer déduit automatiquement chaque semaine'],
  ['taux_prime', 0.5, 'Part de ses propres ventes reversée à chaque vendeur (0.5 = 50 %)'],
  ['proprietaire', 'Mereva', 'Propriétaire : reçoit tout le reste du solde de la semaine'],
  ['taux_taxe', 0, 'Taxe sur le bénéfice final (0 = aucune)'],
  ['objectif_brut', 0, 'Minimum de bénéfice brut visé par semaine (ventes − achats − dépenses)']
];

// nom, rôle, salaire de base, citoyenneté hebdo, actif — premier compte : il choisit son mot de passe à la 1re connexion
const DONNEES_EMPLOYES = [
  ['Mereva', 'Maîtresse alchimiste', 0, 0, true]
];

// Ingrédients : nom, famille, prix (achat/rachat), stock, demande, racheté aux joueurs ?, prix de revente (0 = pas revendu)
const DONNEES_INGREDIENTS = [
  // Champignons
  ['Amanites tue-mouches', 'Champignons', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Champignons luisants', 'Champignons', 0.1, 0, 'Manque', 'Oui', 0],
  ['Chapeau Blanc', 'Champignons', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Cloquerille', 'Champignons', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Couronnes sanglantes', 'Champignons', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Emetic russula', 'Champignons', 0.2, 0, 'Manque', 'Non', 0],
  ['Green stain cup', 'Champignons', 0.2, 0, 'Manque', 'Non', 0],
  ['Lichens géants', 'Champignons', 0.5, 0, 'Manque', 'Non', 0],
  ['Moras Tapinellas', 'Champignons', 0.2, 0, 'Suffisant', 'Non', 0],
  ['Mycènes des marais', 'Champignons', 0.1, 0, 'Manque', 'Non', 0],
  ['Pholiotes à écailles', 'Champignons', 0.2, 0, 'Manque', 'Oui', 0],
  ['Pieds-de-lutin', 'Champignons', 0.3, 0, 'Manque', 'Oui', 0],
  ['Red cinnabar polypore', 'Champignons', 0.2, 0, 'Manque', 'Non', 0],
  ['Summer bolete', 'Champignons', 0.2, 0, 'Manque', 'Non', 0],
  ['Yellow amanita', 'Champignons', 0.2, 0, 'Manque', 'Non', 0],
  // Plantes
  ['Ails', 'Plantes', 0.5, 0, 'Suffisant', 'Non', 0],
  ['Blé', 'Plantes', 0.5, 0, 'Manque', 'Oui', 0],
  ['Cosses', 'Plantes', 0.1, 0, 'Manque', 'Oui', 0],
  ['Cotons sauvages', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0.2],
  ['Genièvres', 'Plantes', 0.1, 0, 'Manque', 'Oui', 0],
  ['Grelot-de-la-mort', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Griveboise', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Hivernelle', 'Plantes', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Langues de dragon', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0.2],
  ['Lavandes', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Lys des cimes bleus', 'Plantes', 0.1, 0, 'Manque', 'Oui', 0],
  ['Lys des cimes jaunes', 'Plantes', 0.2, 0, 'Manque', 'Non', 0],
  ['Lys des cimes rouges', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Lys des cimes violets', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Mousse barbue', 'Plantes', 0.1, 0, 'Manque', 'Non', 0],
  ['Oreilles d’elfe', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0.3],
  ['Plantes grimpantes', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0.2],
  ['Racines de canis', 'Plantes', 0.2, 0, 'Suffisant', 'Non', 0.4],
  ['Raisin jazbay', 'Plantes', 0.1, 0, 'Manque', 'Oui', 0],
  ['Somnialus frond', 'Plantes', 0.2, 0, 'Suffisant', 'Non', 0],
  ['Tiges de chardon', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0.2],
  ['Wormwood', 'Plantes', 0.1, 0, 'Suffisant', 'Non', 0.2],
  // Animaux & monstres
  ['Chitine de chaurus', 'Animaux & monstres', 0.5, 0, 'Suffisant', 'Non', 0],
  ['Chitine de vasard', 'Animaux & monstres', 0.2, 0, 'Suffisant', 'Non', 0],
  ['Cœur de Daedra', 'Animaux & monstres', 10, 0, 'Manque', 'Oui', 0],
  ['Défense de mammouth', 'Animaux & monstres', 2, 0, 'Manque', 'Non', 0],
  ['Défense de mammouth en poudre', 'Animaux & monstres', 0.5, 0, 'Suffisant', 'Non', 0],
  ['Dent de smilodon', 'Animaux & monstres', 0.5, 0, 'Suffisant', 'Non', 0],
  ['Dent de spectre de glace', 'Animaux & monstres', 1, 0, 'Suffisant', 'Non', 0],
  ['Écailles de poisson carnassier', 'Animaux & monstres', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Ectoplasmes', 'Animaux & monstres', 5, 0, 'Manque', 'Non', 0],
  ['Graisses de troll', 'Animaux & monstres', 1, 0, 'Suffisant', 'Non', 2],
  ['Grande ramure', 'Animaux & monstres', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Griffes d’ours', 'Animaux & monstres', 1, 0, 'Suffisant', 'Non', 0],
  ['Huile dwemer', 'Animaux & monstres', 1, 0, 'Manque', 'Non', 0],
  ['Œil de smilodon', 'Animaux & monstres', 2, 0, 'Manque', 'Oui', 0],
  ['Œufs de chaurus', 'Animaux & monstres', 0.1, 0, 'Suffisant', 'Non', 0],
  ['Œufs de fauvette', 'Animaux & monstres', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Œufs de grive', 'Animaux & monstres', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Œufs de poisson carnassier', 'Animaux & monstres', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Orteil de géant', 'Animaux & monstres', 1, 0, 'Manque', 'Non', 0],
  ['Peau de ragnard carbonisé', 'Animaux & monstres', 0.2, 0, 'Manque', 'Non', 0],
  ['Petite ramure', 'Animaux & monstres', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Racine noueuse', 'Animaux & monstres', 1, 0, 'Suffisant', 'Non', 0],
  ['Rayon de miel', 'Animaux & monstres', 2, 0, 'Manque', 'Non', 0],
  ['Miel', 'Animaux & monstres', 1, 0, 'Suffisant', 'Non', 0],
  ['Sels de feu', 'Animaux & monstres', 0.5, 0, 'Suffisant', 'Non', 0],
  ['Sels de givre', 'Animaux & monstres', 0.5, 0, 'Suffisant', 'Non', 0],
  ['Sels du néant', 'Animaux & monstres', 1, 0, 'Manque', 'Non', 0],
  ['Venin de givrépeire', 'Animaux & monstres', 0.2, 0, 'Suffisant', 'Non', 0],
  ['Voiles éthérés', 'Animaux & monstres', 1, 0, 'Manque', 'Non', 0],
  // Minéraux
  ['Gemme spirituelle insignifiante', 'Minéraux', 0.5, 0, 'Suffisant', 'Non', 0],
  ['Améthyste', 'Minéraux', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Rubis', 'Minéraux', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Saphir', 'Minéraux', 0.3, 0, 'Suffisant', 'Non', 0],
  ['Tas de sel', 'Minéraux', 0.3, 0, 'Suffisant', 'Non', 0],
  // Stockage (surplus, sans prix)
  ['Ailes de papillon bleu', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Bernache nordique', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Cuisine de vasard', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Farine d’os', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Obscurcine', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Œufs de poule', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Oreille Falmer', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Plume d’Arfreuse', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Poussière de vampire', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Queue de ragnard', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Sucrelune', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Thorax de flammouche', 'Stockage', 0, 0, 'Surplus', 'Non', 0],
  ['Truffe de Namira', 'Stockage', 0, 0, 'Surplus', 'Non', 0]
];

// Préparations : nom, icône, catégorie, famille, prix de vente, prix de rachat, stock
// (prix de vente 0 = à définir : le produit n'apparaît pas encore au comptoir)
const DONNEES_PREPARATIONS = [
  ['Potion de soin minime', '❤️', 'Potion', 'Soin', 10, 0, 0],
  ['Potion de soin', '❤️', 'Potion', 'Soin', 15, 0, 0],
  ['Potion de soin profuse', '❤️', 'Potion', 'Soin', 20, 0, 0],
  ['Breuvage de régénération', '❤️‍🔥', 'Potion', 'Régénération', 10, 0, 0],
  ['Solution de régénération', '❤️‍🔥', 'Potion', 'Régénération', 15, 0, 0],
  ['Antidote', '🧪', 'Potion', 'Remèdes', 10, 0, 0],
  ['Potion médicinale', '🧪', 'Potion', 'Remèdes', 10, 0, 0],
  ['Potion de récupération', '♻️', 'Potion', 'Récupération', 8, 0, 0],
  ['Breuvage de récupération', '♻️', 'Potion', 'Récupération', 10, 0, 0],
  ['Solution de récupération', '♻️', 'Potion', 'Récupération', 20, 0, 0],
  ['Potion de vigueur minime', '⚡', 'Potion', 'Vigueur', 15, 0, 0],
  ['Potion de vigueur', '⚡', 'Potion', 'Vigueur', 20, 0, 0],
  ['Potion de vigueur profuse', '⚡', 'Potion', 'Vigueur', 20, 0, 0],
  ['Potion de vigueur améliorée', '💪', 'Potion', 'Vigueur améliorée', 10, 0, 0],
  ['Breuvage de vigueur améliorée', '💪', 'Potion', 'Vigueur améliorée', 15, 0, 0],
  ['Solution de vigueur améliorée', '💪', 'Potion', 'Vigueur améliorée', 15, 0, 0],
  ['Tonique du pied léger', '🪶', 'Potion', 'Agilité', 15, 0, 0],
  ['Potion de magie légère', '✨', 'Potion', 'Magie', 10, 0, 0],
  ['Potion de magie', '✨', 'Potion', 'Magie', 12, 0, 0],
  ['Potion de magie profuse', '✨', 'Potion', 'Magie', 15, 0, 0],
  ['Potion de puissance durable', '💫', 'Potion', 'Puissance', 15, 0, 0],
  ['Potion de résistance à la magie', '🛡️', 'Potion', 'Résistance', 10, 0, 0],
  ['Breuvage de résistance à la magie', '🛡️', 'Potion', 'Résistance', 15, 0, 0],
  ['Potion du berserker', '🪓', 'Potion', 'Combat', 8, 0, 0],
  ['Breuvage du berserker', '🪓', 'Potion', 'Combat', 10, 0, 0],
  ['Potion du guerrier', '⚔️', 'Potion', 'Combat', 8, 0, 0],
  ['Breuvage du guerrier', '⚔️', 'Potion', 'Combat', 10, 0, 0],
  ['Potion de force', '🐻', 'Potion', 'Force', 0, 0, 0],
  ['Breuvage de force', '🐻', 'Potion', 'Force', 0, 0, 0],
  ['Solution de force', '🐻', 'Potion', 'Force', 0, 0, 0],
  ['Potion de marche sur l’eau', '🌊', 'Potion', 'Eau', 0, 0, 0],
  ['Potion de respiration aquatique', '🌊', 'Potion', 'Eau', 0, 0, 0],
  ['Potion d’invisibilité éphémère', '🌙', 'Spécial', 'Invisibilité', 350, 100, 0],
  ['Essence de spectre de glace', '❄️', 'Spécial', 'Essences', 15, 5, 0],
  ['Bière', '🍺', 'Alcool', 'Alcools', 5, 0, 0],
  ['Vin', '🍷', 'Alcool', 'Alcools', 4, 0, 0],
  ['Hydromelle', '🍯', 'Alcool', 'Alcools', 8, 0, 0]
];

// Recettes : [produit, [[ingrédient, quantité], …]]. Plusieurs lignes pour un même produit = plusieurs recettes possibles.
const DONNEES_RECETTES = [
  ['Potion de soin minime', [['Blé', 7], ['Lys des cimes bleus', 15]]],
  ['Potion de soin', [['Blé', 7], ['Lys des cimes bleus', 10], ['Pieds-de-lutin', 8]]],
  ['Potion de soin profuse', [['Blé', 7], ['Lys des cimes bleus', 10], ['Pieds-de-lutin', 8], ['Œil de smilodon', 2]]],
  ['Breuvage de régénération', [['Pieds-de-lutin', 5], ['Genièvres', 6], ['Champignons luisants', 15]]],
  ['Solution de régénération', [['Vin', 1], ['Racine noueuse', 1], ['Champignons luisants', 20], ['Red cinnabar polypore', 5]]],
  ['Antidote', [['Œufs de poisson carnassier', 5], ['Cosses', 7], ['Lys des cimes jaunes', 10]]],
  ['Potion médicinale', [['Ails', 3], ['Œufs de poisson carnassier', 5], ['Cosses', 7]]],
  ['Potion médicinale', [['Ails', 3], ['Peau de ragnard carbonisé', 2], ['Chitine de vasard', 5]]],
  ['Potion de récupération', [['Amanites tue-mouches', 8], ['Pholiotes à écailles', 8]]],
  ['Potion de récupération', [['Ails', 3], ['Œufs de chaurus', 5], ['Grande ramure', 5]]],
  ['Breuvage de récupération', [['Tiges de chardon', 10], ['Amanites tue-mouches', 8], ['Pholiotes à écailles', 8]]],
  ['Breuvage de récupération', [['Œufs de chaurus', 5], ['Chitine de chaurus', 3], ['Venin de givrépeire', 3]]],
  ['Solution de récupération', [['Œufs de chaurus', 10], ['Griffes d’ours', 5], ['Voiles éthérés', 5]]],
  ['Potion de vigueur minime', [['Lys des cimes violets', 10], ['Rayon de miel', 4]]],
  ['Potion de vigueur minime', [['Peau de ragnard carbonisé', 5], ['Chitine de vasard', 3], ['Green stain cup', 4]]],
  ['Potion de vigueur', [['Genièvres', 8], ['Lys des cimes violets', 12], ['Rayon de miel', 6]]],
  ['Potion de vigueur', [['Œil de smilodon', 5], ['Défense de mammouth en poudre', 3], ['Emetic russula', 8]]],
  ['Potion de vigueur profuse', [['Genièvres', 5], ['Griffes d’ours', 2], ['Lys des cimes violets', 10], ['Rayon de miel', 4]]],
  ['Potion de vigueur améliorée', [['Ails', 8], ['Lavandes', 12]]],
  ['Potion de vigueur améliorée', [['Vin', 1], ['Lavandes', 5], ['Grelot-de-la-mort', 5]]],
  ['Breuvage de vigueur améliorée', [['Ails', 8], ['Œufs de chaurus', 4], ['Lavandes', 12]]],
  ['Breuvage de vigueur améliorée', [['Œufs de chaurus', 5], ['Sels de feu', 2], ['Mousse barbue', 8]]],
  ['Solution de vigueur améliorée', [['Œufs de grive', 3], ['Œufs de chaurus', 10], ['Wormwood', 5]]],
  ['Tonique du pied léger', [['Blé', 10], ['Lys des cimes rouges', 10], ['Plantes grimpantes', 6]]],
  ['Bière', [['Lavandes', 2], ['Blé', 5]]],
  ['Vin', [['Hivernelle', 3], ['Raisin jazbay', 8]]],
  ['Hydromelle', [['Griveboise', 2], ['Miel', 5]]],
  ['Potion de magie légère', [['Oreilles d’elfe', 12], ['Lichens géants', 10]]],
  ['Potion de magie', [['Oreilles d’elfe', 12], ['Lichens géants', 10], ['Plantes grimpantes', 8]]],
  ['Potion de magie profuse', [['Oreilles d’elfe', 12], ['Lichens géants', 10], ['Plantes grimpantes', 8], ['Moras Tapinellas', 12]]],
  ['Potion de puissance durable', [['Tas de sel', 5], ['Ails', 15]]],
  ['Potion de puissance durable', [['Ectoplasmes', 1], ['Cotons sauvages', 15], ['Lys des cimes rouges', 10]]],
  ['Potion de résistance à la magie', [['Cotons sauvages', 10], ['Couronnes sanglantes', 8]]],
  ['Breuvage de résistance à la magie', [['Cotons sauvages', 10], ['Couronnes sanglantes', 8], ['Sels du néant', 3]]],
  ['Potion du berserker', [['Amanites tue-mouches', 12], ['Langues de dragon', 8]]],
  ['Breuvage du berserker', [['Amanites tue-mouches', 8], ['Langues de dragon', 12], ['Graisses de troll', 2]]],
  ['Potion du guerrier', [['Racines de canis', 8], ['Œufs de fauvette', 6]]],
  ['Breuvage du guerrier', [['Racines de canis', 8], ['Griffes d’ours', 2], ['Œufs de fauvette', 3]]],
  ['Potion d’invisibilité éphémère', [['Œufs de chaurus', 8], ['Cœur de Daedra', 2], ['Dent de spectre de glace', 6], ['Saphir', 5], ['Wormwood', 20]]],
  ['Potion de marche sur l’eau', [['Orteil de géant', 2], ['Saphir', 3], ['Voiles éthérés', 6], ['Pholiotes à écailles', 10], ['Summer bolete', 12]]],
  ['Potion de respiration aquatique', [['Écailles de poisson carnassier', 3], ['Mycènes des marais', 5], ['Yellow amanita', 3]]],
  ['Potion de force', [['Hydromelle', 2], ['Pieds-de-lutin', 4], ['Chitine de vasard', 4], ['Dent de smilodon', 4]]],
  ['Breuvage de force', [['Tiges de chardon', 10], ['Graisses de troll', 3], ['Chapeau Blanc', 6], ['Somnialus frond', 5]]],
  ['Solution de force', [['Petite ramure', 5], ['Pholiotes à écailles', 5], ['Plantes grimpantes', 10], ['Huile dwemer', 3]]]
];

// Clients, missions, contrats : à remplir dans l'appli
const DONNEES_CLIENTS = [];
const DONNEES_MISSIONS = [];
const DONNEES_CONTRATS = [];

// Pas d'historique : la boutique démarre en semaine 1
const DONNEES_HISTORIQUE = { semaines: [], ventes: [], depenses: [] };
