/**
 * ============================================================
 *  MÉRÉVA ALCHIMIE — Serveur (mécanique reprise de L'Herbe à Chat)
 *  Tourne sur le serveur Cloudflare « tavernes » (adresse …/alchimie) ;
 *  la base est créée et remplie toute seule au premier appel (Donnees.js).
 * ============================================================
 *  Première utilisation :
 *   1. Exécuter la fonction « installer » (menu Exécuter) et accepter les autorisations.
 *      → crée le Google Sheets « Base » avec tous les onglets, rempli avec les données
 *        du fichier Donnees.gs (ingrédients, potions, recettes, employés, paramètres).
 *   2. Déployer > Nouveau déploiement > Application Web
 *      (Exécuter en tant que : Moi / Accès : Tous les utilisateurs disposant du lien).
 *   3. Ensuite, produits, prix, recettes et employés se modifient directement dans le Sheets.
 * ============================================================
 */

// ---------- Structure de la base ----------
const TABLES = {
  Produits:   ['nom', 'icone', 'categorie', 'famille', 'prix_vente', 'prix_rachat', 'stock', 'seuil_alerte', 'demande', 'rachete', 'actif', 'effets'],
  Recettes:   ['recette', 'produit', 'ingredient', 'quantite'],
  Employes:   ['nom', 'role', 'salaire_base', 'citoyennete', 'actif', 'grade', 'mdp_hash', 'mdp_sel'],
  Mouvements: ['id', 'date', 'semaine', 'type', 'produit', 'quantite', 'prix_unitaire', 'montant', 'employe', 'tiers', 'note'],
  Depenses:   ['id', 'date', 'semaine', 'libelle', 'montant', 'employe'],
  Semaines:   ['semaine', 'periode', 'cloturee_le', 'ventes', 'achats', 'depenses', 'charges_fixes', 'brut', 'prime', 'salaires', 'benefice', 'taxe', 'solde', 'detail_salaires', 'loyer'],
  Parametres: ['cle', 'valeur', 'description'],
  Clients:    ['nom', 'type', 'remise_pct', 'note', 'actif'],
  Missions:   ['id', 'categorie', 'titre', 'assigne', 'statut', 'note'],
  Contrats:   ['id', 'type', 'nom', 'demande', 'prix', 'statut', 'date', 'note'],
  Commandes: ['id', 'client', 'lieu', 'lignes', 'remise_pct', 'total', 'livraison_date', 'livraison_heure', 'statut', 'note', 'cree_le', 'cree_par', 'livree_le', 'livree_par', 'vente_ref'],
  Coffre: ['id', 'date', 'semaine', 'ancien', 'nouveau', 'ecart', 'employe', 'motif'],
};

const STATUTS_MISSION = ['À faire', 'En cours', 'Fait'];
const STATUTS_CONTRAT = ['En attente', 'Conclu', 'Refusé'];

// ---------- Point d'entrée web ----------
function doGet() {
  const t = HtmlService.createTemplateFromFile('Index');
  return t.evaluate()
    .setTitle(getParam_('nom_boutique') || "Méréva Alchimie")
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Point d'entrée du serveur Cloudflare : { fn, args } comme google.script.run. */
const FONCTIONS_PUBLIQUES_ = { connexion: 'connexion', deconnexion: 'deconnexion', getComptesPublics: 'getComptesPublics', getListeConnexion: 'getListeConnexion', appel: 'appel' };
function doPost(e) {
  let reponse;
  try {
    if (!PropertiesService.getScriptProperties().getProperty('DB_ID')) installer();   // première fois : base créée et remplie
    const q = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const nom = FONCTIONS_PUBLIQUES_[q.fn];
    if (!nom) throw new Error('Fonction inconnue : ' + q.fn);
    const fn = { connexion: connexion, deconnexion: deconnexion, getComptesPublics: getComptesPublics, getListeConnexion: getListeConnexion, appel: appel }[nom];
    reponse = { ok: true, data: fn.apply(null, Array.isArray(q.args) ? q.args : []) };
  } catch (err) {
    reponse = { ok: false, erreur: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(reponse)).setMimeType(ContentService.MimeType.JSON);
}

function include(nom) {
  return HtmlService.createHtmlOutputFromFile(nom).getContent();
}

// ============================================================
//  INSTALLATION
// ============================================================
function installer() {
  const props = PropertiesService.getScriptProperties();
  let ss;
  const existant = props.getProperty('DB_ID');
  if (existant) {
    try { ss = SpreadsheetApp.openById(existant); } catch (e) { ss = null; }
  }
  if (!ss) {
    ss = SpreadsheetApp.create("Méréva Alchimie — Base");
    props.setProperty('DB_ID', ss.getId());
  }

  Object.keys(TABLES).forEach(nom => {
    let sh = ss.getSheetByName(nom);
    if (!sh) sh = ss.insertSheet(nom);
    const entetes = TABLES[nom];
    sh.getRange(1, 1, 1, entetes.length).setValues([entetes])
      .setFontWeight('bold').setBackground('#1d1a24').setFontColor('#d9cba3');
    sh.setFrozenRows(1);
  });
  const defaut = ss.getSheetByName('Feuille 1') || ss.getSheetByName('Sheet1');
  if (defaut && ss.getSheets().length > 1) ss.deleteSheet(defaut);

  semerDonnees_(ss);
  Logger.log('Base prête : ' + ss.getUrl());
  return ss.getUrl();
}

/** Remplit uniquement les onglets encore vides, à partir de Donnees.gs. */
function semerDonnees_(ss) {
  const vide = nom => ss.getSheetByName(nom).getLastRow() < 2;
  const poser = (nom, lignes) => {
    if (!lignes.length) return;
    ss.getSheetByName(nom).getRange(2, 1, lignes.length, lignes[0].length).setValues(lignes);
  };

  if (vide('Parametres')) poser('Parametres', DONNEES_PARAMETRES.map(p =>
    p[0] === 'debut_semaine' ? [p[0], lireDate_(p[1]), p[2]] : p));

  if (vide('Employes')) poser('Employes', DONNEES_EMPLOYES);

  if (vide('Produits')) poser('Produits', [].concat(
    DONNEES_PREPARATIONS.map(p => [p[0], p[1], p[2], p[3], p[4], p[5], p[6], 0, '', p[5] > 0 ? 'Oui' : 'Non', true]),
    DONNEES_INGREDIENTS.map(i => [i[0], '', 'Ingrédient', i[1], i[6], i[2], i[3], 0, i[4], i[5], true])
  ));

  if (vide('Recettes')) {
    const compte = {}, total = {};
    DONNEES_RECETTES.forEach(r => total[r[0]] = (total[r[0]] || 0) + 1);
    const lignes = [];
    DONNEES_RECETTES.forEach(([produit, ingredients]) => {
      compte[produit] = (compte[produit] || 0) + 1;
      const id = total[produit] > 1 ? produit + ' #' + compte[produit] : produit;
      ingredients.forEach(([ing, q]) => lignes.push([id, produit, ing, q]));
    });
    poser('Recettes', lignes);
  }

  if (vide('Semaines')) poser('Semaines', DONNEES_HISTORIQUE.semaines.map(w =>
    [w[0], w[1], lireDate_(w[2])].concat(w.slice(3))));
  if (vide('Mouvements')) poser('Mouvements', DONNEES_HISTORIQUE.ventes.map(v =>
    [nouvelId_(), lireDate_(v[1]), v[0], 'VENTE', '', 0, 0, v[3], v[2], '', 'Total du jour repris du registre']));
  if (vide('Depenses')) poser('Depenses', DONNEES_HISTORIQUE.depenses.map(d =>
    [nouvelId_(), lireDate_(d[1]), d[0], d[3], d[4], d[2]]));

  if (vide('Clients')) poser('Clients', DONNEES_CLIENTS.map(c => [c[0], c[1], c[2], c[3], true]));
  if (vide('Missions')) poser('Missions', DONNEES_MISSIONS.map(m => [nouvelId_(), m[0], m[1], '', 'À faire', '']));
  if (vide('Contrats')) poser('Contrats', DONNEES_CONTRATS.map(c => [nouvelId_(), c[0], c[1], c[2], c[3], 'En attente', '', '']));
}

// ============================================================
//  ACCÈS À LA BASE
// ============================================================
function db_() {
  const id = PropertiesService.getScriptProperties().getProperty('DB_ID');
  if (!id) throw new Error("La base n'est pas installée : exécutez d'abord la fonction « installer ».");
  return SpreadsheetApp.openById(id);
}

function feuille_(nom) {
  let sh = db_().getSheetByName(nom);
  if (!sh && (nom === 'Commandes' || nom === 'Coffre')) sh = creerFeuille_(nom);
  if (!sh) throw new Error('Onglet introuvable dans la base : ' + nom);
  verifierColonnes_(sh, nom);
  return sh;
}

/** Lit un onglet et renvoie un tableau d'objets (avec _ligne = numéro de ligne). */
function lire_(nom) {
  const sh = feuille_(nom);
  const n = sh.getLastRow();
  if (n < 2) return [];
  const entetes = TABLES[nom];
  return sh.getRange(2, 1, n - 1, entetes.length).getValues()
    .map((ligne, i) => {
      const o = { _ligne: i + 2 };
      entetes.forEach((h, j) => o[h] = typeof ligne[j] === 'string' ? ligne[j].trim() : ligne[j]);
      return o;
    })
    .filter(o => o[entetes[0]] !== '' && o[entetes[0]] !== null);
}

function ajouterLignes_(nom, objets) {
  if (!objets.length) return;
  const entetes = TABLES[nom];
  const valeurs = objets.map(o => entetes.map(h => (o[h] === undefined ? '' : o[h])));
  const sh = feuille_(nom);
  sh.getRange(sh.getLastRow() + 1, 1, valeurs.length, entetes.length).setValues(valeurs);
}

function ecrireLigne_(nom, ligne, objet) {
  const entetes = TABLES[nom];
  feuille_(nom).getRange(ligne, 1, 1, entetes.length).setValues([entetes.map(h => (objet[h] === undefined ? '' : objet[h]))]);
}

function getParam_(cle) {
  try {
    const p = lire_('Parametres').find(r => r.cle === cle);
    return p ? p.valeur : null;
  } catch (e) { return null; }
}

function setParam_(cle, valeur) {
  const p = lire_('Parametres').find(r => r.cle === cle);
  const sh = feuille_('Parametres');
  if (p) sh.getRange(p._ligne, 2).setValue(valeur);
  else ajouterLignes_('Parametres', [{ cle, valeur, description: '' }]);
}

function estActif_(v) {
  return v === true || v === 'TRUE' || v === 'VRAI' || v === 1 || v === 'oui' || v === 'Oui';
}

function nombre_(v) {
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

/** Accepte une Date ou un texte « jj/mm/aaaa ». */
function lireDate_(v) {
  if (v instanceof Date) return v;
  const m = String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
}

function formatJour_(d, avecAnnee) {
  const p = n => ('0' + n).slice(-2);
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + (avecAnnee ? '/' + d.getFullYear() : '');
}

function periodeSemaine_() {
  const debut = lireDate_(getParam_('debut_semaine'));
  if (!debut) return '';
  const fin = new Date(debut.getFullYear(), debut.getMonth(), debut.getDate() + 6);
  return formatJour_(debut) + ' – ' + formatJour_(fin, true);
}

function avecVerrou_(fn) {
  const verrou = LockService.getScriptLock();
  verrou.waitLock(15000);
  try { return fn(); } finally { verrou.releaseLock(); }
}

/** Modifie le stock de plusieurs produits d'un coup. variations = { nomProduit: +/-quantité } */
function modifierStocks_(variations, autoriserNegatif) {
  const produits = lire_('Produits');
  const sh = feuille_('Produits');
  const col = TABLES.Produits.indexOf('stock') + 1;
  Object.keys(variations).forEach(nom => {
    const p = produits.find(x => x.nom === nom);
    if (!p) throw new Error('Produit inconnu : ' + nom);
    const nouveau = nombre_(p.stock) + variations[nom];
    if (nouveau < 0 && !autoriserNegatif) {
      throw new Error('Stock insuffisant pour « ' + nom + ' » (disponible : ' + nombre_(p.stock) + ').');
    }
  });
  Object.keys(variations).forEach(nom => {
    const p = produits.find(x => x.nom === nom);
    sh.getRange(p._ligne, col).setValue(arrondi_(nombre_(p.stock) + variations[nom]));
  });
}

function nouvelId_() {
  return Utilities.getUuid().slice(0, 8);
}

function verifierEmploye_(nom) {
  const e = lire_('Employes').find(x => x.nom === nom && estActif_(x.actif));
  if (!e) throw new Error('Employé inconnu ou inactif : ' + nom);
}

/** Arrondi au centième : les prix et montants peuvent avoir des décimales (ex. 0,1 septim). */
function arrondi_(n) {
  return Math.round(n * 100) / 100;
}

// ============================================================
//  API — LECTURE
// ============================================================
function getDonneesInitiales_() {
  const params = {};
  lire_('Parametres').forEach(p => params[p.cle] = p.valeur instanceof Date ? formatJour_(p.valeur, true) : p.valeur);
  return {
    parametres: params,
    produits: lire_('Produits').filter(p => estActif_(p.actif)).map(nettoyer_),
    recettes: lire_('Recettes').map(nettoyer_),
    employes: lire_('Employes').filter(e => estActif_(e.actif)).map(employePublic_),
    tresorerie: calculerSemaine_(nombre_(params.semaine_courante) || 1),
    journal: getJournal_(30),
    clientele: clientsAvecStats_(),
    missions: lire_('Missions').map(nettoyer_),
    contrats: lire_('Contrats').map(nettoyer_),
    commandes: lire_('Commandes').map(nettoyer_),
    ajustements_coffre: lire_('Coffre').map(nettoyer_).slice(-10).reverse()
  };
}

// ============================================================
//  CLIENTÈLE
// ============================================================
const cleClient_ = s => String(s || '').trim().toLowerCase();

/** Carnet de clients + total acheté, nombre de visites et dernière visite (d'après les ventes). */
function clientsAvecStats_() {
  const stats = {};
  lire_('Mouvements').filter(m => m.tiers && (m.type === 'VENTE' || m.type === 'ANNUL_VENTE')).forEach(m => {
    const k = cleClient_(m.tiers);
    const s = stats[k] = stats[k] || { nom: m.tiers, total: 0, ids: {}, derniere: null };
    s.total += nombre_(m.montant);
    if (m.type === 'VENTE') s.ids[m.id] = true;
    if (m.date instanceof Date && (!s.derniere || m.date > s.derniere)) s.derniere = m.date;
  });
  const fmt = d => d ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'dd/MM/yyyy') : '';
  const carnet = lire_('Clients').filter(c => estActif_(c.actif)).map(c => {
    const s = stats[cleClient_(c.nom)] || { total: 0, ids: {}, derniere: null };
    delete stats[cleClient_(c.nom)];
    return { nom: c.nom, type: c.type, remise_pct: nombre_(c.remise_pct), note: c.note,
      total: arrondi_(s.total), visites: Object.keys(s.ids).length, derniere: fmt(s.derniere) };
  });
  const inconnus = Object.keys(stats).map(k => ({ nom: stats[k].nom, total: arrondi_(stats[k].total),
    visites: Object.keys(stats[k].ids).length, derniere: fmt(stats[k].derniere) }))
    .filter(c => c.visites > 0).sort((a, b) => b.total - a.total);
  return { carnet, inconnus };
}

/** c = { employe, ancien_nom, nom, type, remise_pct, note } — crée ou modifie une fiche client */
function enregistrerClient_(c) {
  return avecVerrou_(() => {
    verifierEmploye_(c.employe);
    const nom = String(c.nom || '').trim();
    if (!nom) throw new Error('Le nom du client est obligatoire.');
    const remise = nombre_(c.remise_pct);
    if (remise < 0 || remise > 100) throw new Error('La remise doit être comprise entre 0 et 100 %.');
    const clients = lire_('Clients');
    const existant = c.ancien_nom ? clients.find(x => cleClient_(x.nom) === cleClient_(c.ancien_nom) && estActif_(x.actif)) : null;
    if (c.ancien_nom && !existant) throw new Error('Client introuvable : ' + c.ancien_nom);
    const doublon = clients.find(x => cleClient_(x.nom) === cleClient_(nom) && x !== existant && estActif_(x.actif));
    if (doublon) throw new Error('Un client « ' + doublon.nom + ' » existe déjà.');
    const fiche = { nom, type: String(c.type || '').trim(), remise_pct: remise, note: String(c.note || '').trim(), actif: true };
    if (existant) ecrireLigne_('Clients', existant._ligne, fiche); else ajouterLignes_('Clients', [fiche]);
    return getDonneesInitiales_();
  });
}

/** Retire un client du carnet (ses ventes passées restent dans l'historique). */
function retirerClient_(nom, employe) {
  return avecVerrou_(() => {
    verifierEmploye_(employe);
    const c = lire_('Clients').find(x => cleClient_(x.nom) === cleClient_(nom) && estActif_(x.actif));
    if (!c) throw new Error('Client introuvable : ' + nom);
    feuille_('Clients').getRange(c._ligne, TABLES.Clients.indexOf('actif') + 1).setValue(false);
    return getDonneesInitiales_();
  });
}

// ============================================================
//  COMPAGNONS (employés)
// ============================================================
/** c = { employe, ancien_nom, nom, role, salaire_base, citoyennete } — crée ou modifie un compagnon. */
function enregistrerCompagnon_(c) {
  return avecVerrou_(() => {
    verifierEmploye_(c.employe);
    const nom = String(c.nom || '').trim();
    if (!nom) throw new Error('Le nom du compagnon est obligatoire.');
    const salaire = nombre_(c.salaire_base), citoyennete = nombre_(c.citoyennete);
    if (salaire < 0 || citoyennete < 0) throw new Error('Le salaire et la citoyenneté ne peuvent pas être négatifs.');
    const tous = lire_('Employes');
    const existant = c.ancien_nom ? tous.find(x => cleClient_(x.nom) === cleClient_(c.ancien_nom) && estActif_(x.actif)) : null;
    if (c.ancien_nom && !existant) throw new Error('Compagnon introuvable : ' + c.ancien_nom);
    const doublon = tous.find(x => cleClient_(x.nom) === cleClient_(nom) && x !== existant && estActif_(x.actif));
    if (doublon) throw new Error('Un compagnon « ' + doublon.nom + ' » existe déjà.');
    const fiche = { nom, role: String(c.role || '').trim(), salaire_base: salaire, citoyennete, actif: true };
    // Un ancien compagnon retiré qui revient retrouve sa ligne
    const revenant = !existant && tous.find(x => cleClient_(x.nom) === cleClient_(nom) && !estActif_(x.actif));
    const cible = existant || revenant;
    const complete = completerCompte_(fiche, cible, c, tous);
    if (cible) ecrireLigne_('Employes', cible._ligne, complete); else ajouterLignes_('Employes', [complete]);
    return getDonneesInitiales_();
  });
}

/** Retire un compagnon (il est désactivé : ses ventes et préparations passées restent dans l'historique). */
function retirerCompagnon_(employe, nom) {
  return avecVerrou_(() => {
    verifierEmploye_(employe);
    if (cleClient_(nom) === cleClient_(employe)) throw new Error('Vous ne pouvez pas vous retirer vous-même.');
    const tous = lire_('Employes');
    const c = tous.find(x => cleClient_(x.nom) === cleClient_(nom) && estActif_(x.actif));
    if (!c) throw new Error('Compagnon introuvable : ' + nom);
    if (tous.filter(x => estActif_(x.actif)).length <= 1) throw new Error('Il faut garder au moins un compagnon actif.');
    feuille_('Employes').getRange(c._ligne, TABLES.Employes.indexOf('actif') + 1).setValue(false);
    return getDonneesInitiales_();
  });
}

/** p = { employe, taux_pct } — règle la part du bénéfice versée en prime (partagée à parts égales). */
function modifierTauxPrime_(p) {
  return avecVerrou_(() => {
    verifierEmploye_(p.employe);
    const t = nombre_(p.taux_pct);
    if (String(p.taux_pct === undefined ? '' : p.taux_pct).trim() === '' || t < 0 || t > 100) {
      throw new Error('La part des ventes doit être comprise entre 0 et 100 %.');
    }
    setParam_('taux_prime', Math.round(t) / 100);
    return getDonneesInitiales_();
  });
}

/** p = { employe, loyer, taxe_pct, citoyennete|null } — règle le loyer hebdo, la taxe et la citoyenneté de tous les compagnons actifs. */
function modifierParametresFinanciers_(p) {
  return avecVerrou_(() => {
    verifierEmploye_(p.employe);
    const loyer = nombre_(p.loyer), taxe = nombre_(p.taxe_pct);
    if (loyer < 0) throw new Error('Le loyer ne peut pas être négatif.');
    if (taxe < 0 || taxe > 100) throw new Error('La taxe doit être comprise entre 0 et 100 %.');
    setParam_('loyer_hebdo', arrondi_(loyer));
    setParam_('taux_taxe', Math.round(taxe) / 100);
    if (p.citoyennete !== null && p.citoyennete !== undefined && p.citoyennete !== '') {
      const c = nombre_(p.citoyennete);
      if (c < 0) throw new Error('La citoyenneté ne peut pas être négative.');
      const sh = feuille_('Employes'), col = TABLES.Employes.indexOf('citoyennete') + 1;
      lire_('Employes').filter(x => estActif_(x.actif)).forEach(x => sh.getRange(x._ligne, col).setValue(arrondi_(c)));
    }
    return getDonneesInitiales_();
  });
}

// ============================================================
//  MISSIONS & CONTRATS
// ============================================================
/** m = { employe, id?, categorie, titre, assigne, statut, note } — crée (sans id) ou modifie une mission */
function enregistrerMission_(m) {
  return avecVerrou_(() => {
    verifierEmploye_(m.employe);
    const titre = String(m.titre || '').trim();
    if (!titre) throw new Error('Décrivez la mission.');
    const statut = m.statut || 'À faire';
    if (STATUTS_MISSION.indexOf(statut) < 0) throw new Error('Statut de mission invalide.');
    const fiche = { id: m.id || nouvelId_(), categorie: String(m.categorie || 'Divers').trim(), titre,
      assigne: String(m.assigne || '').trim(), statut, note: String(m.note || '').trim() };
    const existante = m.id ? lire_('Missions').find(x => String(x.id) === String(m.id)) : null;
    if (m.id && !existante) throw new Error('Mission introuvable.');
    if (existante) ecrireLigne_('Missions', existante._ligne, fiche); else ajouterLignes_('Missions', [fiche]);
    return getDonneesInitiales_();
  });
}

/** c = { employe, id?, type, nom, demande, prix, statut, date, note } — crée ou modifie un contrat */
function enregistrerContrat_(c) {
  return avecVerrou_(() => {
    verifierEmploye_(c.employe);
    const nom = String(c.nom || '').trim();
    if (!nom) throw new Error('Indiquez avec qui est passé le contrat.');
    const type = c.type === 'Fournisseur' ? 'Fournisseur' : 'Vente';
    const statut = c.statut || 'En attente';
    if (STATUTS_CONTRAT.indexOf(statut) < 0) throw new Error('Statut de contrat invalide.');
    const fiche = { id: c.id || nouvelId_(), type, nom, demande: String(c.demande || '').trim(),
      prix: String(c.prix || '').trim(), statut, date: String(c.date || '').trim(), note: String(c.note || '').trim() };
    const existant = c.id ? lire_('Contrats').find(x => String(x.id) === String(c.id)) : null;
    if (c.id && !existant) throw new Error('Contrat introuvable.');
    if (existant) ecrireLigne_('Contrats', existant._ligne, fiche); else ajouterLignes_('Contrats', [fiche]);
    return getDonneesInitiales_();
  });
}

/** Supprime une mission ou un contrat (table = 'Missions' | 'Contrats'). */
function supprimerElement_(table, id, employe) {
  return avecVerrou_(() => {
    verifierEmploye_(employe);
    if (['Missions', 'Contrats'].indexOf(table) < 0) throw new Error('Suppression non autorisée.');
    const el = lire_(table).find(x => String(x.id) === String(id));
    if (!el) throw new Error('Élément introuvable.');
    feuille_(table).deleteRow(el._ligne);
    return getDonneesInitiales_();
  });
}

// ============================================================
//  STATISTIQUES
// ============================================================
function getStatistiques_() {
  const courante = semaineCourante_();
  const mvts = lire_('Mouvements');
  const initiale = nombre_(getParam_('tresorerie_initiale'));

  const ajCoffre = lire_('Coffre');
  const ajust = n => ajCoffre.filter(a => nombre_(a.semaine) === n).reduce((s, a) => s + nombre_(a.ecart), 0);
  let coffre = initiale;
  const semaines = lire_('Semaines').map(w => {
    coffre += nombre_(w.solde) + ajust(nombre_(w.semaine));
    return { semaine: nombre_(w.semaine), periode: w.periode, ventes: nombre_(w.ventes), brut: nombre_(w.brut), solde: nombre_(w.solde), coffre: arrondi_(coffre), provisoire: false };
  });
  const enCours = calculerSemaine_(courante);
  semaines.push({ semaine: courante, periode: enCours.periode, ventes: enCours.ventes, brut: enCours.brut, solde: enCours.solde, coffre: enCours.tresorerie_apres_cloture, provisoire: true });

  const agreger = filtre => {
    const produits = {}, vendeurs = {}, clients = {}, fabrication = {};
    let ca = 0;
    const ventes = new Set();
    mvts.filter(filtre).forEach(m => {
      if (m.type === 'VENTE' || m.type === 'ANNUL_VENTE') {
        const q = -nombre_(m.quantite), v = nombre_(m.montant);
        ca += v;
        if (m.type === 'VENTE') ventes.add(m.id);
        if (m.produit) {
          const p = produits[m.produit] = produits[m.produit] || { nom: m.produit, quantite: 0, ca: 0 };
          p.quantite += q; p.ca += v;
        }
        const e = vendeurs[m.employe] = vendeurs[m.employe] || { nom: m.employe, ca: 0, ventes: new Set() };
        e.ca += v; if (m.type === 'VENTE') e.ventes.add(m.id);
        if (m.tiers) {
          const k = cleClient_(m.tiers);
          const c = clients[k] = clients[k] || { nom: m.tiers, ca: 0 };
          c.ca += v;
        }
      } else if (m.type === 'FABRICATION' || m.type === 'ANNUL_FABRICATION') {
        fabrication[m.employe] = (fabrication[m.employe] || 0) + nombre_(m.quantite);
      }
    });
    const trier = (o, cle) => Object.keys(o).map(k => o[k]).filter(x => x[cle] > 0).sort((a, b) => b[cle] - a[cle]);
    return {
      ca: arrondi_(ca), nb_ventes: ventes.size,
      produits: trier(produits, 'ca').slice(0, 10).map(p => ({ nom: p.nom, quantite: p.quantite, ca: arrondi_(p.ca) })),
      vendeurs: trier(vendeurs, 'ca').map(e => ({ nom: e.nom, ca: arrondi_(e.ca), ventes: e.ventes.size, fabrique: fabrication[e.nom] || 0 })),
      clients: trier(clients, 'ca').slice(0, 10).map(c => ({ nom: c.nom, ca: arrondi_(c.ca) })),
      fabrication: Object.keys(fabrication).map(k => ({ nom: k, quantite: fabrication[k] })).filter(x => x.quantite > 0).sort((a, b) => b.quantite - a.quantite)
    };
  };

  return {
    semaines,
    semaine: agreger(m => nombre_(m.semaine) === courante),
    tout: agreger(() => true)
  };
}

function getJournal_(limite) {
  const mvts = lire_('Mouvements').map(m => Object.assign(nettoyer_(m), { ligne: m._ligne }));
  return mvts.slice(-(limite || 30)).reverse();
}

function getHistorique_() {
  return lire_('Semaines').map(nettoyer_).reverse();
}

function nettoyer_(o) {
  const r = {};
  Object.keys(o).forEach(k => {
    if (k === '_ligne') return;
    r[k] = o[k] instanceof Date ? Utilities.formatDate(o[k], Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') : o[k];
  });
  return r;
}

// ============================================================
//  API — ÉCRITURES
// ============================================================

/** commande = { employe, tiers, lignes: [{ produit, quantite, prix_unitaire }] } */
function enregistrerVente_(commande) {
  return avecVerrou_(() => {
    verifierEmploye_(commande.employe);
    const lignes = (commande.lignes || []).filter(l => l.produit && nombre_(l.quantite) > 0);
    if (!lignes.length) throw new Error('La commande est vide.');

    const variations = {};
    lignes.forEach(l => variations[l.produit] = (variations[l.produit] || 0) - nombre_(l.quantite));
    modifierStocks_(variations, false);

    const semaine = semaineCourante_();
    const date = new Date();
    const ref = nouvelId_();
    ajouterLignes_('Mouvements', lignes.map(l => ({
      id: ref, date, semaine, type: 'VENTE', produit: l.produit,
      quantite: -nombre_(l.quantite), prix_unitaire: nombre_(l.prix_unitaire),
      montant: arrondi_(nombre_(l.quantite) * nombre_(l.prix_unitaire)),
      employe: commande.employe, tiers: commande.tiers || '', note: commande.note || ''
    })));
    // Remise ou supplément sur le total (ajustement de la vente) : ligne sans produit, même référence
    const ajust = arrondi_(nombre_(commande.ajustement));
    if (ajust) {
      const somme = lignes.reduce((s, l) => s + nombre_(l.quantite) * nombre_(l.prix_unitaire), 0);
      if (somme + ajust < 0) throw new Error('Le montant encaissé ne peut pas être négatif.');
      const note = String(commande.note || '').trim();
      ajouterLignes_('Mouvements', [{ id: ref, date, semaine, type: 'VENTE', produit: '', quantite: 0, prix_unitaire: 0, montant: ajust,
        employe: commande.employe, tiers: commande.tiers || '', note: (ajust < 0 ? 'Remise' : 'Supplément') + (note ? ' — ' + note : '') }]);
    }
    const donnees = getDonneesInitiales_();
    donnees.derniere_vente = { id: ref, date: Utilities.formatDate(date, Session.getScriptTimeZone(), 'dd/MM/yyyy à HH:mm') };
    return donnees;
  });
}

/** achat = { employe, type: 'ACHAT'|'RACHAT', tiers, lignes: [{ produit, quantite, prix_unitaire }] } */
function enregistrerAchat_(achat) {
  return avecVerrou_(() => {
    verifierEmploye_(achat.employe);
    const type = achat.type === 'RACHAT' ? 'RACHAT' : 'ACHAT';
    const lignes = (achat.lignes || []).filter(l => l.produit && nombre_(l.quantite) > 0);
    if (!lignes.length) throw new Error("L'achat est vide.");

    const variations = {};
    lignes.forEach(l => variations[l.produit] = (variations[l.produit] || 0) + nombre_(l.quantite));
    modifierStocks_(variations, true);

    const semaine = semaineCourante_();
    const date = new Date();
    const ref = nouvelId_();
    ajouterLignes_('Mouvements', lignes.map(l => ({
      id: ref, date, semaine, type, produit: l.produit,
      quantite: nombre_(l.quantite), prix_unitaire: nombre_(l.prix_unitaire),
      montant: arrondi_(nombre_(l.quantite) * nombre_(l.prix_unitaire)),
      employe: achat.employe, tiers: achat.tiers || '', note: achat.note || ''
    })));
    return getDonneesInitiales_();
  });
}

/** fab = { employe, recette, quantite } — consomme les ingrédients de la recette choisie */
function fabriquer_(fab) {
  return avecVerrou_(() => {
    verifierEmploye_(fab.employe);
    const qte = Math.floor(nombre_(fab.quantite));
    if (qte <= 0) throw new Error('Quantité invalide.');
    const lignesRecette = lire_('Recettes').filter(r => r.recette === fab.recette);
    if (!lignesRecette.length) throw new Error('Recette introuvable : « ' + fab.recette + ' ».');
    const produit = lignesRecette[0].produit;

    const variations = {};
    lignesRecette.forEach(r => variations[r.ingredient] = (variations[r.ingredient] || 0) - nombre_(r.quantite) * qte);
    variations[produit] = (variations[produit] || 0) + qte;
    modifierStocks_(variations, false);

    const semaine = semaineCourante_();
    const date = new Date();
    const ref = nouvelId_();
    const lignes = lignesRecette.map(r => ({
      id: ref, date, semaine, type: 'CONSOMMATION', produit: r.ingredient,
      quantite: -nombre_(r.quantite) * qte, prix_unitaire: 0, montant: 0,
      employe: fab.employe, tiers: '', note: 'Pour ' + qte + ' × ' + produit
    }));
    lignes.push({
      id: ref, date, semaine, type: 'FABRICATION', produit,
      quantite: qte, prix_unitaire: 0, montant: 0, employe: fab.employe, tiers: '',
      note: fab.recette !== produit ? 'Recette ' + fab.recette.replace(produit, '').trim() : ''
    });
    ajouterLignes_('Mouvements', lignes);
    return getDonneesInitiales_();
  });
}

/** inv = { employe, produit, stock_reel, note } — corrige le stock après un inventaire */
function ajusterStock_(inv) {
  return avecVerrou_(() => {
    verifierEmploye_(inv.employe);
    const p = lire_('Produits').find(x => x.nom === inv.produit);
    if (!p) throw new Error('Produit inconnu : ' + inv.produit);
    const reel = nombre_(inv.stock_reel);
    if (reel < 0) throw new Error('Le stock réel ne peut pas être négatif.');
    const ecart = arrondi_(reel - nombre_(p.stock));
    if (ecart === 0) return getDonneesInitiales_();
    modifierStocks_({ [inv.produit]: ecart }, false);
    ajouterLignes_('Mouvements', [{
      id: nouvelId_(), date: new Date(), semaine: semaineCourante_(),
      type: ecart > 0 ? 'AJUSTEMENT+' : 'AJUSTEMENT-', produit: inv.produit,
      quantite: ecart, prix_unitaire: 0, montant: 0, employe: inv.employe,
      tiers: '', note: inv.note || 'Inventaire'
    }]);
    return getDonneesInitiales_();
  });
}

/**
 * inv = { employe, lignes: [{ produit, stock_reel }], note }
 * Inventaire de plusieurs produits d'un coup (lecture d'une capture d'écran) : un seul verrou,
 * un mouvement AJUSTEMENT par produit dont le stock change.
 */
function ajusterStocks_(inv) {
  return avecVerrou_(() => {
    verifierEmploye_(inv.employe);
    const lignes = Array.isArray(inv.lignes) ? inv.lignes : [];
    if (!lignes.length) throw new Error('Aucune ligne à enregistrer.');
    if (lignes.length > 400) throw new Error('Trop de lignes en une fois (400 au maximum).');
    const produits = lire_('Produits');
    const note = String(inv.note || 'Inventaire depuis une capture').trim().slice(0, 120);
    const variations = {}, mouvements = [], vus = {};
    lignes.forEach(l => {
      const nom = String(l && l.produit || '');
      const p = produits.find(x => x.nom === nom);
      if (!p) throw new Error('Produit inconnu : ' + nom);
      if (vus[nom]) throw new Error('Produit en double : ' + nom);
      vus[nom] = true;
      const reel = nombre_(l.stock_reel);
      if (!isFinite(reel) || reel < 0) throw new Error('Stock invalide pour « ' + nom + ' ».');
      const ecart = arrondi_(reel - nombre_(p.stock));
      if (ecart === 0) return;
      variations[nom] = ecart;
      mouvements.push({
        id: nouvelId_(), date: new Date(), semaine: semaineCourante_(),
        type: ecart > 0 ? 'AJUSTEMENT+' : 'AJUSTEMENT-', produit: nom,
        quantite: ecart, prix_unitaire: 0, montant: 0, employe: inv.employe, tiers: '', note
      });
    });
    if (mouvements.length) {
      modifierStocks_(variations, false);
      ajouterLignes_('Mouvements', mouvements);
    }
    return getDonneesInitiales_();
  });
}

const DEMANDES = ['Suffisant', 'Manque', 'Circonstance'];

/** modif = { employe, produit, champ: 'prix_vente'|'prix_rachat'|'demande', valeur } — modification depuis la Réserve */
function modifierPrix_(modif) {
  return avecVerrou_(() => {
    verifierEmploye_(modif.employe);
    if (['prix_vente', 'prix_rachat', 'demande'].indexOf(modif.champ) < 0) throw new Error('Champ inconnu.');
    let valeur;
    if (modif.champ === 'demande') {
      valeur = String(modif.valeur || '').trim();
      if (DEMANDES.indexOf(valeur) < 0) throw new Error('Demande invalide : choisissez ' + DEMANDES.join(', ') + '.');
    } else {
      valeur = arrondi_(nombre_(modif.valeur));
      if (valeur < 0 || String(modif.valeur).trim() === '') throw new Error('Le prix doit être un nombre positif ou nul.');
    }
    const p = lire_('Produits').find(x => x.nom === modif.produit);
    if (!p) throw new Error('Produit inconnu : ' + modif.produit);
    feuille_('Produits').getRange(p._ligne, TABLES.Produits.indexOf(modif.champ) + 1).setValue(valeur);
    return getDonneesInitiales_();
  });
}

/** dep = { employe, libelle, montant } — achats divers, vol, matériel… (loyer et citoyenneté sont automatiques) */
function ajouterDepense_(dep) {
  return avecVerrou_(() => {
    verifierEmploye_(dep.employe);
    const montant = nombre_(dep.montant);
    if (!dep.libelle || montant <= 0) throw new Error('Libellé et montant positif obligatoires.');
    ajouterLignes_('Depenses', [{
      id: nouvelId_(), date: new Date(), semaine: semaineCourante_(),
      libelle: dep.libelle, montant, employe: dep.employe
    }]);
    return getDonneesInitiales_();
  });
}

/** Annule toutes les lignes d'une opération (même id) en recréditant / redébitant le stock. */
function annulerOperation_(ref, employe) {
  return avecVerrou_(() => {
    verifierEmploye_(employe);
    const tous = lire_('Mouvements');
    const mvts = tous.filter(m => String(m.id) === String(ref));
    if (!mvts.length) throw new Error('Opération introuvable.');
    if (mvts.some(m => String(m.type).indexOf('ANNUL') === 0)) throw new Error('Cette ligne est déjà une annulation.');
    if (nombre_(mvts[0].semaine) !== semaineCourante_()) throw new Error('Impossible d\'annuler une opération d\'une semaine clôturée.');
    if (tous.some(m => m.note === 'Annulation de ' + ref)) throw new Error('Opération déjà annulée.');

    const variations = {};
    mvts.filter(m => m.produit).forEach(m => variations[m.produit] = (variations[m.produit] || 0) - nombre_(m.quantite));
    modifierStocks_(variations, false);
    ajouterLignes_('Mouvements', mvts.map(m => ({
      id: nouvelId_(), date: new Date(), semaine: m.semaine, type: 'ANNUL_' + m.type,
      produit: m.produit, quantite: -nombre_(m.quantite), prix_unitaire: m.prix_unitaire,
      montant: -nombre_(m.montant), employe: m.employe || employe, tiers: m.tiers, note: 'Annulation de ' + ref
    })));
    return getDonneesInitiales_();
  });
}

/** p = { employe, ligne, id, quantite, prix_unitaire, montant, par, tiers, note } — corrige une ligne de vente / achat / rachat. */
function modifierMouvement_(p) {
  return avecVerrou_(() => {
    verifierEmploye_(p.employe);
    const tous = lire_('Mouvements');
    const m = tous.find(x => x._ligne === Number(p.ligne));
    if (!m || String(m.id) !== String(p.id)) throw new Error('Mouvement introuvable : le registre a changé, rechargez la page.');
    if (['VENTE', 'ACHAT', 'RACHAT'].indexOf(m.type) < 0) throw new Error('Ce mouvement ne se modifie pas : annulez-le puis refaites l\'opération.');
    if (nombre_(m.semaine) !== semaineCourante_()) throw new Error('Impossible de modifier une opération d\'une semaine clôturée.');
    if (tous.some(x => String(x.note) === 'Annulation de ' + m.id)) throw new Error('Cette opération a déjà été annulée.');
    const par = String(p.par || m.employe || '').trim();
    if (par !== m.employe) verifierEmploye_(par);

    const fiche = Object.assign({}, m);
    delete fiche._ligne;
    if (m.produit) {
      const q = Math.abs(nombre_(p.quantite)), pu = nombre_(p.prix_unitaire);
      if (!(q > 0)) throw new Error('La quantité doit être positive.');
      if (pu < 0) throw new Error('Le prix ne peut pas être négatif.');
      const nouvelle = m.type === 'VENTE' ? -q : q;
      const delta = nouvelle - nombre_(m.quantite);
      if (delta && lire_('Produits').some(x => x.nom === m.produit)) {
        const v = {}; v[m.produit] = delta;
        modifierStocks_(v, m.type !== 'VENTE');
      }
      fiche.quantite = nouvelle;
      fiche.prix_unitaire = pu;
      fiche.montant = arrondi_(q * pu);
    } else {
      const montant = nombre_(p.montant);
      if (montant < 0) throw new Error('Le montant ne peut pas être négatif.');
      fiche.montant = arrondi_(montant);
    }
    fiche.employe = par;
    fiche.tiers = String(p.tiers || '').trim();
    fiche.note = String(p.note || '').trim();
    ecrireLigne_('Mouvements', m._ligne, fiche);

    // Le vendeur et le client valent pour toute l'opération (toutes ses lignes)
    tous.filter(x => String(x.id) === String(m.id) && x._ligne !== m._ligne && (x.employe !== par || String(x.tiers || '') !== fiche.tiers))
      .forEach(x => { const f = Object.assign({}, x); delete f._ligne; f.employe = par; f.tiers = fiche.tiers; ecrireLigne_('Mouvements', x._ligne, f); });
    return getDonneesInitiales_();
  });
}

// ============================================================
//  TRÉSORERIE
//  brut      = ventes − achats − dépenses diverses
//  charges   = loyer + citoyenneté de chaque employé actif (automatiques)
//  vendeurs  : salaire = salaire de base + taux_prime (50 %) de SES ventes de la semaine
//  Mereva    : salaire = tout ce qui reste (brut − charges − salaires des vendeurs − taxe), si positif
//  (la propriétaire est le paramètre « proprietaire » ; le solde de la semaine est donc 0, ou négatif en cas de perte)
// ============================================================
function semaineCourante_() {
  return nombre_(getParam_('semaine_courante')) || 1;
}

function calculerSemaine_(semaine) {
  const mvts = lire_('Mouvements').filter(m => nombre_(m.semaine) === semaine);
  const deps = lire_('Depenses').filter(d => nombre_(d.semaine) === semaine);
  const employes = lire_('Employes').filter(e => estActif_(e.actif));
  const taux = nombre_(getParam_('taux_taxe'));
  const tauxPrime = nombre_(getParam_('taux_prime'));
  const loyer = nombre_(getParam_('loyer_hebdo'));

  const somme = (types) => mvts
    .filter(m => types.some(t => m.type === t || m.type === 'ANNUL_' + t))
    .reduce((s, m) => s + nombre_(m.montant), 0);

  const ventes = somme(['VENTE']);
  const achats = somme(['ACHAT', 'RACHAT']);
  const depenses = deps.reduce((s, d) => s + nombre_(d.montant), 0);
  const brut = ventes - achats - depenses;

  const chargesListe = [{ libelle: 'Loyer', montant: loyer }];
  employes.filter(e => nombre_(e.citoyennete) > 0)
    .forEach(e => chargesListe.push({ libelle: 'Citoyenneté — ' + e.nom, montant: nombre_(e.citoyennete) }));
  const charges = chargesListe.reduce((s, c) => s + c.montant, 0);

  const proprio = sansAccents_(String(getParam_('proprietaire') || 'Mereva'));
  const estProprio = e => sansAccents_(e.nom) === proprio;
  const parEmploye = employes.map(e => {
    const sesVentes = mvts.filter(m => m.employe === e.nom && (m.type === 'VENTE' || m.type === 'ANNUL_VENTE'));
    const ca = sesVentes.reduce((s, m) => s + nombre_(m.montant), 0);
    const nbOps = new Set(sesVentes.filter(m => m.type === 'VENTE').map(m => m.id)).size;
    const fabrique = mvts.filter(m => m.employe === e.nom && (m.type === 'FABRICATION' || m.type === 'ANNUL_FABRICATION'))
      .reduce((s, m) => s + nombre_(m.quantite), 0);
    // vendeur : sa part de ses propres ventes (arrondie à l'unité inférieure) ; la propriétaire : calculée plus bas
    const part = estProprio(e) ? 0 : Math.floor(Math.max(0, ca) * tauxPrime);
    return {
      nom: e.nom, role: e.role, ventes: arrondi_(ca), nb_ventes: nbOps, potions_fabriquees: fabrique, proprietaire: estProprio(e),
      base: nombre_(e.salaire_base), prime: part, salaire: arrondi_(nombre_(e.salaire_base) + part)
    };
  });
  const prime = arrondi_(parEmploye.reduce((s, e) => s + e.prime, 0));   // total des parts des vendeurs
  const avantProprio = arrondi_(brut - charges - parEmploye.reduce((s, e) => s + e.salaire, 0));
  const taxe = arrondi_(Math.max(0, avantProprio) * taux);
  const reste = arrondi_(Math.max(0, avantProprio - taxe));
  parEmploye.filter(e => e.proprietaire).forEach((e, i) => { if (i === 0) { e.prime = reste; e.salaire = arrondi_(e.base + reste); } });
  const salaires = arrondi_(parEmploye.reduce((s, e) => s + e.salaire, 0));
  const benefice = arrondi_(brut - charges - salaires);
  const solde = arrondi_(benefice - taxe);

  const anciennes = lire_('Semaines').reduce((s, w) => s + nombre_(w.solde), 0);
  const ajustements = lire_('Coffre');
  const ajustAvant = ajustements.filter(a => nombre_(a.semaine) < semaine).reduce((s, a) => s + nombre_(a.ecart), 0);
  const ajustSemaine = ajustements.filter(a => nombre_(a.semaine) === semaine).reduce((s, a) => s + nombre_(a.ecart), 0);
  const avant = arrondi_(nombre_(getParam_('tresorerie_initiale')) + anciennes + ajustAvant);

  return {
    semaine, periode: periodeSemaine_(),
    ventes: arrondi_(ventes), achats: arrondi_(achats), depenses: arrondi_(depenses), brut: arrondi_(brut),
    charges_fixes: arrondi_(charges), liste_charges: chargesListe,
    prime, taux_prime: tauxPrime, salaires, benefice, taxe, taux_taxe: taux, solde,
    tresorerie_avant_semaine: avant, ajustements_coffre: arrondi_(ajustSemaine),
    // Coffre réel : les charges fixes, salaires et taxe ne sortent qu'à la clôture
    tresorerie: arrondi_(avant + ajustSemaine + brut),
    a_payer_cloture: arrondi_(charges + salaires + taxe),
    tresorerie_apres_cloture: arrondi_(avant + ajustSemaine + solde),
    objectif_brut: nombre_(getParam_('objectif_brut')),
    employes: parEmploye,
    liste_depenses: deps.map(nettoyer_)
  };
}

/** Fige le bilan de la semaine dans « Semaines » et passe à la suivante. */
function cloturerSemaine_(employe) {
  return avecVerrou_(() => {
    verifierEmploye_(employe);
    const s = semaineCourante_();
    if (lire_('Semaines').some(w => nombre_(w.semaine) === s)) throw new Error('La semaine ' + s + ' est déjà clôturée.');
    const b = calculerSemaine_(s);
    ajouterLignes_('Semaines', [{
      semaine: s, periode: b.periode, cloturee_le: new Date(), ventes: b.ventes, achats: b.achats,
      depenses: b.depenses, charges_fixes: b.charges_fixes, brut: b.brut, prime: b.prime,
      salaires: b.salaires, benefice: b.benefice, taxe: b.taxe, solde: b.solde,
      loyer: arrondi_(b.liste_charges.filter(c => c.libelle === 'Loyer').reduce((s, c) => s + nombre_(c.montant), 0)),
      detail_salaires: b.employes.map(e => e.nom + ' : ' + e.salaire).join(' | ')
    }]);
    setParam_('semaine_courante', s + 1);
    const debut = lireDate_(getParam_('debut_semaine'));
    if (debut) setParam_('debut_semaine', new Date(debut.getFullYear(), debut.getMonth(), debut.getDate() + 7));
    return getDonneesInitiales_();
  });
}

// ============================================================
//  NOM DE LA BOUTIQUE
// ============================================================
/** Change le nom affiché en haut de l'application (paramètre « nom_boutique »). */
function modifierNomBoutique_(employe, nom) {
  return avecVerrou_(() => {
    verifierEmploye_(employe);
    const propre = String(nom || '').trim();
    if (!propre) throw new Error('Le nom de la boutique ne peut pas être vide.');
    if (propre.length > 60) throw new Error('Le nom de la boutique est trop long (60 caractères maximum).');
    setParam_('nom_boutique', propre);
    return getDonneesInitiales_();
  });
}

// ============================================================
//  DÉTAIL D'UNE SEMAINE (onglet Statistiques)
// ============================================================
/** Toutes les ventes d'une semaine, regroupées par jour, avec vendeur, client et produits. */
function getDetailSemaine_(semaine) {
  const n = nombre_(semaine) || semaineCourante_();
  const tz = Session.getScriptTimeZone();
  const lireD = d => d instanceof Date ? d : lireDate_(d);
  const mvts = lire_('Mouvements').filter(m => nombre_(m.semaine) === n);

  const annulees = {};
  mvts.forEach(m => {
    const t = String(m.note || '').match(/^Annulation de (.+)$/);
    if (t) annulees[t[1].trim()] = true;
  });

  // Ventes (une ligne par produit dans Mouvements, regroupées par numéro d'opération)
  const operations = [], ventes = {};
  mvts.filter(m => m.type === 'VENTE').forEach(m => {
    const id = String(m.id);
    let v = ventes[id];
    if (!v) {
      v = ventes[id] = { type: 'vente', id, date: lireD(m.date), employe: m.employe || '', client: m.tiers || '', lignes: [], total: 0, annulee: !!annulees[id] };
      operations.push(v);
    }
    v.lignes.push({ produit: m.produit, quantite: Math.abs(nombre_(m.quantite)), montant: arrondi_(nombre_(m.montant)) });
    v.total = arrondi_(v.total + nombre_(m.montant));
  });

  // Dépenses diverses saisies par les salariés
  const achats = {};
  mvts.filter(m => m.type === 'ACHAT' || m.type === 'RACHAT').forEach(m => {
    const id = String(m.id);
    let a = achats[id];
    if (!a) {
      a = achats[id] = { type: 'achat', sous_type: m.type, id, date: lireD(m.date), employe: m.employe || '', client: m.tiers || '', lignes: [], total: 0, annulee: !!annulees[id] };
      operations.push(a);
    }
    a.lignes.push({ produit: m.produit, quantite: Math.abs(nombre_(m.quantite)), montant: arrondi_(Math.abs(nombre_(m.montant))) });
    a.total = arrondi_(a.total + Math.abs(nombre_(m.montant)));
  });
  lire_('Depenses').filter(d => nombre_(d.semaine) === n).forEach(d => operations.push({
    type: 'depense', id: String(d.id), date: lireD(d.date), employe: d.employe || '',
    libelle: String(d.libelle || ''), total: arrondi_(nombre_(d.montant))
  }));

  const jours = {};
  operations
    .sort((a, b) => (a.date ? a.date.getTime() : 0) - (b.date ? b.date.getTime() : 0))
    .forEach(o => {
      const cle = o.date ? Utilities.formatDate(o.date, tz, 'yyyy-MM-dd') : '0000';
      const j = jours[cle] = jours[cle] || { cle, libelle: o.date ? libelleJour_(o.date, tz) : 'Date inconnue', operations: [] };
      j.operations.push({
        type: o.type, id: o.id, employe: o.employe, client: o.client || '', lignes: o.lignes || [],
        libelle: o.libelle || '', total: o.total, annulee: !!o.annulee, sous_type: o.sous_type || ''
      });
    });
  return { semaine: n, jours: Object.keys(jours).sort().map(k => jours[k]), bilan: bilanSemaine_(n) };
}

/** Bilan financier d'une semaine : chiffres figés si elle est clôturée, calcul en direct sinon. */
function bilanSemaine_(n) {
  const close = lire_('Semaines').find(w => nombre_(w.semaine) === n);
  if (!close) {
    const b = calculerSemaine_(n);
    const loyer = b.liste_charges.filter(c => c.libelle === 'Loyer').reduce((s, c) => s + nombre_(c.montant), 0);
    return {
      provisoire: true, periode: b.periode, ventes: b.ventes, achats: b.achats, depenses: b.depenses,
      loyer: arrondi_(loyer),
      citoyennete: b.liste_charges.filter(c => c.libelle !== 'Loyer')
        .map(c => ({ nom: String(c.libelle).replace(/^Citoyennet[ée]\s*[-–—:]\s*/, ''), montant: arrondi_(nombre_(c.montant)) })),
      salaires: b.employes.map(e => ({ nom: e.nom, base: e.base, prime: e.prime, total: e.salaire })),
      total_salaires: b.salaires, prime: b.prime, taux_taxe: b.taux_taxe,
      benefice: b.benefice, taxe: b.taxe, solde: b.solde
    };
  }
  const tz = Session.getScriptTimeZone();
  const charges = nombre_(close.charges_fixes);
  const loyer = Math.min(charges, nombre_(getParam_('loyer_hebdo')));
  const benefice = nombre_(close.benefice), taxe = nombre_(close.taxe);
  const salaires = String(close.detail_salaires || '').split('|')
    .map(s => s.split(':')).filter(p => p.length >= 2 && p[0].trim())
    .map(p => ({ nom: p[0].trim(), total: nombre_(p.slice(1).join(':').trim()) }));
  return {
    provisoire: false,
    periode: close.periode instanceof Date ? Utilities.formatDate(close.periode, tz, 'dd/MM/yyyy') : String(close.periode || ''),
    ventes: nombre_(close.ventes), achats: nombre_(close.achats), depenses: nombre_(close.depenses),
    loyer: arrondi_(loyer),
    citoyennete: charges - loyer > 0 ? [{ nom: '', montant: arrondi_(charges - loyer) }] : [],
    salaires, total_salaires: nombre_(close.salaires), prime: nombre_(close.prime),
    taux_taxe: benefice > 0 ? taxe / benefice : nombre_(getParam_('taux_taxe')),
    benefice, taxe, solde: nombre_(close.solde)
  };
}

function libelleJour_(d, tz) {
  const noms = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  return noms[Number(Utilities.formatDate(d, tz, 'u')) % 7] + ' ' + Utilities.formatDate(d, tz, 'dd/MM');
}

// ============================================================
//  RÉSERVE : ajouter / modifier / retirer un produit (+ recette)
// ============================================================

/**
 * Ajoute un produit ou modifie une fiche existante.
 * d = { employe, ancien_nom, nom, icone, categorie, famille, prix_vente, prix_rachat,
 *       seuil_alerte, rachete, recette: [{ ingredient, quantite }], recette_nom }
 * Le stock n'est pas touché ici : il se corrige depuis le tableau (mouvement d'inventaire).
 */
function enregistrerProduit_(d) {
  return avecVerrou_(() => {
    verifierEmploye_(d.employe);
    const cle = s => String(s || '').trim().toLowerCase();
    const nom = String(d.nom || '').trim();
    if (!nom) throw new Error('Le nom du produit est obligatoire.');
    const ancienNom = String(d.ancien_nom || '').trim();
    const produits = lire_('Produits');
    let existant = ancienNom ? produits.find(p => p.nom === ancienNom) : null;
    if (ancienNom && !existant) throw new Error('Produit introuvable : ' + ancienNom);
    const homonyme = produits.find(p => cle(p.nom) === cle(nom) && p !== existant);
    if (homonyme) {
      if (estActif_(homonyme.actif) || existant) {
        throw new Error('Un produit nommé « ' + nom + ' » existe déjà' + (estActif_(homonyme.actif) ? '.' : ' (retiré de la réserve).'));
      }
      existant = homonyme; // produit retiré autrefois : on le réactive
    }
    const positif = (v, libelle) => {
      const n = arrondi_(nombre_(v));
      if (n < 0) throw new Error(libelle + ' : le nombre doit être positif ou nul.');
      return n;
    };

    // Recette (validée avant toute écriture)
    let lignesRecette = null;
    if (Array.isArray(d.recette)) {
      const actifs = {};
      produits.filter(p => estActif_(p.actif)).forEach(p => { actifs[p.nom] = true; });
      const vus = {};
      lignesRecette = d.recette
        .map(r => ({ ingredient: String(r.ingredient || '').trim(), quantite: nombre_(r.quantite) }))
        .filter(r => r.ingredient);
      lignesRecette.forEach(r => {
        if (!actifs[r.ingredient]) throw new Error('Ingrédient inconnu : ' + r.ingredient);
        if (cle(r.ingredient) === cle(nom) || (ancienNom && r.ingredient === ancienNom)) throw new Error('Un produit ne peut pas entrer dans sa propre recette.');
        if (!(r.quantite > 0)) throw new Error('Quantité invalide pour ' + r.ingredient + '.');
        if (vus[r.ingredient]) throw new Error(r.ingredient + ' apparaît deux fois dans la recette.');
        vus[r.ingredient] = true;
      });
    }

    const objet = {
      nom,
      icone: String(d.icone || '').trim(),
      categorie: String(d.categorie || '').trim() || 'Ingrédient',
      famille: String(d.famille || '').trim(),
      prix_vente: positif(d.prix_vente, 'Prix de vente'),
      prix_rachat: positif(d.prix_rachat, 'Prix d\'achat'),
      stock: existant ? existant.stock : 0,
      seuil_alerte: positif(d.seuil_alerte, 'Seuil d\'alerte'),
      demande: existant ? existant.demande : '',
      rachete: d.rachete ? 'Oui' : (existant && existant.rachete !== 'Oui' ? existant.rachete : 'Non'),
      actif: existant && estActif_(existant.actif) ? existant.actif : true,
      effets: String(d.effets || '').trim()
    };
    if (existant) ecrireLigne_('Produits', existant._ligne, objet);
    else ajouterLignes_('Produits', [objet]);

    const renomme = !!existant && existant.nom !== nom;
    if (renomme) renommerProduitPartout_(existant.nom, nom);

    if (lignesRecette) {
      const ancienneRecette = String(d.recette_nom || '').trim();
      const nomRecette = ancienneRecette ? (renomme && ancienneRecette === existant.nom ? nom : ancienneRecette) : nom;
      supprimerLignes_('Recettes', r => r.recette === nomRecette);
      ajouterLignes_('Recettes', lignesRecette.map(r => ({ recette: nomRecette, produit: nom, ingredient: r.ingredient, quantite: r.quantite })));
    }
    return getDonneesInitiales_();
  });
}

/** Retire un produit de la réserve (l'historique est conservé) et supprime ses recettes. */
function retirerProduit_(employe, nom) {
  return avecVerrou_(() => {
    verifierEmploye_(employe);
    const produits = lire_('Produits');
    const p = produits.find(x => x.nom === nom && estActif_(x.actif));
    if (!p) throw new Error('Produit introuvable : ' + nom);
    const actifs = {};
    produits.filter(x => estActif_(x.actif)).forEach(x => { actifs[x.nom] = true; });
    const utilisateurs = [];
    lire_('Recettes').forEach(r => {
      if (r.ingredient === nom && r.produit !== nom && actifs[r.produit] && utilisateurs.indexOf(r.produit) < 0) utilisateurs.push(r.produit);
    });
    if (utilisateurs.length) {
      throw new Error('« ' + nom + ' » sert encore dans : ' + utilisateurs.join(', ') + '. Retirez-le d\'abord de ces recettes.');
    }
    feuille_('Produits').getRange(p._ligne, TABLES.Produits.indexOf('actif') + 1).setValue(false);
    supprimerLignes_('Recettes', r => r.produit === nom);
    return getDonneesInitiales_();
  });
}

/** Supprime les lignes d'une table qui remplissent la condition (de bas en haut). */
function supprimerLignes_(table, condition) {
  const sh = feuille_(table);
  lire_(table).filter(condition).map(o => o._ligne).sort((a, b) => b - a).forEach(l => sh.deleteRow(l));
}

/** Après un renommage, met à jour les recettes et l'historique des mouvements. */
function renommerProduitPartout_(ancien, nouveau) {
  [['Recettes', ['recette', 'produit', 'ingredient']], ['Mouvements', ['produit']]].forEach(([table, colonnes]) => {
    const sh = feuille_(table);
    const n = sh.getLastRow();
    if (n < 2) return;
    colonnes.forEach(c => {
      const plage = sh.getRange(2, TABLES[table].indexOf(c) + 1, n - 1, 1);
      const valeurs = plage.getValues();
      let change = false;
      valeurs.forEach(v => { if (String(v[0]).trim() === ancien) { v[0] = nouveau; change = true; } });
      if (change) plage.setValues(valeurs);
    });
  });
}


/** Ajoute dans la feuille les colonnes récentes qui manqueraient (ex. « effets » des produits). */
const colonnesVerifiees_ = {};
function verifierColonnes_(sh, nom) {
  const entetes = TABLES[nom];
  if (!entetes || colonnesVerifiees_[nom]) return;
  colonnesVerifiees_[nom] = true;
  if (sh.getLastColumn() >= entetes.length) return;
  if (sh.getMaxColumns() < entetes.length) sh.insertColumnsAfter(sh.getMaxColumns(), entetes.length - sh.getMaxColumns());
  sh.getRange(1, 1, 1, entetes.length).setValues([entetes]);
}



// ============================================================
//  COMMANDES (remplacent les missions)
// ============================================================

/** Crée un onglet manquant dans la base, avec ses en-têtes. */
function creerFeuille_(nom) {
  const sh = db_().insertSheet(nom);
  const entetes = TABLES[nom];
  sh.getRange(1, 1, 1, entetes.length).setValues([entetes])
    .setFontWeight('bold').setBackground('#1d1a24').setFontColor('#d9cba3');
  sh.setFrozenRows(1);
  if (nom === 'Commandes') {
    // Dates et heures de livraison gardées en texte (pas de conversion de fuseau)
    ['livraison_date', 'livraison_heure', 'lignes'].forEach(c => sh.getRange(1, entetes.indexOf(c) + 1, sh.getMaxRows(), 1).setNumberFormat('@'));
  }
  return sh;
}

function lignesCommande_(lignes) {
  const actifs = {};
  lire_('Produits').filter(p => estActif_(p.actif)).forEach(p => { actifs[p.nom] = true; });
  const res = (lignes || [])
    .map(l => ({ produit: String(l.produit || '').trim(), quantite: Math.floor(nombre_(l.quantite)), prix: arrondi_(nombre_(l.prix)) }))
    .filter(l => l.produit);
  if (!res.length) throw new Error('Ajoutez au moins un produit à la commande.');
  res.forEach(l => {
    if (!actifs[l.produit]) throw new Error('Produit inconnu : ' + l.produit);
    if (!(l.quantite > 0)) throw new Error('Quantité invalide pour ' + l.produit + '.');
    if (l.prix < 0) throw new Error('Prix invalide pour ' + l.produit + '.');
  });
  return res;
}

/**
 * Crée ou modifie une commande en cours.
 * c = { employe, id?, client, lieu, lignes: [{ produit, quantite, prix }], remise_pct, livraison_date (AAAA-MM-JJ), livraison_heure (HH:MM), note }
 */
function enregistrerCommande_(c) {
  return avecVerrou_(() => {
    verifierEmploye_(c.employe);
    const client = String(c.client || '').trim();
    if (!client) throw new Error('Le nom du client est obligatoire.');
    const lignes = lignesCommande_(c.lignes);
    const remise = arrondi_(nombre_(c.remise_pct));
    if (remise < 0 || remise > 100) throw new Error('La réduction doit être comprise entre 0 et 100 %.');
    const date = String(c.livraison_date || '').trim();
    const heure = String(c.livraison_heure || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Indiquez la date de livraison.');
    if (heure && !/^\d{2}:\d{2}$/.test(heure)) throw new Error('Heure de livraison invalide.');
    const brut = lignes.reduce((s, l) => s + l.quantite * l.prix, 0);
    const objet = {
      client, lieu: String(c.lieu || '').trim(), lignes: JSON.stringify(lignes), remise_pct: remise,
      total: arrondi_(brut * (1 - remise / 100)), livraison_date: date, livraison_heure: heure, note: String(c.note || '').trim()
    };
    if (c.id) {
      const ex = lire_('Commandes').find(x => String(x.id) === String(c.id));
      if (!ex) throw new Error('Commande introuvable.');
      if (ex.statut !== 'En cours') throw new Error('Cette commande est déjà livrée et archivée.');
      ecrireLigne_('Commandes', ex._ligne, Object.assign({}, ex, objet));
    } else {
      ajouterLignes_('Commandes', [Object.assign({ id: nouvelId_(), statut: 'En cours', cree_le: new Date(), cree_par: c.employe }, objet)]);
    }
    return getDonneesInitiales_();
  });
}

/** Marque la commande livrée : enregistre la vente (stock + coffre) puis l'archive. */
function livrerCommande_(employe, id) {
  verifierEmploye_(employe);
  const cmd = lire_('Commandes').find(x => String(x.id) === String(id));
  if (!cmd) throw new Error('Commande introuvable.');
  if (cmd.statut !== 'En cours') throw new Error('Cette commande est déjà livrée et archivée.');
  const remise = nombre_(cmd.remise_pct);
  const lignes = JSON.parse(cmd.lignes || '[]');
  const vente = enregistrerVente_({
    employe, tiers: cmd.client,
    note: 'Commande livrée' + (cmd.lieu ? ' à ' + cmd.lieu : '') + (remise ? ' (−' + remise + ' %)' : ''),
    lignes: lignes.map(l => ({ produit: l.produit, quantite: l.quantite, prix_unitaire: arrondi_(nombre_(l.prix) * (1 - remise / 100)) }))
  });
  return avecVerrou_(() => {
    const c2 = lire_('Commandes').find(x => String(x.id) === String(id));
    if (c2) {
      ecrireLigne_('Commandes', c2._ligne, Object.assign({}, c2, {
        statut: 'Livrée', livree_le: new Date(), livree_par: employe,
        vente_ref: vente && vente.derniere_vente ? vente.derniere_vente.id : ''
      }));
    }
    return getDonneesInitiales_();
  });
}

/** Supprime une commande encore en cours (commande annulée par le client). */
function supprimerCommande_(employe, id) {
  return avecVerrou_(() => {
    verifierEmploye_(employe);
    const cmd = lire_('Commandes').find(x => String(x.id) === String(id));
    if (!cmd) throw new Error('Commande introuvable.');
    if (cmd.statut !== 'En cours') throw new Error('Une commande livrée reste dans les archives.');
    feuille_('Commandes').deleteRow(cmd._ligne);
    return getDonneesInitiales_();
  });
}

// ============================================================
// COMPTES, CONNEXION ET DROITS
// Chaque compagnon a un compte (nom + mot de passe) et un grade :
//   - Intendant : tout, plus les comptes et grades, charges & taxe,
//                 clôture de la semaine, annulation / correction des mouvements.
//   - Salarié   : tout le reste.
// La page « Nos comptes » est publique (sans connexion).
// Toutes les autres actions passent par appel(jeton, action, arguments).
// ============================================================
const GRADES = ['Intendant', 'Salarié'];
const INTENDANTS_PAR_DEFAUT = ['mereva'];
const DUREE_SESSION = 6 * 60 * 60; // 6 h sans activité (maximum du cache Apps Script)

function sansAccents_(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

/** Grade d'un compagnon : celui de la base, sinon Intendant pour Abzan et Sakéré, Salarié pour les autres. */
function gradeDe_(e) {
  const g = sansAccents_(e.grade);
  if (g === 'intendant') return 'Intendant';
  if (g === 'salarie') return 'Salarié';
  return INTENDANTS_PAR_DEFAUT.indexOf(sansAccents_(e.nom)) >= 0 ? 'Intendant' : 'Salarié';
}

/** Fiche compagnon envoyée au navigateur (jamais le mot de passe). */
function employePublic_(e) {
  const o = nettoyer_(e);
  delete o.mdp_hash;
  delete o.mdp_sel;
  o.grade = gradeDe_(e);
  o.a_mot_de_passe = !!e.mdp_hash;
  return o;
}

function hacher_(motDePasse, sel) {
  let h = String(sel) + '|' + String(motDePasse);
  for (let i = 0; i < 300; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h, Utilities.Charset.UTF_8));
  }
  return h;
}

function verifierMotDePasse_(mdp) {
  if (String(mdp).length < 4) throw new Error('Le mot de passe doit faire au moins 4 caractères.');
}

/** Complète la fiche d'un compagnon avec son grade et, si fourni, un nouveau mot de passe. */
function completerCompte_(fiche, cible, c, tous) {
  const r = Object.assign({}, cible || {}, fiche);
  delete r._ligne;
  if (c.grade) {
    const g = sansAccents_(c.grade);
    if (g !== 'intendant' && g !== 'salarie') throw new Error('Grade inconnu : ' + c.grade);
    r.grade = g === 'intendant' ? 'Intendant' : 'Salarié';
  } else {
    r.grade = gradeDe_(r);
  }
  const mdp = String(c.mot_de_passe || '');
  if (mdp) {
    verifierMotDePasse_(mdp);
    r.mdp_sel = Utilities.getUuid();
    r.mdp_hash = hacher_(mdp, r.mdp_sel);
  }
  const autres = tous.filter(x => x !== cible && estActif_(x.actif) && gradeDe_(x) === 'Intendant').length;
  if (!autres && r.grade !== 'Intendant') throw new Error('Il faut garder au moins un intendant.');
  return r;
}

// ---------- Sessions ----------
function ouvrirSession_(e) {
  const jeton = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('sess_' + jeton, JSON.stringify({ nom: e.nom, empreinte: String(e.mdp_hash).slice(0, 16) }), DUREE_SESSION);
  return jeton;
}

/** Compagnon connecté pour ce jeton, ou null (session expirée, compte retiré ou mot de passe changé). */
function lireSession_(jeton) {
  if (!jeton || typeof jeton !== 'string' || jeton.length > 100) return null;
  const cache = CacheService.getScriptCache();
  const brut = cache.get('sess_' + jeton);
  if (!brut) return null;
  const s = JSON.parse(brut);
  const e = lire_('Employes').find(x => x.nom === s.nom && estActif_(x.actif));
  if (!e || !e.mdp_hash || String(e.mdp_hash).slice(0, 16) !== s.empreinte) {
    cache.remove('sess_' + jeton);
    return null;
  }
  cache.put('sess_' + jeton, brut, DUREE_SESSION); // chaque action prolonge la session
  return { nom: e.nom, role: e.role || '', grade: gradeDe_(e) };
}

/**
 * Connexion par nom + mot de passe.
 * Tant qu'aucun intendant n'a de mot de passe, un intendant choisit le sien à sa première connexion ;
 * ensuite, ce sont les intendants qui donnent les mots de passe (onglet Statistiques > Compagnons).
 */
function connexion(nom, motDePasse) {
  const cle = sansAccents_(nom);
  const mdp = String(motDePasse || '');
  if (!cle || !mdp) throw new Error('Indiquez votre nom et votre mot de passe.');
  const cache = CacheService.getScriptCache();
  const cleEssais = 'essais_' + Utilities.base64EncodeWebSafe(cle).slice(0, 80);
  const essais = Number(cache.get(cleEssais) || 0);
  if (essais >= 5) throw new Error('Trop d\'essais manqués : réessayez dans 10 minutes.');
  const echec = () => {
    cache.put(cleEssais, String(essais + 1), 600);
    throw new Error('Nom ou mot de passe incorrect.');
  };
  return avecVerrou_(() => {
    const tous = lire_('Employes');
    const e = tous.find(x => estActif_(x.actif) && sansAccents_(x.nom) === cle);
    if (!e) echec();
    let premiere = false;
    if (!e.mdp_hash) {
      const aucunIntendantProtege = !tous.some(x => estActif_(x.actif) && gradeDe_(x) === 'Intendant' && x.mdp_hash);
      if (gradeDe_(e) !== 'Intendant' || !aucunIntendantProtege) {
        throw new Error('Votre compte n\'a pas encore de mot de passe : demandez à un intendant de vous en donner un.');
      }
      verifierMotDePasse_(mdp);
      const fiche = Object.assign({}, e, { grade: gradeDe_(e), mdp_sel: Utilities.getUuid() });
      fiche.mdp_hash = hacher_(mdp, fiche.mdp_sel);
      delete fiche._ligne;
      ecrireLigne_('Employes', e._ligne, fiche);
      e.mdp_hash = fiche.mdp_hash;
      premiere = true;
    } else if (hacher_(mdp, e.mdp_sel) !== e.mdp_hash) {
      echec();
    }
    cache.remove(cleEssais);
    return { jeton: ouvrirSession_(e), moi: { nom: e.nom, role: e.role || '', grade: gradeDe_(e) }, premiere };
  });
}

function deconnexion(jeton) {
  if (jeton && typeof jeton === 'string' && jeton.length <= 100) CacheService.getScriptCache().remove('sess_' + jeton);
  return true;
}

/** Actions de l'application : [fonction, grade nécessaire, place du nom de l'auteur ('o' = champ employe de l'objet)]. */
function actions_() {
  const T = 'Salarié', I = 'Intendant';
  return {
    getDonneesInitiales: [getDonneesInitiales_, T, null],
    getStatistiques: [getStatistiques_, T, null],
    getJournal: [getJournal_, T, null],
    getHistorique: [getHistorique_, T, null],
    getDetailSemaine: [getDetailSemaine_, T, null],
    enregistrerVente: [enregistrerVente_, T, 'o'],
    enregistrerAchat: [enregistrerAchat_, T, 'o'],
    fabriquer: [fabriquer_, T, 'o'],
    ajusterStock: [ajusterStock_, T, 'o'],
    ajusterStocks: [ajusterStocks_, T, 'o'],
    modifierPrix: [modifierPrix_, T, 'o'],
    ajouterDepense: [ajouterDepense_, T, 'o'],
    enregistrerClient: [enregistrerClient_, T, 'o'],
    retirerClient: [retirerClient_, T, 1],
    enregistrerMission: [enregistrerMission_, T, 'o'],
    enregistrerContrat: [enregistrerContrat_, T, 'o'],
    supprimerElement: [supprimerElement_, T, 2],
    modifierNomBoutique: [modifierNomBoutique_, T, 0],
    enregistrerProduit: [enregistrerProduit_, T, 'o'],
    retirerProduit: [retirerProduit_, T, 0],
    enregistrerCommande: [enregistrerCommande_, T, 'o'],
    livrerCommande: [livrerCommande_, T, 0],
    supprimerCommande: [supprimerCommande_, T, 0],
    // Réservé aux intendants
    enregistrerCompagnon: [enregistrerCompagnon_, I, 'o'],
    retirerCompagnon: [retirerCompagnon_, I, 0],
    modifierParametresFinanciers: [modifierParametresFinanciers_, I, 'o'],
    modifierTauxPrime: [modifierTauxPrime_, I, 'o'],
    cloturerSemaine: [cloturerSemaine_, I, 0],
    annulerOperation: [annulerOperation_, I, 1],
    modifierMouvement: [modifierMouvement_, I, 'o'],
    ajusterCoffre: [ajusterCoffre_, I, 'o']
  };
}

/** Point d'entrée unique de l'application (hors « Nos comptes ») : vérifie la session et le grade. */
/** Opérations qu'un intendant peut enregistrer au nom d'un autre compagnon. */
const AU_NOM_DE_ = ['enregistrerVente', 'enregistrerAchat', 'fabriquer', 'ajusterStock', 'ajusterStocks', 'ajouterDepense', 'enregistrerCommande', 'livrerCommande'];

function appel(jeton, action, args, pour) {
  const def = actions_()[action];
  if (!def) throw new Error('Action inconnue : ' + action);
  const moi = lireSession_(jeton);
  if (!moi) throw new Error('SESSION_EXPIREE');
  if (def[1] === 'Intendant' && moi.grade !== 'Intendant') throw new Error('Action réservée aux intendants.');
  const a = Array.isArray(args) ? args.slice() : [];
  // L'auteur d'une action est le compagnon connecté, sauf si un intendant enregistre au nom d'un autre
  let auteur = moi.nom;
  const cible = String(pour || '').trim();
  if (cible && cleClient_(cible) !== cleClient_(moi.nom) && AU_NOM_DE_.indexOf(action) >= 0) {
    if (moi.grade !== 'Intendant') throw new Error('Seuls les intendants peuvent enregistrer au nom d\'un autre compagnon.');
    const e = lire_('Employes').find(x => cleClient_(x.nom) === cleClient_(cible) && estActif_(x.actif));
    if (!e) throw new Error('Compagnon inconnu ou retiré : ' + cible);
    auteur = e.nom;
    // Trace de la saisie dans la note des ventes et achats
    if ((action === 'enregistrerVente' || action === 'enregistrerAchat') && a[0]) {
      const note = String(a[0].note || '').trim();
      a[0] = Object.assign({}, a[0], { note: (note ? note + ' — ' : '') + 'saisi par ' + moi.nom });
    }
  }
  if (def[2] === 'o') a[0] = Object.assign({}, a[0] || {}, { employe: auteur });
  else if (typeof def[2] === 'number') a[def[2]] = auteur;
  const resultat = def[0].apply(null, a);
  // Un intendant qui modifie sa propre fiche (nom, mot de passe) garde sa session
  if (action === 'enregistrerCompagnon' && a[0].ancien_nom && cleClient_(a[0].ancien_nom) === cleClient_(moi.nom)) {
    const cache = CacheService.getScriptCache();
    const brut = cache.get('sess_' + jeton);
    const nouveau = lire_('Employes').find(x => x.nom === String(a[0].nom || '').trim() && estActif_(x.actif));
    if (brut && nouveau) {
      cache.put('sess_' + jeton, JSON.stringify({ nom: nouveau.nom, empreinte: String(nouveau.mdp_hash).slice(0, 16) }), DUREE_SESSION);
    }
  }
  if (resultat && typeof resultat === 'object' && resultat.parametres) resultat.moi = lireSession_(jeton) || moi;
  return resultat;
}

// ============================================================
// PAGE PUBLIQUE « NOS COMPTES »
// ============================================================
/** Une carte par semaine : semaine en cours (calcul en direct) + semaines closes (chiffres figés). */
function getComptesPublics() {
  const tz = Session.getScriptTimeZone();
  const loyerActuel = nombre_(getParam_('loyer_hebdo'));
  const texte = v => v instanceof Date ? Utilities.formatDate(v, tz, 'dd/MM/yyyy') : String(v || '');
  const semaines = lire_('Semaines').map(w => {
    const charges = nombre_(w.charges_fixes);
    // Le loyer est figé à la clôture ; pour les anciennes semaines, on le déduit des charges.
    const loyer = w.loyer !== '' && w.loyer !== null && w.loyer !== undefined ? nombre_(w.loyer) : Math.min(charges, loyerActuel);
    return {
      semaine: nombre_(w.semaine), periode: texte(w.periode), provisoire: false,
      gains: arrondi_(nombre_(w.ventes)), depenses: arrondi_(nombre_(w.achats) + nombre_(w.depenses)),
      loyer: arrondi_(loyer), citoyennete: arrondi_(Math.max(0, charges - loyer)),
      taxe: arrondi_(nombre_(w.taxe)), salaires: arrondi_(nombre_(w.salaires)), benefice_net: arrondi_(nombre_(w.solde))
    };
  });
  const n = semaineCourante_();
  if (!semaines.some(w => w.semaine === n)) {
    const b = calculerSemaine_(n);
    const loyer = b.liste_charges.filter(c => c.libelle === 'Loyer').reduce((s, c) => s + nombre_(c.montant), 0);
    semaines.push({
      semaine: n, periode: b.periode, provisoire: true,
      gains: b.ventes, depenses: arrondi_(b.achats + b.depenses),
      loyer: arrondi_(loyer), citoyennete: arrondi_(Math.max(0, b.charges_fixes - loyer)),
      taxe: b.taxe, salaires: b.salaires, benefice_net: b.solde
    });
  }
  semaines.sort((a, b) => b.semaine - a.semaine);
  return { nom_boutique: getParam_('nom_boutique') || "Méréva Alchimie", monnaie: getParam_('monnaie') || 'septims', semaines };
}

// ============================================================
// AJUSTEMENT DU COFFRE (intendants)
// L'écart est noté dans l'onglet « Coffre » de la base : il change le montant
// du coffre sans toucher au bénéfice de la semaine ni à la page « Nos comptes ».
// ============================================================
/** p = { employe, montant_reel, motif } */
function ajusterCoffre_(p) {
  return avecVerrou_(() => {
    verifierEmploye_(p.employe);
    if (p.montant_reel === '' || p.montant_reel === null || p.montant_reel === undefined || isNaN(Number(p.montant_reel))) {
      throw new Error('Indiquez le montant réellement présent dans le coffre.');
    }
    const reel = arrondi_(Number(p.montant_reel));
    const semaine = semaineCourante_();
    const actuel = calculerSemaine_(semaine).tresorerie;
    const ecart = arrondi_(reel - actuel);
    if (!ecart) throw new Error('Le coffre contient déjà ce montant.');
    ajouterLignes_('Coffre', [{
      id: nouvelId_(), date: new Date(), semaine, ancien: actuel, nouveau: reel, ecart,
      employe: p.employe, motif: String(p.motif || '').trim().slice(0, 120) || 'Ajustement'
    }]);
    return getDonneesInitiales_();
  });
}

/** Menu de connexion : noms et grades des compagnons actifs (rien d'autre). Intendants d'abord. */
function getListeConnexion() {
  return lire_('Employes').filter(e => estActif_(e.actif))
    .map(e => ({ nom: e.nom, grade: gradeDe_(e) }))
    .sort((a, b) => (a.grade === b.grade ? 0 : a.grade === 'Intendant' ? -1 : 1) || String(a.nom).localeCompare(String(b.nom)));
}
