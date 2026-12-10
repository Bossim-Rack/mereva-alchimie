// ============================================================
  //  État de l'application
  // ============================================================
  const S = {
    donnees: null,
    panierVente: [],
    panierAppro: [],
    typeAppro: 'ACHAT',
    filtreReserve: '',
    historique: null,
    stats: null,
    periodeStats: 'semaine',
    filtreMissions: '',
    clientEdite: null,
    jeton: '',
    moi: null,
  pour: '',
  encaisseManuel: null,
    comptes: null
  };
  const $ = id => document.getElementById(id);
  const ORDRE_CATEGORIES = ['Potion', 'Alcool', 'Spécial', 'Ingrédient'];

  // ---------- Appel serveur (promesse) ----------
  // Actions accessibles sans connexion ; toutes les autres passent par appel() avec le jeton de session
  const PUBLIQUES = ['connexion', 'deconnexion', 'getComptesPublics', 'getListeConnexion'];
// Opérations qu'un intendant peut enregistrer au nom d'un autre compagnon (même liste côté serveur)
const AU_NOM_DE = ['enregistrerVente', 'enregistrerAchat', 'fabriquer', 'ajusterStock', 'ajusterStocks', 'ajouterDepense', 'enregistrerCommande', 'livrerCommande'];
  function api(fonction, ...args) {
    return new Promise((ok, ko) => {
      const r = google.script.run.withSuccessHandler(ok).withFailureHandler(e => {
        if (String(e && e.message || e).indexOf('SESSION_EXPIREE') >= 0) {
          sessionExpiree();
          return ko(new Error('Votre session a expiré : reconnectez-vous.'));
        }
        ko(new Error(String(e && e.message || e).replace(/^(Exception|Error):\s*/, '')));
      });
      if (PUBLIQUES.indexOf(fonction) >= 0) r[fonction](...args); else r.appel(S.jeton, fonction, args, S.pour || '');
    });
  }

  async function agir(fonction, args, messageOk, texteAttente) {
    voile(true, texteAttente);
    try {
      const d = await api(fonction, ...args);
      S.donnees = d;
      S.historique = null;
      S.stats = null;
      S.comptes = null;
      toutAfficher();
      if (messageOk) toast(messageOk + (S.pour && AU_NOM_DE.indexOf(fonction) >= 0 ? ' — au nom de ' + S.pour : ''), 'succes');
      return true;
    } catch (e) {
      toast(e && e.message ? e.message : String(e), 'erreur');
      return false;
    } finally {
      voile(false);
    }
  }

  // ---------- Utilitaires ----------
  const echapper = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nb = v => { const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isNaN(n) ? 0 : n; };
  const chiffre = v => nb(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  const monnaie = v => chiffre(v) + ' ' + ((S.donnees && S.donnees.parametres.monnaie) || 'septims');
  const produit = nom => S.donnees.produits.find(p => p.nom === nom);
  const icone = p => p && p.icone ? p.icone + ' ' : '';
  const nomAffiche = nom => echapper(icone(produit(nom)) + nom);
  const employe = () => (S.moi ? S.moi.nom : '');
/** Libellé d'une ligne de vente sans produit : remise / supplément sur le total, ou ancien total du jour. */
const libelleSansProduit = m => { const n = String(m.note || ''); return /^Remise/.test(n) ? 'Remise sur la vente' : /^Supplément/.test(n) ? 'Supplément sur la vente' : 'Ventes du jour (sans détail)'; };
  const rangCategorie = c => (ORDRE_CATEGORIES.indexOf(c) + 1) || 99;

  function stockerLocal(cle, valeur) { try { localStorage.setItem(cle, valeur); } catch (e) {} }
  function lireLocal(cle) { try { return localStorage.getItem(cle); } catch (e) { return null; } }

  function toast(texte, genre) {
    const t = document.createElement('div');
    t.className = 'toast ' + (genre || '');
    t.textContent = texte;
    $('toasts').appendChild(t);
    setTimeout(() => t.remove(), genre === 'erreur' ? 7000 : 3500);
  }

  function voile(visible, texte) {
    $('voile-texte').textContent = texte || 'Le chaudron frémit…';
    $('voile').classList.toggle('visible', visible);
  }

  function exigerEmploye() {
    if (!employe()) { ouvrirConnexion('Connectez-vous pour continuer.'); return false; }
    return true;
  }

  /** Remplit un <select> de produits groupés par catégorie (et par famille pour les ingrédients). */
  function optionsProduits(select, filtre, garder) {
    const avant = garder ? select.value : '';
    const groupes = {};
    S.donnees.produits.filter(filtre || (() => true)).forEach(p => {
      const g = p.categorie === 'Ingrédient' ? 'Ingrédients — ' + (p.famille || 'divers') : (p.categorie === 'Potion' ? 'Potions' : p.categorie === 'Alcool' ? 'Alcools' : 'Spéciaux');
      (groupes[g] = groupes[g] || { rang: rangCategorie(p.categorie), liste: [] }).liste.push(p);
    });
    select.innerHTML = Object.keys(groupes)
      .sort((a, b) => groupes[a].rang - groupes[b].rang || a.localeCompare(b))
      .map(g => '<optgroup label="' + echapper(g) + '">' +
        groupes[g].liste.map(p => '<option value="' + echapper(p.nom) + '">' + echapper(icone(p) + p.nom) + ' — ' + chiffre(p.stock) + ' en réserve</option>').join('') +
        '</optgroup>').join('');
    if (avant && [...select.options].some(o => o.value === avant)) select.value = avant;
  }

  /** Coût matière d'un produit : prix d'achat, ou coût de sa première recette (pour les alcools faits maison). */
  function cout(nom, profondeur) {
    const p = produit(nom);
    if (p && nb(p.prix_rachat) > 0) return nb(p.prix_rachat);
    if ((profondeur || 0) > 4) return 0;
    const lignes = S.donnees.recettes.filter(r => r.produit === nom);
    if (!lignes.length) return p ? nb(p.prix_rachat) : 0;
    const premiere = lignes[0].recette;
    return lignes.filter(r => r.recette === premiere).reduce((s, r) => s + nb(r.quantite) * cout(r.ingredient, (profondeur || 0) + 1), 0);
  }

  // ============================================================
  //  Affichage global
  // ============================================================
  function toutAfficher() {
  remplirPour();
    const d = S.donnees, p = d.parametres, t = d.tresorerie;
    $('nom-boutique').textContent = p.nom_boutique || "Méréva Alchimie";
    document.title = p.nom_boutique || "Méréva Alchimie";
    $('p-semaine').textContent = t.semaine;
    $('p-periode').textContent = t.periode ? '· ' + t.periode : '';
    $('p-tresor').textContent = monnaie(t.tresorerie);

    if (d.moi) S.moi = d.moi;
    majCompte();
    const sel = $('choix-employe');
    sel.innerHTML = S.moi ? '<option value="' + echapper(S.moi.nom) + '">' + echapper(S.moi.nom) + '</option>' : '';

    afficherComptoir();
    afficherLaboratoire();
    afficherReserve();
    afficherAppro();
    afficherTresor();
    afficherMissions();
    afficherCommandes();
    afficherClientele();
    afficherChroniques();
    if (vueActive() === 'stats') chargerStats();
  }

  const vueActive = () => { const b = document.querySelector('#onglets button.actif'); return b ? b.dataset.vue : ''; };

  /** Comme agir(), mais sans voile ni blocage : pour les petits gestes rapides (cocher une mission…). */
  async function agirDiscret(fonction, args, messageOk) {
    try {
      S.donnees = await api(fonction, ...args);
      S.stats = null;
      toutAfficher();
      if (messageOk) toast(messageOk, 'succes');
      return true;
    } catch (e) {
      toast(e && e.message ? e.message : String(e), 'erreur');
      toutAfficher();
      return false;
    }
  }

  // ============================================================
  //  COMPTOIR
  // ============================================================
  function afficherComptoir() {
    $('v-clients').innerHTML = (S.donnees.clientele ? S.donnees.clientele.carnet : [])
      .map(c => '<option value="' + echapper(c.nom) + '">' + echapper(c.type || '') + (nb(c.remise_pct) ? ' — remise ' + chiffre(c.remise_pct) + ' %' : '') + '</option>').join('');
    optionsProduits($('v-produit'), p => nb(p.prix_vente) > 0, true);
    majPrixVente();
    afficherPanier('v', S.panierVente);

    
    const alertes = S.donnees.produits
      .filter(p => p.demande === 'Manque')
      .sort((a, b) => (a.rachete === 'Oui' ? 0 : 1) - (b.rachete === 'Oui' ? 0 : 1) || nb(a.stock) - nb(b.stock));
    const max = 12;
    $('alertes').innerHTML = alertes.length
      ? alertes.slice(0, max).map(p => '<tr><td>' + echapper(icone(p) + p.nom) + (p.rachete === 'Oui' ? ' <span class="discret petit-texte">· on rachète</span>' : '') +
          '</td><td class="num"><span class="etiquette alerte">' + chiffre(p.stock) + '</span></td></tr>').join('') +
        (alertes.length > max ? '<tr><td colspan="2" class="discret">… et ' + (alertes.length - max) + ' autres (voir la Réserve, filtre « Manque »).</td></tr>' : '')
      : '<tr><td class="vide">Toutes les étagères sont garnies.</td></tr>';
  }

  /** Client du carnet correspondant à la saisie du comptoir (insensible à la casse), ou null. */
  function clientChoisi() {
    const saisie = $('v-client').value.trim().toLowerCase();
    if (!saisie || !S.donnees.clientele) return null;
    return S.donnees.clientele.carnet.find(c => String(c.nom).toLowerCase() === saisie) || null;
  }

  /** Prix proposé pour un produit : prix catalogue, moins la remise du client choisi. */
  function prixDefaut(nom) {
    const p = produit(nom), c = clientChoisi();
    if (!p) return 0;
    const r = c ? nb(c.remise_pct) : 0;
    return Math.round(nb(p.prix_vente) * (1 - r / 100) * 100) / 100;
  }

  function majClient() {
    const c = clientChoisi();
    $('v-remise').textContent = c
      ? (nb(c.remise_pct) ? 'Client du carnet — remise de ' + chiffre(c.remise_pct) + ' % appliquée.' : 'Client du carnet — pas de remise.') + (c.note ? ' ' + c.note : '')
      : ($('v-client').value.trim() ? 'Client hors carnet : la vente sera notée à ce nom.' : '');
    S.panierVente.forEach(l => { if (l.auto) l.prix_unitaire = prixDefaut(l.produit); });
    majPrixVente();
    afficherPanier('v', S.panierVente);
  }

  function majPrixVente() {
    const p = produit($('v-produit').value);
    $('v-prix').value = p ? prixDefaut(p.nom) : '';
    $('v-dispo').textContent = p ? 'Disponible : ' + chiffre(p.stock) + ' — prix catalogue ' + monnaie(p.prix_vente) : '';
    $('v-effets').textContent = p && p.effets ? p.effets : '';
    $('v-effets').hidden = !(p && p.effets);
  }

  function afficherPanier(prefixe, panier) {
    const corps = $(prefixe + '-panier');
    corps.innerHTML = panier.length
      ? panier.map((l, i) =>
          '<tr><td>' + nomAffiche(l.produit) + '</td><td class="num">' + l.quantite + ' × ' + monnaie(l.prix_unitaire) +
          '</td><td class="num chiffre">' + monnaie(l.quantite * l.prix_unitaire) +
          '</td><td style="width:30px"><button class="supprimer" data-i="' + i + '" title="Retirer">✕</button></td></tr>').join('')
      : '<tr><td class="vide">' + (prefixe === 'v' ? 'Le comptoir est vide.' : prefixe === 'cmd' ? 'Aucun produit dans la commande.' : "Rien à faire entrer pour l'instant.") + '</td></tr>';
    corps.querySelectorAll('.supprimer').forEach(b => b.onclick = () => {
      panier.splice(+b.dataset.i, 1);
      afficherPanier(prefixe, panier);
    });
    $(prefixe + '-total').textContent = monnaie(panier.reduce((s, l) => s + l.quantite * l.prix_unitaire, 0));
    if (prefixe === 'cmd') majTotalCommande();
    if (prefixe === 'v') majEncaisse();
  }

  /** Comptoir : montant réellement encaissé (modifiable). L'écart avec le total est noté en remise ou supplément. */
  function majEncaisse() {
    const somme = Math.round(S.panierVente.reduce((s, l) => s + l.quantite * l.prix_unitaire, 0) * 100) / 100;
    const champ = $('v-encaisse');
    if (!S.panierVente.length) S.encaisseManuel = null;
    if (S.encaisseManuel === null && document.activeElement !== champ) champ.value = S.panierVente.length ? somme : '';
    const encaisse = S.encaisseManuel === null ? somme : S.encaisseManuel;
    const ecart = Math.round((encaisse - somme) * 100) / 100;
    $('v-ecart').textContent = !S.panierVente.length ? '' : ecart < 0 ? 'Remise de ' + monnaie(-ecart) + ' sur le total.'
      : ecart > 0 ? 'Supplément de ' + monnaie(ecart) + ' sur le total.' : 'Modifiez ce montant pour accorder une remise ou ajouter un supplément.';
    champ.classList.toggle('modifie', ecart !== 0);
    return { somme, encaisse, ecart };
  }

  function ajouterLigne(prefixe, panier, verifierStock) {
    const nom = $(prefixe + '-produit').value, q = Math.floor(nb($(prefixe + '-qte').value)), prix = nb($(prefixe + '-prix').value);
    if (!nom || q <= 0) return toast('Choisissez un produit et une quantité.', 'erreur');
    if (prix < 0) return toast('Le prix ne peut pas être négatif.', 'erreur');
    const existante = panier.find(l => l.produit === nom && l.prix_unitaire === prix);
    const deja = panier.filter(l => l.produit === nom).reduce((s, l) => s + l.quantite, 0);
    if (verifierStock && deja + q > nb(produit(nom).stock)) {
      return toast('Stock insuffisant : ' + chiffre(produit(nom).stock) + ' « ' + nom + ' » en réserve.', 'erreur');
    }
    const auto = prefixe === 'v' && prix === prixDefaut(nom);
    if (existante) existante.quantite += q; else panier.push({ produit: nom, quantite: q, prix_unitaire: prix, auto });
    $(prefixe + '-qte').value = 1;
    afficherPanier(prefixe, panier);
  }

  /** Demande « Voulez-vous une facture ? » : true = oui, false = non, null = annuler. */
  function demanderFacture() {
    return new Promise(resoudre => {
      const fenetre = $('modale-facture');
      const c = clientChoisi(), client = c ? c.nom : $('v-client').value.trim();
      const nbArticles = S.panierVente.reduce((s, l) => s + nb(l.quantite), 0);
      $('mf-resume').textContent = nbArticles + ' article' + (nbArticles > 1 ? 's' : '') + ' · ' + monnaie(majEncaisse().encaisse) +
        (client ? ' · ' + client : '');
      const finir = choix => {
        fenetre.hidden = true;
        document.removeEventListener('keydown', clavier);
        resoudre(choix);
      };
      const clavier = ev => { if (ev.key === 'Escape') finir(null); };
      $('mf-oui').onclick = () => finir(true);
      $('mf-non').onclick = () => finir(false);
      $('mf-annuler').onclick = () => finir(null);
      fenetre.onclick = ev => { if (ev.target === fenetre) finir(null); };
      document.addEventListener('keydown', clavier);
      fenetre.hidden = false;
      $('mf-oui').focus();
    });
  }

  async function validerVente() {
    if (!exigerEmploye()) return;
    if (!S.panierVente.length) return toast('Le comptoir est vide.', 'erreur');
    const facture = await demanderFacture();
    if (facture === null) return;
    const c = clientChoisi();
    const client = c ? c.nom : $('v-client').value.trim();
    const vendeur = employe();
    const lignes = S.panierVente.map(l => ({ produit: l.produit, quantite: l.quantite, prix_unitaire: l.prix_unitaire }));
    const e = majEncaisse();
    const ok = await agir('enregistrerVente', [{ employe: vendeur, tiers: client, lignes, ajustement: e.ecart }],
      'Vente scellée : ' + monnaie(e.encaisse) + (e.ecart ? (e.ecart < 0 ? ' (remise ' : ' (supplément ') + monnaie(Math.abs(e.ecart)) + ')' : ''), 'Le registre se remplit…');
    if (!ok) return;
    if (facture) {
      const v = S.donnees.derniere_vente || {};
      try {
        await telechargerFacture({ numero: v.id || '', date: v.date || '', vendeur, client, remise: c ? nb(c.remise_pct) : 0, lignes: e.ecart ? lignes.concat([{ produit: e.ecart < 0 ? 'Remise' : 'Supplément', quantite: 1, prix_unitaire: e.ecart }]) : lignes });
      } catch (err) {
        toast('Vente enregistrée, mais la facture n\'a pas pu être créée : ' + (err && err.message ? err.message : err), 'erreur');
      }
    }
    S.panierVente = []; S.encaisseManuel = null; $('v-client').value = ''; majClient(); afficherPanier('v', S.panierVente);
  }

  /** Dessine la facture d'une vente et la télécharge en .jpeg */
  async function telechargerFacture(f) {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}
    const C = { fond: '#0d0b10', carte: '#17141c', trait: '#3a3145', or: '#c9a54c', orPale: '#e6cc84', encre: '#e4d7b6', douce: '#a89c84' };
    const TITRE = "'Cinzel', Georgia, serif", TEXTE = "'Cormorant Garamond', Georgia, serif";
    const W = 820, M = 32, P = 70, ECH = 2, HL = 40;
    const total = f.lignes.reduce((s, l) => s + nb(l.quantite) * nb(l.prix_unitaire), 0);
    const H = 330 + f.lignes.length * HL + (f.mention ? 270 : 230);
    const cv = document.createElement('canvas');
    cv.width = W * ECH; cv.height = H * ECH;
    const g = cv.getContext('2d');
    g.scale(ECH, ECH);
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const ligne = (y, couleur, ep) => { g.strokeStyle = couleur; g.lineWidth = ep; g.beginPath(); g.moveTo(P, y); g.lineTo(W - P, y); g.stroke(); };
    const couper = (texte, largeur) => { let t = String(texte); if (g.measureText(t).width <= largeur) return t;
      while (t.length > 1 && g.measureText(t + '…').width > largeur) t = t.slice(0, -1); return t + '…'; };

    g.fillStyle = C.fond; g.fillRect(0, 0, W, H);
    rr(M, M, W - 2 * M, H - 2 * M, 18); g.fillStyle = C.carte; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = C.or; g.stroke();
    rr(M + 8, M + 8, W - 2 * M - 16, H - 2 * M - 16, 12); g.lineWidth = 0.6; g.strokeStyle = C.trait; g.stroke();

    // En-tête
    g.textAlign = 'center';
    g.fillStyle = C.orPale; g.font = '700 32px ' + TITRE;
    g.fillText(S.donnees.parametres.nom_boutique || 'Méréva Alchimie', W / 2, 108);
    g.fillStyle = C.encre; g.font = '700 22px ' + TITRE;
    g.fillText(f.titre || 'FACTURE', W / 2, 150);
    g.fillStyle = C.douce; g.font = 'italic 19px ' + TEXTE;
    g.fillText((f.numero ? 'N° ' + f.numero + ' · ' : '') + (f.date || ''), W / 2, 178);

    // Infos
    g.textAlign = 'left'; g.font = '500 21px ' + TEXTE;
    g.fillStyle = C.douce; g.fillText('Client', P, 226); g.fillText(f.libelleVendeur || 'Servi par', W / 2 + 20, 226);
    g.fillStyle = C.encre; g.font = '700 22px ' + TEXTE;
    g.fillText(couper(f.client || 'Client de passage', W / 2 - P - 10), P, 254);
    g.fillText(couper(f.vendeur, W / 2 - P - 30), W / 2 + 20, 254);

    // Tableau
    const xQte = W - 330, xPu = W - 200, xTot = W - P;
    let y = 300;
    g.fillStyle = C.or; g.font = '700 14px ' + TITRE;
    g.textAlign = 'left'; g.fillText('PRODUIT', P, y);
    g.textAlign = 'right'; g.fillText('QTÉ', xQte, y); g.fillText('PRIX UNIT.', xPu, y); g.fillText('TOTAL', xTot, y);
    ligne(y + 12, C.or, 0.8);
    y += 12;
    f.lignes.forEach((l, i) => {
      const base = y + HL - 13;
      g.font = '500 21px ' + TEXTE; g.fillStyle = C.encre;
      g.textAlign = 'left'; g.fillText(couper(l.produit, xQte - P - 70), P, base);
      g.textAlign = 'right';
      g.fillText(chiffre(l.quantite), xQte, base);
      g.fillText(monnaie(l.prix_unitaire), xPu, base);
      g.font = '700 21px ' + TEXTE; g.fillText(monnaie(nb(l.quantite) * nb(l.prix_unitaire)), xTot, base);
      y += HL;
      if (i < f.lignes.length - 1) ligne(y, C.trait, 0.6);
    });
    ligne(y + 6, C.or, 0.8);

    // Total
    y += 26;
    rr(P - 14, y, W - 2 * P + 28, 78, 12);
    g.fillStyle = 'rgba(201, 165, 76, .10)'; g.fill(); g.strokeStyle = C.or; g.lineWidth = 1.2; g.stroke();
    g.textAlign = 'left'; g.fillStyle = C.orPale; g.font = '700 21px ' + TITRE;
    g.fillText('TOTAL À PAYER', P + 6, y + 48);
    g.textAlign = 'right'; g.font = '700 34px ' + TEXTE;
    g.fillText(monnaie(Math.round(total * 100) / 100), W - P - 6, y + 52);
    y += 78;
    if (f.remise) {
      g.textAlign = 'right'; g.fillStyle = C.douce; g.font = 'italic 17px ' + TEXTE;
      g.fillText('Remise client de ' + chiffre(f.remise) + ' % déjà appliquée aux prix', W - P, y + 26);
    }

    // Pied
    g.textAlign = 'center'; g.fillStyle = C.douce; g.font = 'italic 19px ' + TEXTE;
    if (f.mention) {
      g.fillStyle = C.encre; g.font = '600 19px ' + TEXTE;
      g.fillText(couper(f.mention, W - 2 * P), W / 2, H - M - 76);
      g.fillStyle = C.douce; g.font = 'italic 19px ' + TEXTE;
    }
    g.fillText('Merci de votre confiance, et que vos potions vous portent chance !', W / 2, H - M - 32);

    const lien = document.createElement('a');
    lien.href = cv.toDataURL('image/jpeg', 0.92);
    lien.download = (f.prefixe || 'facture') + '-' + (f.numero || Date.now()) + '.jpeg';
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
  }

  // ============================================================
  //  LABORATOIRE
  // ============================================================
  function recettesDisponibles() {
    const vues = {}, liste = [];
    S.donnees.recettes.forEach(r => {
      if (vues[r.recette] || !produit(r.produit)) return;
      vues[r.recette] = true;
      liste.push({ id: r.recette, produit: r.produit, lignes: S.donnees.recettes.filter(x => x.recette === r.recette) });
    });
    return liste;
  }

  function afficherLaboratoire() {
    const liste = recettesDisponibles();
    const sel = $('f-potion'), avant = sel.value;
    const groupes = {};
    liste.forEach(r => {
      const p = produit(r.produit), g = (p.categorie === 'Alcool' ? 'Alcools' : p.famille || p.categorie);
      (groupes[g] = groupes[g] || { rang: rangCategorie(p.categorie), liste: [] }).liste.push(r);
    });
    sel.innerHTML = liste.length ? Object.keys(groupes).sort((a, b) => groupes[a].rang - groupes[b].rang).map(g =>
      '<optgroup label="' + echapper(g) + '">' + groupes[g].liste.map(r => {
        const variante = r.id !== r.produit ? ' — ' + r.lignes.map(l => l.ingredient).slice(0, 2).join(', ') + '…' : '';
        return '<option value="' + echapper(r.id) + '">' + echapper(icone(produit(r.produit)) + r.produit + variante) + '</option>';
      }).join('') + '</optgroup>').join('')
      : '<option value="">Aucune recette dans la base</option>';
    if (liste.some(r => r.id === avant)) sel.value = avant;
    majRecette();
  }

  function majRecette() {
    const id = $('f-potion').value;
    const lignes = S.donnees.recettes.filter(r => r.recette === id);
    let max = Infinity, limitant = '';
    const pf = lignes.length ? produit(lignes[0].produit) : null;
    $('f-effets').textContent = pf && pf.effets ? pf.effets : '';
    $('f-effets').hidden = !(pf && pf.effets);
    $('f-recette').innerHTML = lignes.map(r => {
      const p = produit(r.ingredient), dispo = p ? nb(p.stock) : 0, besoin = nb(r.quantite);
      const possible = besoin > 0 ? Math.floor(dispo / besoin) : Infinity;
      if (possible < max) { max = possible; limitant = r.ingredient; }
      return '<li><span>' + besoin + ' × ' + nomAffiche(r.ingredient) + '</span><span class="etiquette ' + (dispo >= besoin ? 'ok' : 'alerte') + '">' + chiffre(dispo) + ' en réserve</span></li>';
    }).join('') || '<li class="discret">Choisissez une recette.</li>';
    if (!lignes.length || max === Infinity) max = 0;
    $('f-max').textContent = max;
    $('f-limite').textContent = lignes.length ? (max === 0 ? 'Il manque : ' + limitant + '.' : 'Ingrédient limitant : ' + limitant + '.') : '';
    $('f-valider').disabled = max === 0;
    $('f-chaudron').classList.toggle('bout', max > 0);

    if (lignes.length) {
      const p = produit(lignes[0].produit);
      const c = lignes.reduce((s, r) => s + nb(r.quantite) * cout(r.ingredient), 0);
      const prix = nb(p.prix_vente);
      $('f-cout').innerHTML =
        '<tr><td class="discret">Coût des ingrédients</td><td class="num">' + monnaie(c) + '</td></tr>' +
        '<tr><td class="discret">Prix de vente</td><td class="num">' + (prix ? monnaie(prix) : '<span class="etiquette alerte">à définir</span>') + '</td></tr>' +
        (prix ? '<tr><td class="discret">Bénéfice par unité</td><td class="num chiffre ' + (prix - c >= 0 ? 'positif' : 'negatif') + '">' + monnaie(prix - c) + '</td></tr>' : '');
    } else {
      $('f-cout').innerHTML = '';
    }
  }

  async function validerFabrication() {
    if (!exigerEmploye()) return;
    const id = $('f-potion').value, q = Math.floor(nb($('f-qte').value));
    if (!id || q <= 0) return toast('Choisissez une recette et une quantité.', 'erreur');
    if (q > nb($('f-max').textContent)) return toast('Pas assez d\'ingrédients pour ' + q + ' préparation(s).', 'erreur');
    const nom = S.donnees.recettes.find(r => r.recette === id).produit;
    const ok = await agir('fabriquer', [{ employe: employe(), recette: id, quantite: q }],
      q + ' × ' + nom + ' prêt(s) !', 'Le chaudron bouillonne…');
    if (ok) $('f-qte').value = 1;
  }

  // ============================================================
  //  RÉSERVE
  // ============================================================
  function etatProduit(p) {
    if (p.demande === 'Manque') return '<span class="etiquette alerte">Manque</span>';
    if (p.demande === 'Surplus') return '<span class="etiquette surplus">Surplus</span>';
    if (nb(p.seuil_alerte) > 0 && nb(p.stock) <= nb(p.seuil_alerte)) return '<span class="etiquette alerte">Stock bas</span>';
    if (p.categorie !== 'Ingrédient' && nb(p.stock) === 0) return '<span class="etiquette">Épuisé</span>';
    return '<span class="etiquette ok">' + echapper(p.demande || 'Suffisant') + '</span>';
  }

  function afficherReserve() {
    const filtre = $('r-recherche').value.trim().toLowerCase();
    const liste = S.donnees.produits
      .filter(p => !S.filtreReserve || p.categorie === S.filtreReserve || p.famille === S.filtreReserve || (S.filtreReserve === 'Manque' && p.demande === 'Manque'))
      .filter(p => !filtre || String(p.nom).toLowerCase().includes(filtre) || String(p.famille).toLowerCase().includes(filtre))
      .sort((a, b) => rangCategorie(a.categorie) - rangCategorie(b.categorie) || String(a.famille).localeCompare(b.famille) || String(a.nom).localeCompare(b.nom));
    $('r-table').innerHTML = liste.length ? liste.map(p =>
      '<tr><td>' + echapper(icone(p) + p.nom) + (p.effets ? '<div class="r-effets" title="' + echapper(p.effets) + '">' + echapper(p.effets) + '</div>' : '') + '</td><td><span class="etiquette ' + echapper(p.categorie) + '">' + echapper(p.famille || p.categorie) + '</span></td>' +
      '<td class="num">' + champPrix(p, 'prix_vente') + '</td><td class="num">' + champPrix(p, 'prix_rachat') + '</td>' +
      '<td class="num">' + champPrix(p, 'stock') + '</td><td>' + champDemande(p) + '</td>' +
      '<td class="r-action"><button class="bouton fantome petit" data-editer-produit="' + echapper(p.nom) + '" title="Modifier la fiche' + (p.categorie === 'Ingrédient' ? '' : ' et la recette') + '">✎ Modifier</button></td></tr>'
    ).join('') : '<tr><td colspan="7" class="vide">Aucun produit ne correspond.</td></tr>';
    $('r-table').querySelectorAll('input.prix').forEach(i => {
      i.onchange = () => enregistrerPrix(i);
      i.onkeydown = e => { if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { i.value = i.dataset.avant; i.blur(); } };
    });
    $('r-table').querySelectorAll('select.demande').forEach(s => s.onchange = () => enregistrerDemande(s));
    $('r-table').querySelectorAll('[data-editer-produit]').forEach(b => b.onclick = () => editerProduit(produit(b.dataset.editerProduit)));
  }

  // ============================================================
  //  COMMANDES (onglet Commandes)
  // ============================================================
  const lignesDeCommande = c => { try { return JSON.parse(c.lignes || '[]'); } catch (e) { return []; } };
  const dateLivraison = (date, heure) => {
    if (!date) return '';
    const [a, mo, j] = String(date).split('-');
    return j + '/' + mo + '/' + a + (heure ? ' à ' + heure : '');
  };
  const aujourdhuiIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const arrondiPrix = n => Math.round(n * 100) / 100;

  function afficherCommandes() {
    S.panierCmd = S.panierCmd || [];
    const cmds = S.donnees.commandes || [];
    optionsProduits($('cmd-produit'), p => nb(p.prix_vente) > 0, true);
    $('cmd-clients').innerHTML = ((S.donnees.clientele && S.donnees.clientele.carnet) || []).map(c => '<option value="' + echapper(c.nom) + '">').join('');
    if (!$('cmd-prix').value) majPrixCommande();
    if (!$('cmd-date').value && !S.commandeEditee) $('cmd-date').value = aujourdhuiIso();
    afficherPanier('cmd', S.panierCmd);

    const auj = aujourdhuiIso();
    const cle = c => String(c.livraison_date || '9999') + ' ' + (c.livraison_heure || '99:99');
    const enCours = cmds.filter(c => c.statut === 'En cours').sort((a, b) => cle(a).localeCompare(cle(b)));
    $('cmd-liste').innerHTML = enCours.length ? enCours.map(c => {
      const etat = c.livraison_date < auj ? 'retard' : c.livraison_date === auj ? 'aujourdhui' : '';
      const detail = lignesDeCommande(c).map(l => l.quantite + ' × ' + echapper(icone(produit(l.produit)) + l.produit)).join(' · ');
      const id = echapper(c.id);
      return '<div class="cmd-carte ' + etat + '">' +
        '<div class="cmd-entete"><span class="cmd-client">' + echapper(c.client) + '</span><span class="cmd-quand">' +
        (etat === 'retard' ? '⚠ En retard · ' : etat === 'aujourdhui' ? 'Aujourd\'hui · ' : '') + echapper(dateLivraison(c.livraison_date, c.livraison_heure)) + '</span></div>' +
        (c.lieu ? '<div class="cmd-lieu">📍 ' + echapper(c.lieu) + '</div>' : '') +
        '<div class="cmd-detail">' + detail + '</div>' +
        (c.note ? '<div class="cmd-note">' + echapper(c.note) + '</div>' : '') +
        '<div class="cmd-pied"><span class="chiffre">' + monnaie(c.total) +
        (nb(c.remise_pct) ? ' <span class="discret petit-texte">(−' + chiffre(c.remise_pct) + ' %)</span>' : '') + '</span>' +
        '<span class="cmd-actions">' +
        '<button class="bouton fantome petit" data-cmd-devis="' + id + '">Devis</button>' +
        '<button class="bouton fantome petit" data-cmd-editer="' + id + '">Modifier</button>' +
        '<button class="bouton danger petit" data-cmd-suppr="' + id + '">Supprimer</button>' +
        '<button class="bouton vert petit" data-cmd-livrer="' + id + '">Livrée ✓</button>' +
        '</span></div></div>';
    }).join('') : '<div class="cmd-vide">Aucune commande en cours.</div>';

    const archives = cmds.filter(c => c.statut === 'Livrée').reverse();
    $('cmd-archives').innerHTML = archives.length ? archives.map(c =>
      '<tr><td>' + echapper(c.livree_le || '') + '</td><td>' + echapper(c.client) + '</td><td>' + echapper(c.lieu || '') + '</td><td>' +
      lignesDeCommande(c).map(l => l.quantite + ' × ' + echapper(l.produit)).join(', ') + '</td><td class="num">' + monnaie(c.total) + '</td><td>' +
      echapper(c.livree_par || '') + '</td><td><button class="bouton fantome petit" data-cmd-devis="' + echapper(c.id) + '">Facture</button></td></tr>'
    ).join('') : '<tr><td colspan="7" class="vide">Aucune commande livrée pour l\'instant.</td></tr>';

    const trouver = id => cmds.find(c => String(c.id) === String(id));
    document.querySelectorAll('[data-cmd-devis]').forEach(b => b.onclick = () => devisCommande(trouver(b.dataset.cmdDevis)));
    document.querySelectorAll('[data-cmd-editer]').forEach(b => b.onclick = () => editerCommande(trouver(b.dataset.cmdEditer)));
    document.querySelectorAll('[data-cmd-suppr]').forEach(b => b.onclick = () => supprimerCommandeUI(trouver(b.dataset.cmdSuppr)));
    document.querySelectorAll('[data-cmd-livrer]').forEach(b => b.onclick = () => livrerCommandeUI(trouver(b.dataset.cmdLivrer)));
  }
  function majPrixCommande() {
    const p = produit($('cmd-produit').value);
    $('cmd-prix').value = p ? nb(p.prix_vente) : '';
  }
  function majTotalCommande() {
    const brut = (S.panierCmd || []).reduce((s, l) => s + l.quantite * l.prix_unitaire, 0);
    const r = Math.min(100, Math.max(0, nb($('cmd-remise').value)));
    $('cmd-total').textContent = monnaie(arrondiPrix(brut * (1 - r / 100)));
    $('cmd-detail-total').textContent = r && brut ? 'Sous-total ' + monnaie(brut) + ' · réduction de ' + chiffre(r) + ' %' : '';
  }
  function choisirClientCommande() {
    const s = $('cmd-client').value.trim().toLowerCase();
    const c = s && S.donnees.clientele ? S.donnees.clientele.carnet.find(x => String(x.nom).toLowerCase() === s) : null;
    if (c && nb(c.remise_pct)) {
      $('cmd-remise').value = nb(c.remise_pct);
      majTotalCommande();
      toast('Remise du carnet appliquée : ' + chiffre(c.remise_pct) + ' %.', 'succes');
    }
  }
  function ajouterLigneCommande() {
    const nom = $('cmd-produit').value, q = Math.floor(nb($('cmd-qte').value)), pu = nb($('cmd-prix').value);
    if (!nom) return toast('Choisissez un produit.', 'erreur');
    if (!(q > 0)) return toast('La quantité doit être positive.', 'erreur');
    if (pu < 0) return toast('Le prix ne peut pas être négatif.', 'erreur');
    const ex = S.panierCmd.find(l => l.produit === nom && l.prix_unitaire === pu);
    if (ex) ex.quantite += q; else S.panierCmd.push({ produit: nom, quantite: q, prix_unitaire: pu });
    $('cmd-qte').value = 1;
    afficherPanier('cmd', S.panierCmd);
  }
  function viderFormCommande() {
    S.commandeEditee = null;
    S.panierCmd = [];
    ['cmd-client', 'cmd-lieu', 'cmd-heure', 'cmd-note'].forEach(id => { $(id).value = ''; });
    $('cmd-remise').value = 0;
    $('cmd-date').value = aujourdhuiIso();
    $('cmd-titre').textContent = 'Nouvelle commande';
    $('cmd-enregistrer').textContent = 'Enregistrer la commande';
    $('cmd-annuler-edition').hidden = true;
    afficherPanier('cmd', S.panierCmd);
  }
  function editerCommande(c) {
    if (!c) return;
    S.commandeEditee = c.id;
    S.panierCmd = lignesDeCommande(c).map(l => ({ produit: l.produit, quantite: nb(l.quantite), prix_unitaire: nb(l.prix) }));
    $('cmd-client').value = c.client || '';
    $('cmd-lieu').value = c.lieu || '';
    $('cmd-remise').value = nb(c.remise_pct);
    $('cmd-date').value = c.livraison_date || '';
    $('cmd-heure').value = c.livraison_heure || '';
    $('cmd-note').value = c.note || '';
    $('cmd-titre').textContent = 'Modifier la commande de ' + c.client;
    $('cmd-enregistrer').textContent = 'Enregistrer les modifications';
    $('cmd-annuler-edition').hidden = false;
    afficherPanier('cmd', S.panierCmd);
    $('cmd-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  async function enregistrerCommandeForm() {
    if (!exigerEmploye()) return;
    const client = $('cmd-client').value.trim();
    if (!client) return toast('Le nom du client est obligatoire.', 'erreur');
    if (!S.panierCmd.length) return toast('Ajoutez au moins un produit à la commande.', 'erreur');
    if (!$('cmd-date').value) return toast('Indiquez la date de livraison.', 'erreur');
    const r = nb($('cmd-remise').value);
    if (r < 0 || r > 100) return toast('La réduction doit être comprise entre 0 et 100 %.', 'erreur');
    const edition = !!S.commandeEditee;
    const ok = await agir('enregistrerCommande', [{
      employe: employe(), id: S.commandeEditee || '', client, lieu: $('cmd-lieu').value.trim(),
      lignes: S.panierCmd.map(l => ({ produit: l.produit, quantite: l.quantite, prix: l.prix_unitaire })),
      remise_pct: r, livraison_date: $('cmd-date').value, livraison_heure: $('cmd-heure').value, note: $('cmd-note').value.trim()
    }], edition ? 'Commande mise à jour.' : 'Commande enregistrée pour ' + client + '.', 'Enregistrement de la commande…');
    if (ok) viderFormCommande();
  }
  async function supprimerCommandeUI(c) {
    if (!c || !exigerEmploye()) return;
    if (!confirm('Supprimer la commande de ' + c.client + ' (' + monnaie(c.total) + ') ?\nÀ utiliser si la commande est annulée : rien n\'est vendu ni archivé.')) return;
    const ok = await agir('supprimerCommande', [employe(), c.id], 'Commande supprimée.', 'Suppression…');
    if (ok && String(S.commandeEditee) === String(c.id)) viderFormCommande();
  }
  async function livrerCommandeUI(c) {
    if (!c || !exigerEmploye()) return;
    if (!confirm('Marquer la commande de ' + c.client + ' comme livrée ?\n\nLa vente de ' + monnaie(c.total) + ' sera enregistrée (stock et coffre), puis la commande passera dans les archives.')) return;
    const ok = await agir('livrerCommande', [employe(), c.id], 'Commande livrée : vente enregistrée et commande archivée.', 'Livraison en cours…');
    if (ok && String(S.commandeEditee) === String(c.id)) viderFormCommande();
  }
  function devisCommande(c) {
    let f;
    if (c) {
      const r = nb(c.remise_pct), livree = c.statut === 'Livrée';
      f = {
        titre: livree ? 'FACTURE' : 'DEVIS', prefixe: livree ? 'facture' : 'devis', numero: String(c.id).slice(-6).toUpperCase(),
        date: livree ? 'Livrée le ' + (c.livree_le || '') : 'Établi le ' + new Date().toLocaleDateString('fr-FR'),
        client: c.client, vendeur: livree ? (c.livree_par || '') : (employe() || c.cree_par || ''), libelleVendeur: livree ? 'Livré par' : 'Établi par', remise: r,
        lignes: lignesDeCommande(c).map(l => ({ produit: l.produit, quantite: nb(l.quantite), prix_unitaire: arrondiPrix(nb(l.prix) * (1 - r / 100)) })),
        mention: 'Livraison' + (c.lieu ? ' : ' + c.lieu : '') + (c.livraison_date ? ' · ' + dateLivraison(c.livraison_date, c.livraison_heure) : '')
      };
    } else {
      if (!S.panierCmd.length) return toast('Ajoutez au moins un produit pour établir un devis.', 'erreur');
      const r = Math.min(100, Math.max(0, nb($('cmd-remise').value))), lieu = $('cmd-lieu').value.trim();
      f = {
        titre: 'DEVIS', prefixe: 'devis', numero: '', date: 'Établi le ' + new Date().toLocaleDateString('fr-FR'),
        client: $('cmd-client').value.trim(), vendeur: employe() || '', libelleVendeur: 'Établi par', remise: r,
        lignes: S.panierCmd.map(l => ({ produit: l.produit, quantite: l.quantite, prix_unitaire: arrondiPrix(l.prix_unitaire * (1 - r / 100)) })),
        mention: 'Livraison' + (lieu ? ' : ' + lieu : '') + ($('cmd-date').value ? ' · ' + dateLivraison($('cmd-date').value, $('cmd-heure').value) : '')
      };
    }
    telechargerFacture(f);
  }

  // ============================================================
  //  RÉSERVE : fiche produit (ajout / modification / suppression)
  // ============================================================
  function recetteDuProduit(nom) {
    const lignes = S.donnees.recettes.filter(x => x.produit === nom);
    if (!lignes.length) return { nom: '', lignes: [] };
    const nomRecette = lignes[0].recette;
    return { nom: nomRecette, lignes: lignes.filter(x => x.recette === nomRecette).map(x => ({ ingredient: x.ingredient, quantite: nb(x.quantite) })) };
  }
  function ligneIngredientHtml(nomProduit, l) {
    const options = S.donnees.produits.filter(p => p.nom !== nomProduit)
      .sort((a, b) => String(a.nom).localeCompare(b.nom))
      .map(p => '<option value="' + echapper(p.nom) + '"' + (l && p.nom === l.ingredient ? ' selected' : '') + '>' + echapper(icone(p) + p.nom) + '</option>').join('');
    return '<div class="mp-ligne"><select class="mp-ing" aria-label="Ingrédient"><option value="">— Choisir un ingrédient —</option>' + options + '</select>' +
      '<input class="mp-qte" type="number" min="0" step="any" value="' + (l ? l.quantite : 1) + '" aria-label="Quantité">' +
      '<button type="button" class="bouton danger petit mp-retirer" title="Retirer cet ingrédient">✕</button></div>';
  }
  function majBlocRecette() {
    const ingredient = $('mp-categorie').value.trim() === 'Ingrédient';
    $('mp-bloc-recette').hidden = ingredient && !$('mp-recette').querySelector('.mp-ligne');
  }
  function editerProduit(p) {
    if (!exigerEmploye()) return;
    S.produitEdite = p ? p.nom : null;
    const uniques = champ => [...new Set(S.donnees.produits.map(x => x[champ]).filter(Boolean))].sort((a, b) => String(a).localeCompare(b));
    $('mp-categories').innerHTML = uniques('categorie').map(x => '<option value="' + echapper(x) + '">').join('');
    $('mp-familles').innerHTML = uniques('famille').map(x => '<option value="' + echapper(x) + '">').join('');
    $('mp-titre').textContent = p ? 'Modifier « ' + p.nom + ' »' : 'Nouveau produit';
    $('mp-nom').value = p ? p.nom : '';
    $('mp-icone').value = p ? (p.icone || '') : '';
    $('mp-categorie').value = p ? (p.categorie || '') : 'Potion';
    $('mp-famille').value = p ? (p.famille || '') : '';
    $('mp-vente').value = p ? nb(p.prix_vente) : 0;
    $('mp-achat').value = p ? nb(p.prix_rachat) : 0;
    $('mp-seuil').value = p ? nb(p.seuil_alerte) : 0;
    $('mp-rachete').checked = !!(p && p.rachete === 'Oui');
    $('mp-effets').value = p ? (p.effets || '') : '';
    const rec = p ? recetteDuProduit(p.nom) : { nom: '', lignes: [] };
    S.recetteEditee = rec.nom;
    $('mp-recette').innerHTML = rec.lignes.map(l => ligneIngredientHtml(p ? p.nom : '', l)).join('');
    $('mp-supprimer').hidden = !p;
    $('mp-enregistrer').textContent = p ? 'Enregistrer' : 'Ajouter';
    majBlocRecette();
    $('modale-produit').hidden = false;
    $('mp-nom').focus();
  }
  function fermerProduit() {
    $('modale-produit').hidden = true;
    S.produitEdite = null;
  }
  async function enregistrerProduitForm() {
    if (!exigerEmploye()) return;
    const nom = $('mp-nom').value.trim();
    if (!nom) return toast('Le nom du produit est obligatoire.', 'erreur');
    const recette = [...$('mp-recette').querySelectorAll('.mp-ligne')]
      .map(l => ({ ingredient: l.querySelector('.mp-ing').value, quantite: nb(l.querySelector('.mp-qte').value) }))
      .filter(l => l.ingredient);
    if (recette.some(l => !(l.quantite > 0))) return toast('Chaque ingrédient doit avoir une quantité positive.', 'erreur');
    const ancien = S.produitEdite;
    const ok = await agir('enregistrerProduit', [{
      employe: employe(), ancien_nom: ancien || '', nom,
      icone: $('mp-icone').value.trim(), categorie: $('mp-categorie').value.trim(), famille: $('mp-famille').value.trim(),
      prix_vente: nb($('mp-vente').value), prix_rachat: nb($('mp-achat').value), seuil_alerte: nb($('mp-seuil').value),
      rachete: $('mp-rachete').checked, effets: $('mp-effets').value.trim(), recette, recette_nom: S.recetteEditee || ''
    }], ancien ? '« ' + nom + ' » mis à jour.' : '« ' + nom + ' » ajouté à la réserve.', 'Enregistrement de la fiche…');
    if (ok) fermerProduit();
  }
  async function supprimerProduitForm() {
    const p = produit(S.produitEdite);
    if (!p || !exigerEmploye()) return;
    const message = 'Supprimer « ' + p.nom + ' » de la réserve ?' +
      (nb(p.stock) ? '\nIl en reste ' + chiffre(p.stock) + ' en stock.' : '') +
      '\nSa recette sera supprimée ; l\'historique des ventes et achats est conservé.';
    if (!confirm(message)) return;
    const ok = await agir('retirerProduit', [employe(), p.nom], '« ' + p.nom + ' » retiré de la réserve.', 'Suppression…');
    if (ok) fermerProduit();
  }

  const CHOIX_DEMANDE = ['Suffisant', 'Manque', 'Circonstance'];

  function champDemande(p) {
    const actuelle = p.demande || '';
    const choix = CHOIX_DEMANDE.slice();
    if (actuelle && choix.indexOf(actuelle) < 0) choix.push(actuelle);
    return '<select class="demande d-' + echapper(actuelle || 'aucune') + '" data-nom="' + echapper(p.nom) + '" data-avant="' + echapper(actuelle) + '" aria-label="Demande de ' + echapper(p.nom) + '">' +
      (actuelle ? '' : '<option value="" selected>—</option>') +
      choix.map(c => '<option value="' + echapper(c) + '"' + (c === actuelle ? ' selected' : '') + (CHOIX_DEMANDE.indexOf(c) < 0 ? ' disabled' : '') + '>' + echapper(c) + '</option>').join('') +
      '</select>';
  }

  async function enregistrerDemande(select) {
    const ancien = select.dataset.avant, valeur = select.value, nom = select.dataset.nom;
    if (!valeur || valeur === ancien) return;
    if (!employe()) { select.value = ancien; return exigerEmploye(); }
    select.classList.add('en-cours');
    try {
      S.donnees = await api('modifierPrix', { employe: employe(), produit: nom, champ: 'demande', valeur });
      select.dataset.avant = valeur;
      select.className = 'demande d-' + valeur + ' enregistre';
      setTimeout(() => select.classList.remove('enregistre'), 1500);
      afficherComptoir(); afficherAppro();
      toast('Demande de ' + nom + ' : ' + valeur, 'succes');
    } catch (e) {
      select.value = ancien; select.classList.remove('en-cours');
      toast(e && e.message ? e.message : String(e), 'erreur');
    }
  }

  const LIBELLES_CHAMPS = { prix_vente: 'Prix de vente', prix_rachat: 'Prix d\'achat', stock: 'Stock' };

  function champPrix(p, champ) {
    const v = nb(p[champ]);
    return '<input class="prix' + (champ === 'stock' ? ' stock' : '') + '" type="number" min="0" step="' + (champ === 'stock' ? '1' : '0.01') + '" inputmode="decimal" value="' + v + '" data-avant="' + v + '"' +
      ' data-nom="' + echapper(p.nom) + '" data-champ="' + champ + '" aria-label="' + LIBELLES_CHAMPS[champ] + ' de ' + echapper(p.nom) + '">';
  }

  /** Enregistre un prix ou un stock modifié dans la Réserve, sans redessiner le tableau (pour garder la saisie fluide). */
  async function enregistrerPrix(input) {
    const ancien = input.dataset.avant, valeur = String(input.value).trim(), champ = input.dataset.champ, nom = input.dataset.nom;
    if (valeur === '' || nb(valeur) < 0) { input.value = ancien; return toast('La valeur doit être un nombre positif ou nul.', 'erreur'); }
    if (nb(valeur) === nb(ancien)) return;
    if (!employe()) { input.value = ancien; return exigerEmploye(); }
    input.classList.add('en-cours');
    try {
      const d = champ === 'stock'
        ? await api('ajusterStock', { employe: employe(), produit: nom, stock_reel: nb(valeur), note: 'Correction depuis la Réserve' })
        : await api('modifierPrix', { employe: employe(), produit: nom, champ, valeur: nb(valeur) });
      S.donnees = d;
      input.dataset.avant = nb(valeur);
      afficherComptoir(); afficherLaboratoire(); afficherAppro(); afficherTresor(); afficherChroniques();
      input.classList.remove('en-cours'); input.classList.add('enregistre');
      setTimeout(() => input.classList.remove('enregistre'), 1500);
      toast(LIBELLES_CHAMPS[champ] + ' de ' + nom + ' : ' + (champ === 'stock' ? chiffre(valeur) : monnaie(valeur)), 'succes');
    } catch (e) {
      input.value = ancien; input.classList.remove('en-cours');
      toast(e && e.message ? e.message : String(e), 'erreur');
    }
  }

  async function inventaire(nom) {
    if (!exigerEmploye()) return;
    const p = produit(nom);
    const saisie = prompt('Inventaire de « ' + nom + ' »\nStock dans le registre : ' + chiffre(p.stock) + '\n\nCombien en comptez-vous réellement ?', nb(p.stock));
    if (saisie === null) return;
    const reel = nb(saisie);
    if (reel < 0 || String(saisie).trim() === '') return toast('Quantité invalide.', 'erreur');
    if (reel === nb(p.stock)) return toast('Le registre est déjà juste.', 'succes');
    await agir('ajusterStock', [{ employe: employe(), produit: nom, stock_reel: reel }], 'Réserve corrigée : ' + nom + ' = ' + reel);
  }

  // ============================================================
  //  APPROVISIONNEMENT
  // ============================================================
  function afficherAppro() {
    optionsProduits($('a-produit'), null, true);
    majPrixAppro();
    afficherPanier('a', S.panierAppro);
  }

  function majPrixAppro() {
    const p = produit($('a-produit').value);
    $('a-prix').value = p ? nb(p.prix_rachat) : '';
    let info = '';
    if (p) {
      info = 'En réserve : ' + chiffre(p.stock) + (p.demande ? ' — demande : ' + p.demande : '');
      if (S.typeAppro === 'RACHAT' && p.rachete !== 'Oui') info += ' — normalement, on ne le rachète pas.';
    }
    $('a-info').textContent = info;
  }

  async function validerAppro() {
    if (!exigerEmploye()) return;
    if (!S.panierAppro.length) return toast("Ajoutez au moins une ligne.", 'erreur');
    const ok = await agir('enregistrerAchat', [{ employe: employe(), type: S.typeAppro, tiers: $('a-tiers').value.trim(), lignes: S.panierAppro }],
      'Entrée en réserve enregistrée : ' + $('a-total').textContent, 'Rangement des étagères…');
    if (ok) { S.panierAppro = []; $('a-tiers').value = ''; afficherPanier('a', S.panierAppro); }
  }

  // ============================================================
  //  TRÉSOR
  // ============================================================
  function afficherTresor() {
    const t = S.donnees.tresorerie;
    const m = echapper(S.donnees.parametres.monnaie || 'septims');
    const cible = nb(t.objectif_brut);
    const signe = v => (nb(v) >= 0 ? 'positif' : 'negatif');
    const ligne = (libelle, v, classe) => '<div class="ligne"><span>' + libelle + '</span>' + (v === undefined ? '' : '<b class="' + (classe || '') + '">' + chiffre(v) + '</b>') + '</div>';
    const carte = (titre, valeur, opt) => '<div class="carte ' + (opt.classe || '') + '"><span class="titre">' + titre + '</span>' +
      '<span class="chiffre ' + (opt.signe ? signe(valeur) : '') + '">' + chiffre(valeur) + '<small>' + m + '</small></span>' +
      '<div class="carte-detail">' + opt.detail + '</div></div>';
    const loyer = (t.liste_charges || []).filter(c => c.libelle === 'Loyer').reduce((s, c) => s + nb(c.montant), 0);
    const pct = cible ? Math.max(0, Math.min(100, t.brut / cible * 100)) : 0;
    $('t-cartes').innerHTML =
      carte('COFFRE', t.tresorerie, { classe: 'mise-en-avant carte-large', signe: true, detail:
        ligne('Au début de la semaine', t.tresorerie_avant_semaine) +
        (nb(t.ajustements_coffre) ? ligne('Ajustements du coffre', t.ajustements_coffre, signe(t.ajustements_coffre)) : '') +
        ligne('Ventes − achats − dépenses', t.brut, signe(t.brut)) +
        ligne('Dépenses à venir (clôture)', -nb(t.a_payer_cloture), nb(t.a_payer_cloture) ? 'negatif' : '') +
        ligne('Coffre après clôture', t.tresorerie_apres_cloture, signe(t.tresorerie_apres_cloture)) }) +
      carte('VENTES & BÉNÉFICE BRUT', t.ventes, { detail:
        ligne('Bénéfice brut', t.brut, signe(t.brut)) +
        (cible ? '<div class="jauge" title="' + Math.round(pct) + ' % du minimum"><div style="width:' + pct + '%"></div></div>' + ligne('Minimum visé', cible) : '') }) +
      carte('ACHATS & DÉPENSES', nb(t.achats) + nb(t.depenses), { detail:
        ligne('Achats et rachats', t.achats) + ligne('Dépenses diverses', t.depenses) }) +
      carte('CHARGES FIXES', t.charges_fixes, { detail: ligne('Loyer', loyer) + ligne('Citoyenneté', nb(t.charges_fixes) - loyer) }) +
      carte('SALAIRES', t.salaires, { detail: ligne('dont parts des vendeurs', t.prime) + ligne('dont propriétaire', nb(t.salaires) - nb(t.prime) - (t.employes || []).reduce((s, e) => s + nb(e.base), 0)) }) +
      carte('TAXE' + (t.taux_taxe ? ' (' + Math.round(t.taux_taxe * 100) + ' %)' : ''), t.taxe, { detail: ligne('Bénéfice avant taxe', t.benefice, signe(t.benefice)) }) +
      carte('SOLDE SEMAINE', t.solde, { signe: true, detail: ligne('Après charges, salaires et taxe') });

    $('t-employes').innerHTML = t.employes.length ? t.employes.map(e =>
      '<tr><td>' + echapper(e.nom) + (e.proprietaire ? ' <span class="discret petit-texte">(propriétaire)</span>' : '') + '</td><td class="discret">' + echapper(e.role) + '</td><td class="num">' + chiffre(e.ventes) +
      '</td><td class="num">' + e.potions_fabriquees + '</td><td class="num">' + chiffre(e.base) + '</td><td class="num">' + chiffre(e.prime) +
      '</td><td class="num chiffre">' + chiffre(e.salaire) + '</td></tr>').join('')
      : '<tr><td colspan="7" class="vide">Aucun employé actif.</td></tr>';
    $('t-regle').textContent = 'Montants en ' + (S.donnees.parametres.monnaie || 'septims') + '. Chaque vendeur reçoit son salaire de base + ' + Math.round(nb(t.taux_prime) * 100) + ' % de ses propres ventes ; la propriétaire reçoit tout le reste du solde de la semaine (après charges, vendeurs et taxe).';

    $('d-liste').innerHTML =
      t.liste_charges.map(c => '<tr class="auto"><td>' + echapper(c.libelle) + '</td><td>automatique</td><td class="num">' + monnaie(c.montant) + '</td></tr>').join('') +
      t.liste_depenses.map(d =>
        '<tr><td>' + echapper(d.libelle) + '</td><td class="discret">' + echapper(d.employe) + '</td><td class="num chiffre">' + monnaie(d.montant) + '</td></tr>').join('');

    $('t-cloturer').textContent = 'Clore la semaine ' + t.semaine;
    afficherCoffre();
    afficherPrime();
  }

  async function ajouterDepense() {
    if (!exigerEmploye()) return;
    const libelle = $('d-libelle').value.trim(), montant = nb($('d-montant').value);
    if (!libelle || montant <= 0) return toast('Indiquez un motif et un montant positif.', 'erreur');
    const ok = await agir('ajouterDepense', [{ employe: employe(), libelle, montant }], 'Dépense notée : ' + libelle);
    if (ok) { $('d-libelle').value = ''; $('d-montant').value = ''; }
  }

  // ---------- Ajustement du coffre (intendants) ----------
  function afficherCoffre() {
    const t = S.donnees.tresorerie;
    $('aj-actuel').textContent = monnaie(t.tresorerie);
    majEcartCoffre();
    const l = S.donnees.ajustements_coffre || [];
    $('aj-liste').innerHTML = l.length ? l.map(a => {
      const e = nb(a.ecart);
      return '<tr><td class="discret">' + echapper(a.date) + '</td><td>' + echapper(a.motif || 'Ajustement') +
        '<div class="discret petit-texte">par ' + echapper(a.employe) + ' · ' + monnaie(a.ancien) + ' → ' + monnaie(a.nouveau) + '</div></td>' +
        '<td class="num chiffre ' + (e >= 0 ? 'positif' : 'negatif') + '">' + (e > 0 ? '+' : '−') + monnaie(Math.abs(e)) + '</td></tr>';
    }).join('') : '<tr><td class="vide">Aucun ajustement pour l\'instant.</td></tr>';
  }

  function majEcartCoffre() {
    const v = $('aj-montant').value.trim();
    if (!S.donnees || v === '') { $('aj-ecart').textContent = ''; return; }
    const e = Math.round(nb(v) - nb(S.donnees.tresorerie.tresorerie));
    $('aj-ecart').textContent = e ? 'Écart : ' + (e > 0 ? '+' : '−') + monnaie(Math.abs(e)) : 'Aucun écart avec le registre.';
  }

  async function ajusterCoffre() {
    if (!exigerEmploye()) return;
    const v = $('aj-montant').value.trim();
    if (v === '') return toast('Indiquez le montant réellement présent dans le coffre.', 'erreur');
    const reel = Math.round(nb(v)), avant = nb(S.donnees.tresorerie.tresorerie);
    if (reel === avant) return toast('Le coffre contient déjà ' + monnaie(reel) + '.', 'erreur');
    if (!confirm('Passer le coffre de ' + monnaie(avant) + ' à ' + monnaie(reel) + ' ?')) return;
    const ok = await agir('ajusterCoffre', [{ employe: employe(), montant_reel: reel, motif: $('aj-motif').value.trim() }],
      'Coffre ajusté : ' + monnaie(reel) + '.', 'Le trésorier recompte…');
    if (ok) { $('aj-montant').value = ''; $('aj-motif').value = ''; majEcartCoffre(); }
  }

  async function cloturer() {
    if (!exigerEmploye()) return;
    const t = S.donnees.tresorerie;
    if (!confirm('Clore la semaine ' + t.semaine + (t.periode ? ' (' + t.periode + ')' : '') + ' ?\n\nBénéfice brut : ' + monnaie(t.brut) +
      '\nSalaires : ' + monnaie(t.salaires) + '\nSolde : ' + monnaie(t.solde) + '\n\nCette action est définitive.')) return;
    await agir('cloturerSemaine', [employe()], 'Semaine ' + t.semaine + ' close. Une nouvelle page du registre s\'ouvre.', 'Le scribe fige les comptes…');
  }

  // ============================================================
  //  MISSIONS & CONTRATS
  // ============================================================
  const STATUTS_M = ['À faire', 'En cours', 'Fait'];
  const STATUTS_K = ['En attente', 'Conclu', 'Refusé'];

  function optionsEmployes(actuel) {
    return '<option value="">— personne —</option>' + S.donnees.employes.map(e =>
      '<option value="' + echapper(e.nom) + '"' + (e.nom === actuel ? ' selected' : '') + '>' + echapper(e.nom) + '</option>').join('');
  }

  function afficherMissions() {
    const toutes = S.donnees.missions || [];
    const moi = employe();
    const f = S.filtreMissions;
    const liste = toutes.filter(m =>
      !f || (f === 'ouvertes' && m.statut !== 'Fait') || (f === 'miennes' && moi && m.assigne === moi && m.statut !== 'Fait') || (f === 'Fait' && m.statut === 'Fait'));
    const categories = [];
    toutes.forEach(m => { if (categories.indexOf(m.categorie) < 0) categories.push(m.categorie); });
    $('m-categories').innerHTML = categories.map(c => '<option value="' + echapper(c) + '">').join('');
    const avant = $('m-assigne').value;
    $('m-assigne').innerHTML = optionsEmployes(avant);

    const faites = toutes.filter(m => m.statut === 'Fait').length;
    $('m-liste').innerHTML = (toutes.length ? '<div class="discret petit-texte" style="margin-bottom:10px">' + faites + ' / ' + toutes.length + ' missions accomplies</div>' +
      '<div class="jauge" style="margin:-4px 0 14px"><div style="width:' + (toutes.length ? faites / toutes.length * 100 : 0) + '%"></div></div>' : '') +
      (liste.length ? categories.filter(c => liste.some(m => m.categorie === c)).map(c =>
        '<h3 class="categorie-mission">' + echapper(c) + '</h3><ul class="missions">' +
        liste.filter(m => m.categorie === c).map(m =>
          '<li class="mission s-' + (STATUTS_M.indexOf(m.statut) + 1) + '">' +
          '<button class="statut-mission" data-id="' + echapper(m.id) + '" title="Changer le statut (À faire → En cours → Fait)">' + (m.statut === 'Fait' ? '✓' : m.statut === 'En cours' ? '◐' : '') + '</button>' +
          '<span class="titre-mission">' + echapper(m.titre) + '<span class="discret petit-texte"> · ' + echapper(m.statut) + '</span></span>' +
          '<select class="assigne-mission" data-id="' + echapper(m.id) + '" aria-label="Attribuer à">' + optionsEmployes(m.assigne) + '</select>' +
          '<button class="supprimer" data-suppr-mission="' + echapper(m.id) + '" title="Supprimer">✕</button></li>').join('') + '</ul>').join('')
        : '<p class="vide">Aucune mission ici. Profitez-en pour faire une pause au coin du feu.</p>');

    $('m-liste').querySelectorAll('.statut-mission').forEach(b => b.onclick = () => {
      const m = toutes.find(x => String(x.id) === b.dataset.id);
      const suivant = STATUTS_M[(STATUTS_M.indexOf(m.statut) + 1) % STATUTS_M.length];
      sauverMission(Object.assign({}, m, { statut: suivant }), suivant === 'Fait' ? 'Mission accomplie !' : 'Mission : ' + suivant);
    });
    $('m-liste').querySelectorAll('.assigne-mission').forEach(s => s.onchange = () => {
      const m = toutes.find(x => String(x.id) === s.dataset.id);
      sauverMission(Object.assign({}, m, { assigne: s.value }), s.value ? 'Mission confiée à ' + s.value : 'Mission sans responsable');
    });
    $('m-liste').querySelectorAll('[data-suppr-mission]').forEach(b => b.onclick = () => {
      if (!exigerEmploye() || !confirm('Supprimer cette mission ?')) return;
      agirDiscret('supprimerElement', ['Missions', b.dataset.supprMission, employe()], 'Mission supprimée.');
    });

    afficherContrats();
  }

  function sauverMission(m, message) {
    if (!exigerEmploye()) return afficherMissions();
    return agirDiscret('enregistrerMission', [Object.assign({}, m, { employe: employe() })], message);
  }

  async function ajouterMission() {
    if (!exigerEmploye()) return;
    const titre = $('m-titre').value.trim();
    if (!titre) return toast('Décrivez la mission.', 'erreur');
    const ok = await agirDiscret('enregistrerMission', [{ employe: employe(), categorie: $('m-categorie').value.trim() || 'Divers', titre, assigne: $('m-assigne').value }], 'Mission ajoutée au tableau.');
    if (ok) $('m-titre').value = '';
  }

  function afficherContrats() {
    const liste = S.donnees.contrats || [];
    $('k-liste').innerHTML = liste.length ? liste.map(k =>
      '<div class="contrat c-' + echapper(k.statut).replace(/\s/g, '') + '">' +
      '<div class="contrat-tete"><span class="etiquette ' + (k.type === 'Vente' ? 'ok' : 'Spécial') + '">' + echapper(k.type) + '</span>' +
      '<b>' + echapper(k.nom) + '</b><button class="supprimer" data-suppr-contrat="' + echapper(k.id) + '" title="Supprimer">✕</button></div>' +
      '<div class="discret">' + echapper(k.demande || '—') + (k.prix ? ' · <span class="chiffre">' + echapper(k.prix) + '</span>' : '') + '</div>' +
      '<select class="statut-contrat" data-id="' + echapper(k.id) + '" aria-label="Statut du contrat">' +
      STATUTS_K.map(s => '<option' + (s === k.statut ? ' selected' : '') + '>' + s + '</option>').join('') + '</select>' +
      '</div>').join('') : '<p class="vide">Aucun contrat pour le moment.</p>';
    $('k-liste').querySelectorAll('.statut-contrat').forEach(s => s.onchange = () => {
      if (!exigerEmploye()) return afficherContrats();
      const k = liste.find(x => String(x.id) === s.dataset.id);
      agirDiscret('enregistrerContrat', [Object.assign({}, k, { statut: s.value, employe: employe(),
        date: s.value === 'Conclu' && !k.date ? new Date().toLocaleDateString('fr-FR') : k.date })], 'Contrat ' + s.value.toLowerCase() + ' : ' + k.nom);
    });
    $('k-liste').querySelectorAll('[data-suppr-contrat]').forEach(b => b.onclick = () => {
      if (!exigerEmploye() || !confirm('Supprimer ce contrat ?')) return;
      agirDiscret('supprimerElement', ['Contrats', b.dataset.supprContrat, employe()], 'Contrat supprimé.');
    });
  }

  async function ajouterContrat() {
    if (!exigerEmploye()) return;
    const nom = $('k-nom').value.trim();
    if (!nom) return toast('Indiquez avec qui est passé le contrat.', 'erreur');
    const ok = await agirDiscret('enregistrerContrat', [{ employe: employe(), type: $('k-type').value, nom, demande: $('k-demande').value.trim(), prix: $('k-prix').value.trim() }], 'Contrat ajouté.');
    if (ok) { $('k-nom').value = ''; $('k-demande').value = ''; $('k-prix').value = ''; }
  }

  // ============================================================
  //  CLIENTÈLE
  // ============================================================
  function afficherClientele() {
    const cl = S.donnees.clientele || { carnet: [], inconnus: [] };
    const filtre = $('cl-recherche').value.trim().toLowerCase();
    const liste = cl.carnet.filter(c => !filtre || String(c.nom).toLowerCase().includes(filtre) || String(c.type).toLowerCase().includes(filtre))
      .sort((a, b) => b.total - a.total || String(a.nom).localeCompare(b.nom));
    $('cl-table').innerHTML = liste.length ? liste.map(c =>
      '<tr><td><b>' + echapper(c.nom) + '</b>' + (c.note ? '<div class="discret petit-texte">' + echapper(c.note) + '</div>' : '') + '</td>' +
      '<td class="discret">' + echapper(c.type || '—') + '</td>' +
      '<td class="num">' + (nb(c.remise_pct) ? '<span class="etiquette ok">−' + chiffre(c.remise_pct) + ' %</span>' : '–') + '</td>' +
      '<td class="num chiffre">' + monnaie(c.total) + '</td><td class="num">' + c.visites + '</td>' +
      '<td class="discret">' + echapper(c.derniere || '—') + '</td>' +
      '<td style="white-space:nowrap"><button class="bouton fantome petit" data-modif-client="' + echapper(c.nom) + '">Modifier</button> ' +
      '<button class="supprimer" data-retirer-client="' + echapper(c.nom) + '" title="Retirer du carnet">✕</button></td></tr>').join('')
      : '<tr><td colspan="7" class="vide">' + (filtre ? 'Aucun client ne correspond.' : 'Le carnet est vide.') + '</td></tr>';
    $('cl-table').querySelectorAll('[data-modif-client]').forEach(b => b.onclick = () => editerClient(cl.carnet.find(c => c.nom === b.dataset.modifClient)));
    $('cl-table').querySelectorAll('[data-retirer-client]').forEach(b => b.onclick = () => {
      if (!exigerEmploye() || !confirm('Retirer « ' + b.dataset.retirerClient + ' » du carnet ?\nSes ventes passées restent dans l\'historique.')) return;
      agirDiscret('retirerClient', [b.dataset.retirerClient, employe()], 'Client retiré du carnet.');
    });

    $('cl-inconnus').innerHTML = cl.inconnus.length ? cl.inconnus.slice(0, 12).map(c =>
      '<tr><td>' + echapper(c.nom) + '<div class="discret petit-texte">' + c.visites + ' visite(s) · ' + monnaie(c.total) + '</div></td>' +
      '<td class="num"><button class="bouton fantome petit" data-inscrire="' + echapper(c.nom) + '">+ Inscrire</button></td></tr>').join('')
      : '<tr><td class="vide">Tous les acheteurs nommés sont déjà dans le carnet.</td></tr>';
    $('cl-inconnus').querySelectorAll('[data-inscrire]').forEach(b => b.onclick = () => {
      editerClient(null); $('cl-nom').value = b.dataset.inscrire; $('cl-type').focus();
    });
  }

  function editerClient(c) {
    S.clientEdite = c ? c.nom : null;
    $('cl-titre-form').textContent = c ? 'Modifier « ' + c.nom + ' »' : 'Nouveau client';
    $('cl-nom').value = c ? c.nom : '';
    $('cl-type').value = c ? (c.type || '') : '';
    $('cl-remise').value = c ? nb(c.remise_pct) : 0;
    $('cl-note').value = c ? (c.note || '') : '';
    $('cl-enregistrer').textContent = c ? 'Enregistrer' : 'Inscrire au carnet';
    $('cl-annuler').style.display = c ? '' : 'none';
    if (c) $('cl-nom').focus();
  }

  async function enregistrerClientForm() {
    if (!exigerEmploye()) return;
    const nom = $('cl-nom').value.trim();
    if (!nom) return toast('Le nom du client est obligatoire.', 'erreur');
    const ok = await agir('enregistrerClient', [{ employe: employe(), ancien_nom: S.clientEdite || '', nom, type: $('cl-type').value.trim(),
      remise_pct: nb($('cl-remise').value), note: $('cl-note').value.trim() }], S.clientEdite ? 'Fiche client mise à jour.' : nom + ' inscrit au carnet.');
    if (ok) editerClient(null);
  }

  // ============================================================
  //  STATISTIQUES
  // ============================================================
  async function chargerStats() {
    if (S.stats) return dessinerStats();
    try { S.stats = await api('getStatistiques'); S.detail = null; dessinerStats(); }
    catch (e) { toast(e.message || String(e), 'erreur'); }
  }

  const compact = v => Math.abs(v) >= 1000 ? Math.round(v / 1000).toLocaleString('fr-FR') + 'k' : chiffre(Math.round(v));

  function dessinerStats() {
    const st = S.stats, a = st[S.periodeStats];
    const carte = (titre, valeur, sous, classe) =>
      '<div class="carte ' + (classe || '') + '"><span class="titre">' + titre + '</span><span class="chiffre">' + valeur + '<small>' + sous + '</small></span></div>';
    const vedette = a.produits[0], meilleur = a.vendeurs[0];
    $('s-cartes').innerHTML =
      carte('CHIFFRE D\'AFFAIRES', chiffre(a.ca), S.donnees.parametres.monnaie || 'septims', 'mise-en-avant') +
      carte('VENTES', a.nb_ventes, 'passages en caisse') +
      carte('PANIER MOYEN', a.nb_ventes ? chiffre(Math.round(a.ca / a.nb_ventes)) : '–', S.donnees.parametres.monnaie || 'septims') +
      carte('PRODUIT VEDETTE', vedette ? echapper(icone(produit(vedette.nom)) + vedette.nom) : '–', vedette ? vedette.quantite + ' vendus' : '', 'texte') +
      carte('MEILLEUR VENDEUR', meilleur ? echapper(meilleur.nom) : '–', meilleur ? monnaie(meilleur.ca) : '', 'texte');

    const pts = st.semaines.map(w => ({ label: 'Sem. ' + w.semaine + (w.provisoire ? ' (en cours)' : ''), court: 'S' + w.semaine, periode: w.periode, provisoire: w.provisoire }));
    graphiqueLigne($('s-coffre'), pts.map((p, i) => Object.assign({ valeur: st.semaines[i].coffre }, p)));
    graphiqueColonnes($('s-ventes'), pts.map((p, i) => Object.assign({ valeur: st.semaines[i].ventes }, p)));

    barres($('s-produits'), a.produits.map(p => ({ nom: icone(produit(p.nom)) + p.nom, valeur: p.ca, detail: p.quantite + ' vendus' })), 'Aucune vente sur cette période.');
    barres($('s-clients'), a.clients.map(c => ({ nom: c.nom, valeur: c.ca, detail: '' })), 'Aucune vente à un client nommé sur cette période.');

    $('s-vendeurs').innerHTML = S.donnees.employes.length ? S.donnees.employes.map(e => {
      const v = a.vendeurs.find(x => x.nom === e.nom) || { ca: 0, ventes: 0 };
      const f = a.fabrication.find(x => x.nom === e.nom);
      return '<tr><td>' + echapper(e.nom) + '<div class="discret petit-texte">' + echapper([e.role, e.grade].filter(Boolean).join(' · ')) +
          (e.a_mot_de_passe ? '' : ' · <span class="negatif">sans mot de passe</span>') + '</div></td>' +
        '<td class="num chiffre">' + monnaie(v.ca) + '</td><td class="num">' + v.ventes + '</td>' +
        '<td class="num">' + (v.ventes ? monnaie(Math.round(v.ca / v.ventes)) : '−') + '</td><td class="num">' + (f ? f.quantite : 0) + '</td>' +
        '<td style="white-space:nowrap;text-align:right"><button class="bouton fantome petit" data-modif-compagnon="' + echapper(e.nom) + '">Modifier</button> ' +
        '<button class="supprimer" data-retirer-compagnon="' + echapper(e.nom) + '" title="Retirer ' + echapper(e.nom) + '">✕</button></td></tr>';
    }).join('') : '<tr><td colspan="6" class="vide">Aucun compagnon : ajoutez-en un avec le bouton ci-dessus.</td></tr>';
    $('s-vendeurs').querySelectorAll('[data-modif-compagnon]').forEach(b => b.onclick = () =>
      editerCompagnon(S.donnees.employes.find(e => e.nom === b.dataset.modifCompagnon)));
    $('s-vendeurs').querySelectorAll('[data-retirer-compagnon]').forEach(b => b.onclick = () => retirerCompagnon(b.dataset.retirerCompagnon));
    preparerDetailSemaine();
    remplirParamsFinanciers();
  }

  // ---------- Détail d'une semaine ----------
  function preparerDetailSemaine() {
    const sel = $('d-semaine'), avant = sel.value;
    const sem = S.stats.semaines.slice().reverse();
    sel.innerHTML = sem.map(w => '<option value="' + w.semaine + '">Semaine ' + w.semaine +
      (w.periode ? ' · ' + echapper(w.periode) : '') + (w.provisoire ? ' (en cours)' : '') + '</option>').join('');
    sel.value = sem.some(w => String(w.semaine) === avant) ? avant : (sem[0] ? String(sem[0].semaine) : '');
    if (!S.detail || String(S.detail.semaine) !== sel.value) chargerDetailSemaine(); else dessinerDetailSemaine();
  }

  async function chargerDetailSemaine() {
    const n = nb($('d-semaine').value);
    if (!n) return;
    $('d-jours').innerHTML = '<p class="vide">Ouverture du registre…</p>';
    $('d-resume').innerHTML = '';
    try { S.detail = await api('getDetailSemaine', n); dessinerDetailSemaine(); }
    catch (e) { $('d-jours').innerHTML = ''; toast(e && e.message ? e.message : String(e), 'erreur'); }
  }

  function dessinerDetailSemaine() {
    const d = S.detail;
    if (!d) return;
    const es = $('d-employe'), choisi = es.value;
    const noms = [...new Set(d.jours.flatMap(j => j.operations.map(o => o.employe)).filter(Boolean))].sort();
    es.innerHTML = '<option value="">Tous les vendeurs</option>' + noms.map(n => '<option value="' + echapper(n) + '">' + echapper(n) + '</option>').join('');
    es.value = noms.includes(choisi) ? choisi : '';
    const f = es.value;

    const parVendeur = {};
    const fiche = nom => parVendeur[nom] = parVendeur[nom] || { nom, ca: 0, nb: 0, dep: 0 };
    let totalVentes = 0, totalDepenses = 0, totalAchats = 0, nbVentes = 0;
    const jours = d.jours.map(j => {
      const ops = j.operations.filter(o => !f || o.employe === f);
      let ventes = 0, depenses = 0, achats = 0, nb = 0;
      ops.forEach(o => {
        if (o.type === 'depense') { depenses += o.total; fiche(o.employe).dep += o.total; }
        else if (o.type === 'achat') { if (!o.annulee) { achats += o.total; fiche(o.employe).dep += o.total; } }
        else if (!o.annulee) { ventes += o.total; nb++; const p = fiche(o.employe); p.ca += o.total; p.nb++; }
      });
      totalVentes += ventes; totalDepenses += depenses; totalAchats += achats; nbVentes += nb;
      return { libelle: j.libelle, ops, nb, ventes, depenses, achats };
    }).filter(j => j.ops.length);
    const avecDep = jours.some(j => j.depenses > 0 || j.ops.some(o => o.type === 'achat'));

    const pluriel = n => n + ' vente' + (n > 1 ? 's' : '');
    $('d-resume').innerHTML = jours.length ? '<div class="detail-resume">' +
      '<span class="pastille">' + pluriel(nbVentes) + '</span>' +
      '<span class="pastille">Ventes <b>' + monnaie(totalVentes) + '</b></span>' +
      (jours.some(j => j.ops.some(o => o.type === 'achat')) ? '<span class="pastille">Achats <b class="depense">' + monnaie(totalAchats) + '</b></span>' : '') +
      (totalDepenses ? '<span class="pastille">Dépenses <b class="depense">' + monnaie(totalDepenses) + '</b></span>' : '') +
      (f ? '' : Object.keys(parVendeur).map(k => parVendeur[k]).sort((a, b) => b.ca - a.ca)
        .map(p => '<span class="pastille">' + echapper(p.nom) + ' · <b>' + monnaie(p.ca) + '</b> <span class="discret">(' + p.nb + ')</span>' +
          (p.dep ? ' · <b class="depense">−' + monnaie(p.dep) + '</b>' : '') + '</span>').join('')) +
      '</div>' : '';

    const ligneVente = o => '<tr' + (o.annulee ? ' class="annulee"' : '') + '>' +
      '<td>' + echapper(o.employe) + '</td>' +
      '<td>' + (o.client ? echapper(o.client) : '<span class="discret">—</span>') + '</td>' +
      '<td class="produits">' + (o.lignes.some(l => l.produit)
        ? o.lignes.filter(l => l.produit).map(l => nomAffiche(l.produit) + ' <span class="discret">×' + chiffre(l.quantite) + '</span>').join(', ')
        : '<span class="discret">Non détaillé</span>') + '</td>' +
      '<td class="num chiffre">' + monnaie(o.total) + (o.annulee ? ' <span class="etiquette alerte">Annulée</span>' : '') + '</td>' +
      (avecDep ? '<td class="num"></td>' : '') + '</tr>';
    const ligneAchat = o => '<tr class="ligne-depense' + (o.annulee ? ' annulee' : '') + '">' +
      '<td>' + echapper(o.employe) + '</td>' +
      '<td>' + (o.client ? echapper(o.client) : '<span class="discret">—</span>') + '</td>' +
      '<td class="produits"><span class="discret">' + (o.sous_type === 'RACHAT' ? 'Rachat' : 'Achat') + ' :</span> ' +
      o.lignes.filter(l => l.produit).map(l => nomAffiche(l.produit) + ' <span class="discret">×' + chiffre(l.quantite) + '</span>').join(', ') + '</td>' +
      '<td class="num"></td>' +
      '<td class="num chiffre depense">' + (o.total ? '−' + monnaie(o.total) : '<span class="discret">gratuit</span>') + (o.annulee ? ' <span class="etiquette alerte">Annulé</span>' : '') + '</td></tr>';
    const ligneDepense = o => '<tr class="ligne-depense">' +
      '<td>' + echapper(o.employe) + '</td>' +
      '<td><span class="discret">—</span></td>' +
      '<td class="produits"><span class="discret">Dépense :</span> ' + echapper(o.libelle) + '</td>' +
      '<td class="num"></td>' +
      '<td class="num chiffre depense">−' + monnaie(o.total) + '</td></tr>';

    $('d-jours').innerHTML = jours.length ? jours.map(j =>
      '<details class="detail-jour" open><summary><span class="titre">' + echapper(j.libelle) + '</span>' +
      '<span class="discret">' + pluriel(j.nb) + (j.achats ? ' · achats <span class="depense">−' + monnaie(j.achats) + '</span>' : '') + (j.depenses ? ' · dépenses <span class="depense">−' + monnaie(j.depenses) + '</span>' : '') + '</span>' +
      '<span class="chiffre">' + monnaie(j.ventes) + '</span></summary>' +
      '<div class="tableau-wrap"><table><thead><tr><th>Vendeur</th><th>Client</th><th>Détail</th><th class="num">Vente</th>' +
      (avecDep ? '<th class="num">Dépense</th>' : '') + '</tr></thead><tbody>' +
      j.ops.map(o => o.type === 'depense' ? ligneDepense(o) : o.type === 'achat' ? ligneAchat(o) : ligneVente(o)).join('') +
      '</tbody></table></div></details>').join('')
      : '<p class="vide">Aucune vente ni dépense' + (f ? ' pour ' + echapper(f) : '') + ' cette semaine-là.</p>';
  }

  // ---------- Compagnons : ajout / modification / retrait ----------
  function editerCompagnon(e) {
    S.compagnonEdite = e ? e.nom : null;
    $('cp-form').hidden = false;
    $('cp-titre').textContent = e ? 'Modifier « ' + e.nom + ' »' : 'Nouveau compagnon';
    $('cp-nom').value = e ? e.nom : '';
    $('cp-role').value = e ? (e.role || '') : '';
    $('cp-salaire').value = e ? nb(e.salaire_base) : 0;
    $('cp-citoyennete').value = e ? nb(e.citoyennete) : 0;
    $('cp-grade').value = e && e.grade ? e.grade : 'Salarié';
    $('cp-mdp').value = '';
    $('cp-mdp').placeholder = e && e.a_mot_de_passe ? 'Laisser vide = inchangé' : 'À définir (4 caractères min.)';
    $('cp-enregistrer').textContent = e ? 'Enregistrer' : 'Ajouter';
    $('cp-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('cp-nom').focus();
  }

  function fermerCompagnon() {
    S.compagnonEdite = null;
    $('cp-form').hidden = true;
  }

  async function enregistrerCompagnonForm() {
    if (!exigerEmploye()) return;
    const nom = $('cp-nom').value.trim();
    if (!nom) return toast('Le nom du compagnon est obligatoire.', 'erreur');
    const ancien = S.compagnonEdite, moiMeme = ancien && ancien === employe();
    const ok = await agir('enregistrerCompagnon', [{ employe: employe(), ancien_nom: ancien || '', nom,
      role: $('cp-role').value.trim(), salaire_base: nb($('cp-salaire').value), citoyennete: nb($('cp-citoyennete').value),
      grade: $('cp-grade').value, mot_de_passe: $('cp-mdp').value }],
      ancien ? 'Fiche de ' + nom + ' mise à jour.' : nom + ' rejoint l\'officine.');
    if (!ok) return;
    if (moiMeme) { $('choix-employe').value = nom; stockerLocal('alchimie-employe', nom); }
    fermerCompagnon();
    chargerStats();
  }

  async function retirerCompagnon(nom) {
    if (!exigerEmploye()) return;
    if (nom === employe()) return toast('Vous ne pouvez pas vous retirer vous-même.', 'erreur');
    if (!confirm('Retirer ' + nom + ' de l\'officine ?\nSes ventes et préparations passées restent dans l\'historique.')) return;
    const ok = await agir('retirerCompagnon', [employe(), nom], nom + ' a quitté l\'officine.');
    if (!ok) return;
    if (S.compagnonEdite === nom) fermerCompagnon();
    chargerStats();
  }

  // ---------- Bilan de la semaine en image (.jpeg) ----------
  async function telechargerBilan() {
    const d = S.detail;
    if (!d || !d.bilan) return toast('Choisissez d\'abord une semaine.', 'erreur');
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}
    const b = d.bilan;
    const C = { fond: '#0d0b10', carte: '#17141c', trait: '#3a3145', or: '#c9a54c', orPale: '#e6cc84', encre: '#e4d7b6',
      douce: '#a89c84', vert: '#6fcf8a', sang: '#d06a5e' };
    const TITRE = "'Cinzel', Georgia, serif", TEXTE = "'Cormorant Garamond', Georgia, serif";
    const somme = l => l.reduce((s, x) => s + nb(x.montant !== undefined ? x.montant : x.total), 0);
    const citoyennete = somme(b.citoyennete);
    const tauxTaxe = nb(b.taux_taxe) > 1 ? nb(b.taux_taxe) : nb(b.taux_taxe) * 100;

    // Contenu : h = titre de section, l = ligne, p = sous-ligne, s = séparateur
    const L = [];
    L.push({ k: 'h', t: 'Recettes' });
    L.push({ k: 'l', t: 'Ventes de la semaine', v: b.ventes });
    L.push({ k: 'h', t: 'Dépenses' });
    if (nb(b.achats)) L.push({ k: 'l', t: 'Achats d\'ingrédients', v: -nb(b.achats) });
    L.push({ k: 'l', t: 'Dépenses diverses', v: -nb(b.depenses) });
    L.push({ k: 'l', t: 'Loyer', v: -nb(b.loyer) });
    L.push({ k: 'l', t: 'Citoyenneté', v: -citoyennete });
    b.citoyennete.filter(c => c.nom).forEach(c => L.push({ k: 'p', t: c.nom, v: -nb(c.montant) }));
    L.push({ k: 'l', t: 'Salaires (vendeurs et propriétaire)', v: -nb(b.total_salaires) });
    b.salaires.forEach(s => L.push({ k: 'p', v: -nb(s.total),
      t: s.nom + (s.base !== undefined ? ' · base ' + chiffre(s.base) + ' + part ' + chiffre(s.prime) : '') }));
    L.push({ k: 's' });
    L.push({ k: 'l', t: 'Bénéfice avant taxe', v: b.benefice, gras: true });
    L.push({ k: 'l', t: 'Taxe' + (tauxTaxe ? ' (' + chiffre(Math.round(tauxTaxe)) + ' %)' : ''), v: -nb(b.taxe) });

    const H_LIGNE = { h: 58, l: 38, p: 28, s: 26 };
    const W = 900, M = 32, P = 72, ECH = 2;
    const H = 230 + L.reduce((s, x) => s + H_LIGNE[x.k], 0) + 150 + 70;
    const cv = document.createElement('canvas');
    cv.width = W * ECH; cv.height = H * ECH;
    const g = cv.getContext('2d');
    g.scale(ECH, ECH);

    // Fond + carte
    g.fillStyle = C.fond; g.fillRect(0, 0, W, H);
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    rr(M, M, W - 2 * M, H - 2 * M, 18); g.fillStyle = C.carte; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = C.or; g.stroke();
    rr(M + 8, M + 8, W - 2 * M - 16, H - 2 * M - 16, 12); g.lineWidth = 0.6; g.strokeStyle = C.trait; g.stroke();

    const montant = v => (nb(v) < 0 ? '−' : '') + monnaie(Math.abs(nb(v)));
    g.textBaseline = 'alphabetic';

    // En-tête
    g.textAlign = 'center';
    g.fillStyle = C.orPale; g.font = '700 34px ' + TITRE;
    g.fillText(S.donnees.parametres.nom_boutique || 'Méréva Alchimie', W / 2, 112);
    g.fillStyle = C.encre; g.font = '600 26px ' + TEXTE;
    g.fillText('Bilan de la semaine ' + d.semaine, W / 2, 152);
    g.fillStyle = C.douce; g.font = 'italic 20px ' + TEXTE;
    g.fillText((b.periode || '') + (b.provisoire ? ' · semaine en cours (provisoire)' : ' · semaine clôturée'), W / 2, 182);
    g.strokeStyle = C.or; g.lineWidth = 1;
    g.beginPath(); g.moveTo(W / 2 - 120, 204); g.lineTo(W / 2 + 120, 204); g.stroke();

    // Lignes
    let y = 230;
    L.forEach(x => {
      const h = H_LIGNE[x.k];
      if (x.k === 'h') {
        g.textAlign = 'left'; g.fillStyle = C.or; g.font = '700 17px ' + TITRE;
        g.fillText(x.t.toUpperCase(), P, y + 38);
        g.strokeStyle = C.trait; g.lineWidth = 1;
        g.beginPath(); g.moveTo(P, y + 48); g.lineTo(W - P, y + 48); g.stroke();
      } else if (x.k === 's') {
        g.strokeStyle = C.or; g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(P, y + 13); g.lineTo(W - P, y + 13); g.stroke();
      } else {
        const petit = x.k === 'p';
        g.textAlign = 'left';
        g.fillStyle = petit ? C.douce : C.encre;
        g.font = (petit ? 'italic 19px ' : (x.gras ? '700 23px ' : '500 23px ')) + TEXTE;
        g.fillText(x.t, P + (petit ? 22 : 0), y + h - 12);
        g.textAlign = 'right';
        g.fillStyle = petit ? C.douce : (nb(x.v) < 0 ? C.sang : (x.gras ? C.orPale : C.encre));
        g.font = (petit ? 'italic 19px ' : '700 23px ') + TEXTE;
        g.fillText(montant(x.v), W - P, y + h - 12);
      }
      y += h;
    });

    // Bénéfice net
    y += 24;
    rr(P - 16, y, W - 2 * P + 32, 96, 12);
    const positif = nb(b.solde) >= 0;
    g.fillStyle = positif ? 'rgba(111, 207, 138, .10)' : 'rgba(208, 106, 94, .12)'; g.fill();
    g.strokeStyle = positif ? C.vert : C.sang; g.lineWidth = 1.2; g.stroke();
    g.textAlign = 'left'; g.fillStyle = C.orPale; g.font = '700 22px ' + TITRE;
    g.fillText('BÉNÉFICE NET', P + 8, y + 58);
    g.textAlign = 'right'; g.fillStyle = positif ? C.vert : C.sang; g.font = '700 38px ' + TEXTE;
    g.fillText(montant(b.solde), W - P - 8, y + 62);

    // Pied
    const maintenant = new Date(), deux = n => ('0' + n).slice(-2);
    g.textAlign = 'center'; g.fillStyle = C.douce; g.font = 'italic 16px ' + TEXTE;
    g.fillText('Édité le ' + deux(maintenant.getDate()) + '/' + deux(maintenant.getMonth() + 1) + '/' + maintenant.getFullYear() +
      ' à ' + deux(maintenant.getHours()) + 'h' + deux(maintenant.getMinutes()) + (employe() ? ' par ' + employe() : ''), W / 2, H - M - 30);

    const lien = document.createElement('a');
    lien.href = cv.toDataURL('image/jpeg', 0.92);
    lien.download = 'bilan-semaine-' + d.semaine + '.jpeg';
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    toast('Bilan de la semaine ' + d.semaine + ' téléchargé.', 'succes');
  }

  // ---------- Part des vendeurs ----------
  /** Calcul identique au serveur : chaque vendeur touche pct % de ses ventes ; la propriétaire, tout le reste. */
  function calculPrime(pct) {
    const t = S.donnees.tresorerie, emps = t.employes || [];
    const vendeurs = emps.filter(e => !e.proprietaire);
    const parts = vendeurs.reduce((s, e) => s + Math.floor(Math.max(0, nb(e.ventes)) * pct / 100), 0);
    const bases = emps.reduce((s, e) => s + nb(e.base), 0);
    const avant = nb(t.brut) - nb(t.charges_fixes) - bases - parts;
    const taxe = Math.round(Math.max(0, avant) * nb(t.taux_taxe) * 100) / 100;
    const reste = Math.max(0, avant - taxe);
    const proprio = emps.find(e => e.proprietaire);
    return { parts, avant, taxe, reste, proprio, n: vendeurs.length, solde: proprio ? Math.min(0, avant - taxe) : avant - taxe };
  }

  function afficherPrime() {
    const t = S.donnees.tresorerie;
    const actuel = Math.round(nb(t.taux_prime) * 100);
    if (document.activeElement !== $('pr-taux') && document.activeElement !== $('pr-curseur')) {
      $('pr-taux').value = actuel; $('pr-curseur').value = actuel;
    }
    majPrime();
  }

  function majPrime() {
    const t = S.donnees.tresorerie;
    const actuel = Math.round(nb(t.taux_prime) * 100);
    const pct = Math.max(0, Math.min(100, Math.round(nb($('pr-taux').value))));
    const p = calculPrime(pct);
    const m = echapper(S.donnees.parametres.monnaie || 'septims');
    const intendant = document.body.classList.contains('intendant');
    const signe = v => (v >= 0 ? 'positif' : 'negatif');
    const ligne = (libelle, valeur, classe) => '<li><span>' + libelle + '</span><span class="chiffre ' + (classe || '') + '">' + valeur + '</span></li>';
    $('pr-lignes').innerHTML =
      ligne('Bénéfice brut <span class="discret petit-texte">(ventes − achats − dépenses)</span>', monnaie(t.brut), signe(nb(t.brut))) +
      ligne('Charges fixes <span class="discret petit-texte">(loyer, citoyenneté)</span>', monnaie(-nb(t.charges_fixes) || 0), nb(t.charges_fixes) ? 'negatif' : '') +
      ligne('Parts des vendeurs à ' + pct + ' % de leurs ventes', monnaie(-p.parts || 0), p.parts ? 'negatif' : '') +
      (p.taxe ? ligne('Taxe', monnaie(-p.taxe), 'negatif') : '') +
      ligne('Solde de la semaine <span class="discret petit-texte">(après le salaire de la propriétaire)</span>', monnaie(p.solde), signe(p.solde));
    $('pr-titre-part').textContent = 'Reste pour ' + (p.proprio ? p.proprio.nom : 'la propriétaire');
    $('pr-part').innerHTML = chiffre(p.reste) + ' <small>' + m + '</small>';
    let note = p.n ? p.n + ' vendeur' + (p.n > 1 ? 's' : '') + ' : chacun touche ' + pct + ' % de ce qu\'il a vendu lui-même cette semaine.' : 'Pas encore d\'autre vendeur que la propriétaire.';
    if (!p.proprio) note += ' Aucune propriétaire active (paramètre « proprietaire ») : le reste reste au coffre.';
    else if (p.avant - p.taxe < 0) note += ' La semaine est en perte : rien pour ' + p.proprio.nom + ', la perte sort du coffre.';
    if (pct !== actuel) note += ' Simulation à ' + pct + ' % (enregistré : ' + actuel + ' %).' + (intendant ? ' Cliquez sur « Appliquer » pour le garder.' : ' Seuls les intendants peuvent le changer.');
    else note += ' Les semaines déjà clôturées ne changent pas.';
    $('pr-note').textContent = note;
  }

  async function appliquerPrime() {
    if (!exigerEmploye()) return;
    const v = String($('pr-taux').value).trim();
    if (v === '' || nb(v) < 0 || nb(v) > 100) return toast('Le pourcentage doit être compris entre 0 et 100 %.', 'erreur');
    const pct = Math.round(nb(v));
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    const ok = await agir('modifierTauxPrime', [{ employe: employe(), taux_pct: pct }], 'Part des vendeurs réglée à ' + pct + ' % de leurs ventes.');
    if (ok) chargerStats();
  }

  // ---------- Charges & taxe ----------
  function remplirParamsFinanciers() {
    const champs = ['pf-loyer', 'pf-taxe', 'pf-citoyennete'];
    if (champs.some(id => document.activeElement === $(id))) return; // ne pas écraser une saisie en cours
    const p = S.donnees.parametres, emps = S.donnees.employes;
    $('pf-loyer').value = nb(p.loyer_hebdo);
    $('pf-taxe').value = Math.round(nb(p.taux_taxe) * 100);
    const valeurs = [...new Set(emps.map(e => nb(e.citoyennete)))];
    const variable = valeurs.length > 1;
    $('pf-citoyennete').value = valeurs.length === 1 ? valeurs[0] : '';
    $('pf-citoyennete').placeholder = variable ? 'Variable selon le compagnon' : '';
    $('pf-note').textContent = variable
      ? 'La citoyenneté diffère selon les compagnons (' + emps.map(e => e.nom + ' : ' + chiffre(nb(e.citoyennete))).join(', ') +
        '). Laissez le champ vide pour ne rien changer, ou saisissez un montant pour l\'appliquer à tous.'
      : 'La citoyenneté saisie s\'applique à tous les compagnons actifs. Les semaines déjà clôturées ne changent pas.';
  }

  async function enregistrerParamsFinanciers() {
    if (!exigerEmploye()) return;
    const loyer = $('pf-loyer').value.trim(), taxe = $('pf-taxe').value.trim(), cit = $('pf-citoyennete').value.trim();
    if (loyer === '' || nb(loyer) < 0) return toast('Indiquez un loyer positif ou nul.', 'erreur');
    if (taxe === '' || nb(taxe) < 0 || nb(taxe) > 100) return toast('La taxe doit être comprise entre 0 et 100 %.', 'erreur');
    if (cit !== '' && nb(cit) < 0) return toast('La citoyenneté ne peut pas être négative.', 'erreur');
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    const ok = await agir('modifierParametresFinanciers', [{ employe: employe(), loyer: nb(loyer), taxe_pct: nb(taxe),
      citoyennete: cit === '' ? null : nb(cit) }], 'Charges et taxe mises à jour.');
    if (ok) chargerStats();
  }

  /** Barres horizontales triées (une seule série : la couleur ne porte pas d'identité). */
  function barres(conteneur, lignes, vide) {
    const max = Math.max(1, ...lignes.map(l => l.valeur));
    conteneur.innerHTML = lignes.length ? '<ul class="barres">' + lignes.map(l =>
      '<li><span class="barre-nom">' + echapper(l.nom) + (l.detail ? ' <span class="discret petit-texte">· ' + echapper(l.detail) + '</span>' : '') + '</span>' +
      '<span class="barre-piste"><span class="barre-valeur" style="width:' + Math.max(1.5, l.valeur / max * 100) + '%"></span></span>' +
      '<span class="barre-chiffre chiffre">' + monnaie(l.valeur) + '</span></li>').join('') + '</ul>'
      : '<p class="vide">' + vide + '</p>';
  }

  function echelle(valeurs) {
    let min = Math.min(0, ...valeurs), max = Math.max(...valeurs, 1);
    const brut = (max - min) / 4, p = Math.pow(10, Math.floor(Math.log10(brut || 1)));
    const pas = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= brut) || brut;
    min = Math.floor(min / pas) * pas; max = Math.ceil(max / pas) * pas;
    const ticks = []; for (let v = min; v <= max + pas / 2; v += pas) ticks.push(Math.round(v));
    return { min, max, ticks };
  }

  const L = 600, H = 230, G = 52, D = 18, HAUT = 16, BAS = 30;

  function cadre(e, n) {
    const x = i => G + (n === 1 ? (L - G - D) / 2 : i * (L - G - D) / (n - 1));
    const y = v => HAUT + (1 - (v - e.min) / (e.max - e.min || 1)) * (H - HAUT - BAS);
    const grille = e.ticks.map(t => '<line class="grille" x1="' + G + '" x2="' + (L - D) + '" y1="' + y(t) + '" y2="' + y(t) + '"/>' +
      '<text class="axe" x="' + (G - 8) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + compact(t) + '</text>').join('');
    return { x, y, grille };
  }

  function graphiqueLigne(conteneur, pts) {
    const e = echelle(pts.map(p => p.valeur)), c = cadre(e, pts.length);
    const chemin = pts.map((p, i) => (i ? 'L' : 'M') + c.x(i).toFixed(1) + ' ' + c.y(p.valeur).toFixed(1)).join(' ');
    const aire = chemin + ' L' + c.x(pts.length - 1).toFixed(1) + ' ' + c.y(Math.max(e.min, 0)) + ' L' + c.x(0).toFixed(1) + ' ' + c.y(Math.max(e.min, 0)) + ' Z';
    const der = pts[pts.length - 1];
    conteneur.innerHTML = '<svg viewBox="0 0 ' + L + ' ' + H + '" role="img" aria-label="Évolution du coffre par semaine">' + c.grille +
      (pts.length > 1 ? '<path class="aire" d="' + aire + '"/><path class="ligne" d="' + chemin + '"/>' : '') +
      pts.map((p, i) => '<circle class="point' + (p.provisoire ? ' provisoire' : '') + '" cx="' + c.x(i) + '" cy="' + c.y(p.valeur) + '" r="4.5"/>' +
        '<text class="axe" x="' + c.x(i) + '" y="' + (H - 10) + '" text-anchor="middle">' + p.court + '</text>').join('') +
      '<text class="etiquette-fin" x="' + Math.min(c.x(pts.length - 1), L - D - 4) + '" y="' + (c.y(der.valeur) - 12) + '" text-anchor="end">' + monnaie(der.valeur) + '</text>' +
      pts.map((p, i) => '<rect class="zone" x="' + (c.x(i) - (L - G - D) / Math.max(pts.length, 2) / 2) + '" y="0" width="' + ((L - G - D) / Math.max(pts.length, 2)) + '" height="' + H + '" data-i="' + i + '"/>').join('') +
      '</svg>';
    brancherInfobulles(conteneur, pts, 'Coffre');
  }

  function graphiqueColonnes(conteneur, pts) {
    const e = echelle(pts.map(p => p.valeur)), n = pts.length;
    const pasX = (L - G - D) / n, larg = Math.min(24, pasX * .6);
    const y = v => HAUT + (1 - (v - e.min) / (e.max - e.min || 1)) * (H - HAUT - BAS);
    const grille = e.ticks.map(t => '<line class="grille" x1="' + G + '" x2="' + (L - D) + '" y1="' + y(t) + '" y2="' + y(t) + '"/>' +
      '<text class="axe" x="' + (G - 8) + '" y="' + (y(t) + 4) + '" text-anchor="end">' + compact(t) + '</text>').join('');
    const base = y(0);
    const col = (cx, v) => {
      const h = Math.max(0, base - y(v)), r = Math.min(4, h), x0 = cx - larg / 2;
      if (h <= 0) return '';
      return '<path d="M' + x0 + ' ' + base + 'V' + (base - h + r) + 'Q' + x0 + ' ' + (base - h) + ' ' + (x0 + r) + ' ' + (base - h) +
        'H' + (x0 + larg - r) + 'Q' + (x0 + larg) + ' ' + (base - h) + ' ' + (x0 + larg) + ' ' + (base - h + r) + 'V' + base + 'Z"/>';
    };
    const max = pts.reduce((m, p, i) => p.valeur > pts[m].valeur ? i : m, 0);
    conteneur.innerHTML = '<svg viewBox="0 0 ' + L + ' ' + H + '" role="img" aria-label="Ventes par semaine">' + grille +
      pts.map((p, i) => {
        const cx = G + pasX * (i + .5);
        return '<g class="colonne' + (p.provisoire ? ' provisoire' : '') + '">' + col(cx, p.valeur) + '</g>' +
          '<text class="axe" x="' + cx + '" y="' + (H - 10) + '" text-anchor="middle">' + p.court + '</text>' +
          (i === max && p.valeur > 0 ? '<text class="etiquette-fin" x="' + cx + '" y="' + (y(p.valeur) - 8) + '" text-anchor="middle">' + compact(p.valeur) + '</text>' : '') +
          '<rect class="zone" x="' + (G + pasX * i) + '" y="0" width="' + pasX + '" height="' + H + '" data-i="' + i + '"/>';
      }).join('') + '</svg>';
    brancherInfobulles(conteneur, pts, 'Ventes');
  }

  function brancherInfobulles(conteneur, pts, libelleValeur) {
    const bulle = $('infobulle');
    conteneur.querySelectorAll('.zone').forEach(z => {
      const montrer = ev => {
        const p = pts[+z.dataset.i];
        bulle.innerHTML = '<b>' + echapper(p.label) + '</b>' + (p.periode ? '<div class="discret">' + echapper(p.periode) + '</div>' : '') +
          '<div>' + libelleValeur + ' : <span class="chiffre">' + monnaie(p.valeur) + '</span></div>';
        bulle.style.display = 'block';
        const pt = ev.touches ? ev.touches[0] : ev;
        bulle.style.left = Math.min(window.innerWidth - bulle.offsetWidth - 12, pt.clientX + 14) + 'px';
        bulle.style.top = (pt.clientY - bulle.offsetHeight - 12) + 'px';
        conteneur.querySelectorAll('[data-actif]').forEach(n => n.removeAttribute('data-actif'));
        z.setAttribute('data-actif', '');
      };
      z.onmousemove = montrer; z.ontouchstart = montrer;
      z.onmouseleave = () => { bulle.style.display = 'none'; z.removeAttribute('data-actif'); };
    });
  }

  // ============================================================
  //  CHRONIQUES
  // ============================================================
  const LIBELLES = {
    VENTE: 'Vente', ACHAT: 'Achat', RACHAT: 'Rachat', FABRICATION: 'Préparation', CONSOMMATION: 'Ingrédient utilisé',
    'AJUSTEMENT+': 'Inventaire +', 'AJUSTEMENT-': 'Inventaire −'
  };
  const libelle = t => String(t).startsWith('ANNUL_') ? 'Annulation (' + (LIBELLES[t.slice(6)] || t.slice(6)) + ')' : (LIBELLES[t] || t);

  const MODIFIABLES = ['VENTE', 'ACHAT', 'RACHAT'];

  function afficherChroniques() {
    const j = S.donnees.journal || [];
    const annulees = new Set(j.filter(m => String(m.note).startsWith('Annulation de ')).map(m => String(m.note).slice(14)));
    const semaine = nb(S.donnees.tresorerie.semaine);
    $('c-journal').innerHTML = j.length ? j.map((m, i) => {
      const estAnnulation = String(m.type).startsWith('ANNUL_');
      const dejaAnnulee = annulees.has(String(m.id));
      const raison = estAnnulation ? 'Cette ligne est elle-même une annulation.'
        : dejaAnnulee ? 'Opération déjà annulée.'
        : nb(m.semaine) !== semaine ? 'Semaine clôturée : ce mouvement ne peut plus changer.' : '';
      const raisonModif = raison || (MODIFIABLES.includes(m.type) ? '' : 'Une préparation ou un inventaire ne se modifie pas : annulez-le puis refaites-le.');
      const action = (dejaAnnulee ? '<span class="etiquette">Annulée</span> ' : '') +
        '<button class="bouton fantome petit" data-modifier="' + i + '"' + (raisonModif ? ' disabled title="' + echapper(raisonModif) + '"' : ' title="Corriger la quantité, le prix, le vendeur…"') + '>Modifier</button> ' +
        '<button class="bouton danger petit" data-annuler="' + echapper(m.id) + '"' + (raison ? ' disabled title="' + echapper(raison) + '"' : ' title="Annule toute l\'opération (toutes ses lignes)"') + '>Annuler</button>';
      const q = nb(m.quantite);
      return '<tr><td class="discret">' + echapper(m.date) + '</td><td>' + echapper(libelle(m.type)) + '</td><td>' + (m.produit ? nomAffiche(m.produit) : '<span class="discret">' + echapper(libelleSansProduit(m)) + '</span>') +
        '</td><td class="num ' + (q >= 0 ? 'positif' : 'negatif') + '">' + (q > 0 ? '+' : '') + chiffre(q) +
        '</td><td class="num">' + (nb(m.montant) ? monnaie(m.montant) : '—') + '</td><td>' + echapper(m.employe) +
        '</td><td class="discret">' + echapper([m.tiers, m.note].filter(Boolean).join(' · ')) + '</td><td class="actions-mvt">' + action + '</td></tr>';
    }).join('') : '<tr><td colspan="8" class="vide">Le registre est encore vierge.</td></tr>';
    $('c-journal').querySelectorAll('[data-annuler]:not([disabled])').forEach(b => b.onclick = () => annuler(b.dataset.annuler));
    $('c-journal').querySelectorAll('[data-modifier]:not([disabled])').forEach(b => b.onclick = () => editerMouvement(j[+b.dataset.modifier]));

    if (S.historique) dessinerHistorique();
  }

  function editerMouvement(m) {
    if (!exigerEmploye()) return;
    const f = $('modale-mouvement'), avecProduit = !!m.produit;
    $('mm-resume').textContent = libelle(m.type) + ' du ' + m.date + ' · ' + (m.produit || libelleSansProduit(m).toLowerCase());
    $('mm-bloc-qte').hidden = !avecProduit;
    $('mm-bloc-pu').hidden = !avecProduit;
    $('mm-bloc-montant').hidden = avecProduit;
    $('mm-qte').value = Math.abs(nb(m.quantite));
    $('mm-pu').value = nb(m.prix_unitaire);
    $('mm-montant').value = nb(m.montant);
    const noms = S.donnees.employes.map(e => e.nom);
    if (m.employe && !noms.includes(m.employe)) noms.push(m.employe);
    $('mm-par').innerHTML = noms.map(n => '<option value="' + echapper(n) + '">' + echapper(n) + '</option>').join('');
    $('mm-par').value = m.employe || '';
    $('mm-tiers').value = m.tiers || '';
    $('mm-note').value = m.note || '';
    const majTotal = () => {
      if (!avecProduit) { $('mm-total').textContent = ''; return; }
      const avant = Math.abs(nb(m.quantite)), apres = nb($('mm-qte').value), ecart = apres - avant;
      const sens = m.type === 'VENTE' ? -ecart : ecart;
      $('mm-total').textContent = 'Nouveau montant : ' + monnaie(Math.round(apres * nb($('mm-pu').value) * 100) / 100) +
        (ecart ? ' · stock de ' + m.produit + ' ' + (sens > 0 ? '+' : '') + chiffre(sens) : '');
    };
    $('mm-qte').oninput = majTotal;
    $('mm-pu').oninput = majTotal;
    majTotal();
    const fermer = () => { f.hidden = true; document.removeEventListener('keydown', clavier); };
    const clavier = ev => { if (ev.key === 'Escape') fermer(); };
    $('mm-fermer').onclick = fermer;
    f.onclick = ev => { if (ev.target === f) fermer(); };
    $('mm-enregistrer').onclick = async () => {
      if (avecProduit && !(nb($('mm-qte').value) > 0)) return toast('La quantité doit être positive.', 'erreur');
      if (!avecProduit && nb($('mm-montant').value) < 0) return toast('Le montant ne peut pas être négatif.', 'erreur');
      const donnees = { employe: employe(), ligne: m.ligne, id: m.id, quantite: nb($('mm-qte').value), prix_unitaire: nb($('mm-pu').value),
        montant: nb($('mm-montant').value), par: $('mm-par').value, tiers: $('mm-tiers').value.trim(), note: $('mm-note').value.trim() };
      fermer();
      await agir('modifierMouvement', [donnees], 'Mouvement corrigé.', 'Le registre se corrige…');
    };
    document.addEventListener('keydown', clavier);
    f.hidden = false;
    (avecProduit ? $('mm-qte') : $('mm-montant')).focus();
  }

  async function chargerHistorique() {
    try { S.historique = await api('getHistorique'); dessinerHistorique(); }
    catch (e) { toast(e.message || String(e), 'erreur'); }
  }

  function dessinerHistorique() {
    const h = S.historique || [];
    $('c-semaines').innerHTML = h.length ? h.map(w =>
      '<tr><td class="chiffre">' + w.semaine + '</td><td class="discret">' + echapper(w.periode) + '</td><td class="num">' + monnaie(w.ventes) +
      '</td><td class="num">' + monnaie(w.brut) + '</td><td class="num">' + monnaie(w.charges_fixes) + '</td><td class="num">' + monnaie(w.salaires) +
      '</td><td class="num">' + monnaie(w.taxe) + '</td><td class="num chiffre ' + (nb(w.solde) >= 0 ? 'positif' : 'negatif') + '">' + monnaie(w.solde) + '</td></tr>').join('')
      : '<tr><td colspan="8" class="vide">Aucune semaine close pour le moment.</td></tr>';
  }

  async function annuler(ref) {
    if (!exigerEmploye()) return;
    if (!confirm('Annuler cette opération ?\nLe stock et les montants seront rétablis.')) return;
    await agir('annulerOperation', [ref, employe()], 'Opération annulée.');
  }

  // ============================================================
  //  Événements
  // ============================================================
  function changerVue(nom) {
    document.querySelectorAll('#onglets button').forEach(b => b.classList.toggle('actif', b.dataset.vue === nom));
    document.querySelectorAll('.vue').forEach(v => v.classList.toggle('active', v.id === 'vue-' + nom));
    if (nom === 'chroniques' && !S.historique) chargerHistorique();
    if (nom === 'stats') chargerStats();
    if (nom === 'comptes') chargerComptes();
    $('infobulle').style.display = 'none';
    stockerLocal('alchimie-vue', nom);
  }

  /** Passe le titre en mode édition : Entrée ou clic ailleurs pour valider, Échap pour annuler. */
  function editerNomBoutique() {
    if (!exigerEmploye()) return;
    const titre = $('nom-boutique');
    if (titre.querySelector('input')) return;
    const ancien = titre.textContent;
    const champ = document.createElement('input');
    champ.className = 'champ-boutique';
    champ.value = ancien;
    champ.maxLength = 60;
    champ.setAttribute('aria-label', 'Nom de la boutique');
    titre.textContent = '';
    titre.appendChild(champ);
    champ.focus();
    champ.select();
    let fini = false;
    const terminer = async valider => {
      if (fini) return;
      fini = true;
      const nom = champ.value.trim();
      titre.textContent = ancien;
      if (!valider || !nom || nom === ancien) return;
      titre.textContent = nom;
      const ok = await agir('modifierNomBoutique', [employe(), nom], 'Nouveau nom : ' + nom, 'Changement d\'enseigne…');
      if (!ok) titre.textContent = ancien;
    };
    champ.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); terminer(true); }
      if (e.key === 'Escape') terminer(false);
    };
    champ.onblur = () => terminer(true);
  }

  function brancher() {
    $('b-connexion').onclick = () => ouvrirConnexion();
    $('b-deconnexion').onclick = seDeconnecter;
    $('cx-form').onsubmit = seConnecter;
    $('cx-fermer').onclick = fermerConnexion;
    $('modale-connexion').onclick = e => { if (e.target === $('modale-connexion')) fermerConnexion(); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modale-connexion').hidden) fermerConnexion(); });
    $('pf-enregistrer').onclick = enregistrerParamsFinanciers;
    $('pour-nom').onchange = () => {
      S.pour = $('pour-nom').value;
      document.body.classList.toggle('au-nom-autre', !!S.pour);
      toast(S.pour ? 'Ventes, achats, fabrications, dépenses et commandes seront enregistrés au nom de ' + S.pour + '.' : 'Vous enregistrez à nouveau à votre nom.', 'succes');
    };
    $('pr-appliquer').onclick = appliquerPrime;
    $('pr-taux').oninput = () => { $('pr-curseur').value = $('pr-taux').value; majPrime(); };
    $('pr-curseur').oninput = () => { $('pr-taux').value = $('pr-curseur').value; majPrime(); };
    $('d-jpeg').onclick = telechargerBilan;
    $('cp-nouveau').onclick = () => editerCompagnon(null);
    $('cp-enregistrer').onclick = enregistrerCompagnonForm;
    $('cp-annuler').onclick = fermerCompagnon;
    $('d-semaine').onchange = chargerDetailSemaine;
    $('d-employe').onchange = dessinerDetailSemaine;
    document.querySelectorAll('#onglets button').forEach(b => b.onclick = () => changerVue(b.dataset.vue));
    $('modifier-nom').onclick = editerNomBoutique;
    $('choix-employe').onchange = () => { stockerLocal('alchimie-employe', employe()); afficherMissions(); };

    $('v-produit').onchange = majPrixVente;
    $('v-ajouter').onclick = () => ajouterLigne('v', S.panierVente, true);
    $('v-encaisse').oninput = () => { const v = $('v-encaisse').value.trim(); S.encaisseManuel = v === '' ? null : Math.max(0, Math.round(nb(v) * 100) / 100); majEncaisse(); };
    $('v-encaisse').onblur = () => { if ($('v-encaisse').value.trim() === '') { S.encaisseManuel = null; majEncaisse(); } };
    $('v-valider').onclick = validerVente;

    $('f-potion').onchange = majRecette;
    $('f-valider').onclick = validerFabrication;

    $('r-recherche').oninput = afficherReserve;
    $('cmd-produit').onchange = majPrixCommande;
    $('cmd-ajouter').onclick = ajouterLigneCommande;
    $('cmd-remise').oninput = majTotalCommande;
    $('cmd-client').onchange = choisirClientCommande;
    $('cmd-enregistrer').onclick = enregistrerCommandeForm;
    $('cmd-annuler-edition').onclick = viderFormCommande;
    $('cmd-devis').onclick = () => devisCommande(null);
    $('r-ajouter').onclick = () => editerProduit(null);
    brancherCapture();
    $('mp-fermer').onclick = fermerProduit;
    $('mp-enregistrer').onclick = enregistrerProduitForm;
    $('mp-supprimer').onclick = supprimerProduitForm;
    $('mp-categorie').oninput = majBlocRecette;
    $('mp-ajout-ingredient').onclick = () => {
      $('mp-recette').insertAdjacentHTML('beforeend', ligneIngredientHtml(S.produitEdite || $('mp-nom').value.trim(), null));
      $('mp-bloc-recette').hidden = false;
    };
    $('mp-recette').onclick = e => { const b = e.target.closest('.mp-retirer'); if (b) { b.closest('.mp-ligne').remove(); majBlocRecette(); } };
    $('modale-produit').onclick = e => { if (e.target === $('modale-produit')) fermerProduit(); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modale-produit').hidden) fermerProduit(); });
    document.querySelectorAll('#r-filtre button').forEach(b => b.onclick = () => {
      document.querySelectorAll('#r-filtre button').forEach(x => x.classList.toggle('actif', x === b));
      S.filtreReserve = b.dataset.cat;
      afficherReserve();
    });

    document.querySelectorAll('#a-type button').forEach(b => b.onclick = () => {
      document.querySelectorAll('#a-type button').forEach(x => x.classList.toggle('actif', x === b));
      S.typeAppro = b.dataset.type;
      majPrixAppro();
    });
    $('a-produit').onchange = majPrixAppro;
    $('a-ajouter').onclick = () => ajouterLigne('a', S.panierAppro, false);
    $('a-valider').onclick = validerAppro;

    $('d-ajouter').onclick = ajouterDepense;
    $('t-cloturer').onclick = cloturer;
    $('aj-valider').onclick = ajusterCoffre;
    $('aj-montant').oninput = majEcartCoffre;

    $('v-client').oninput = majClient;

    document.querySelectorAll('#m-filtre button').forEach(b => b.onclick = () => {
      document.querySelectorAll('#m-filtre button').forEach(x => x.classList.toggle('actif', x === b));
      S.filtreMissions = b.dataset.f;
      if (S.filtreMissions === 'miennes' && !employe()) toast('Choisissez votre nom en haut à droite pour voir vos missions.', 'erreur');
      afficherMissions();
    });
    $('m-ajouter').onclick = ajouterMission;
    $('m-titre').onkeydown = e => { if (e.key === 'Enter') ajouterMission(); };
    $('k-ajouter').onclick = ajouterContrat;

    $('cl-recherche').oninput = afficherClientele;
    $('cl-enregistrer').onclick = enregistrerClientForm;
    $('cl-annuler').onclick = () => editerClient(null);

    document.querySelectorAll('#s-periode button').forEach(b => b.onclick = () => {
      document.querySelectorAll('#s-periode button').forEach(x => x.classList.toggle('actif', x === b));
      S.periodeStats = b.dataset.p;
      if (S.stats) dessinerStats();
    });
  }

  // ============================================================
  // COMPTES : connexion, déconnexion, droits
  // ============================================================
  function majCompte() {
    const m = S.moi;
    document.body.classList.toggle('public', !m);
    document.body.classList.toggle('intendant', !!m && m.grade === 'Intendant');
    $('p-moi').innerHTML = m ? '<b>' + echapper(m.nom) + '</b> <span class="discret">· ' + echapper(m.grade) + '</span>' : '';
    $('p-moi').hidden = !m;
    $('b-deconnexion').hidden = !m;
    if (!m || m.grade !== 'Intendant') S.pour = '';
    remplirPour();
  }

  /** Menu « Au nom de » (intendants) : soi-même, puis les autres compagnons actifs. */
  function remplirPour() {
    const sel = $('pour-nom');
    if (!sel) return;
    const m = S.moi;
    const autres = ((S.donnees && S.donnees.employes) || []).map(e => e.nom).filter(n => !m || n !== m.nom);
    if (S.pour && autres.indexOf(S.pour) < 0) S.pour = '';
    sel.innerHTML = '<option value="">' + (m ? 'Moi (' + echapper(m.nom) + ')' : 'Moi') + '</option>' +
      autres.map(n => '<option value="' + echapper(n) + '">' + echapper(n) + '</option>').join('');
    sel.value = S.pour;
    document.body.classList.toggle('au-nom-autre', !!S.pour);
  }

  function ouvrirConnexion(message) {
    $('cx-erreur').textContent = message || '';
    $('cx-mdp').value = '';
    $('modale-connexion').hidden = false;
    remplirListeConnexion();
    setTimeout(() => ($('cx-nom').value ? $('cx-mdp') : $('cx-nom')).focus(), 50);
  }

  /** Remplit le menu déroulant des noms (intendants puis salariés). */
  async function remplirListeConnexion() {
    const sel = $('cx-nom');
    const voulu = sel.value || lireLocal('alchimie-nom') || '';
    try {
      const liste = await api('getListeConnexion');
      const groupe = (g, titre) => {
        const opts = liste.filter(e => e.grade === g).map(e => '<option value="' + echapper(e.nom) + '">' + echapper(e.nom) + '</option>').join('');
        return opts ? '<optgroup label="' + titre + '">' + opts + '</optgroup>' : '';
      };
      sel.innerHTML = '<option value="">— Choisissez votre nom —</option>' + groupe('Intendant', 'Intendants') + groupe('Salarié', 'Salariés');
      if (liste.some(e => e.nom === voulu)) sel.value = voulu;
      if (!$('modale-connexion').hidden) (sel.value ? $('cx-mdp') : sel).focus();
    } catch (e) {
      $('cx-erreur').textContent = e && e.message ? e.message : String(e);
    }
  }

  function fermerConnexion() {
    $('modale-connexion').hidden = true;
    $('cx-mdp').value = '';
  }

  async function seConnecter(ev) {
    if (ev) ev.preventDefault();
    const nom = $('cx-nom').value.trim(), mdp = $('cx-mdp').value;
    if (!nom || !mdp) { $('cx-erreur').textContent = nom ? 'Indiquez votre mot de passe.' : 'Choisissez votre nom dans la liste.'; return; }
    $('cx-valider').disabled = true;
    $('cx-erreur').textContent = '';
    let r;
    try {
      r = await api('connexion', nom, mdp);
    } catch (e) {
      $('cx-erreur').textContent = e && e.message ? e.message : String(e);
      $('cx-valider').disabled = false;
      return;
    }
    S.jeton = r.jeton;
    stockerLocal('alchimie-jeton', r.jeton);
    stockerLocal('alchimie-nom', nom);
    fermerConnexion();
    $('cx-valider').disabled = false;
    voile(true, "Ouverture de l'officine…");
    try {
      S.donnees = await api('getDonneesInitiales');
      entrerConnecte('comptoir');
      toast('Bienvenue, ' + S.moi.nom + (r.premiere ? ' : votre mot de passe est enregistré.' : ' !'), 'succes');
    } catch (e) {
      toast(e && e.message ? e.message : String(e), 'erreur');
    } finally {
      voile(false);
    }
  }

  function entrerConnecte(vue) {
    S.moi = S.donnees.moi || null;
    S.stats = null;
    S.historique = null;
    S.comptes = null;
    toutAfficher();
    const v = vue || lireLocal('alchimie-vue');
    changerVue(v && $('vue-' + v) && document.querySelector('#onglets button[data-vue="' + v + '"]') ? v : 'comptoir');
  }

  /** Retour au mode visiteur : seule la page « Nos comptes » reste visible. */
  function passerEnPublic() {
    S.moi = null;
    S.donnees = null;
    S.stats = null;
    S.historique = null;
    document.querySelectorAll('.vue:not(#vue-comptes) tbody').forEach(tb => { tb.innerHTML = ''; });
    majCompte();
    changerVue('comptes');
  }

  function sessionExpiree() {
    const etaitConnecte = !!S.moi;
    S.jeton = '';
    stockerLocal('alchimie-jeton', '');
    if (!etaitConnecte) return;
    passerEnPublic();
    ouvrirConnexion('Votre session a expiré : reconnectez-vous.');
  }

  async function seDeconnecter() {
    const jeton = S.jeton;
    S.jeton = '';
    stockerLocal('alchimie-jeton', '');
    passerEnPublic();
    toast('À bientôt !', 'succes');
    try { await api('deconnexion', jeton); } catch (e) {}
  }

  // ============================================================
  // NOS COMPTES (page publique)
  // ============================================================
  async function chargerComptes() {
    if (S.comptes) return dessinerComptes();
    if (!$('nc-liste').children.length) $('nc-liste').innerHTML = '<p class="vide">Le scribe ouvre le grand livre…</p>';
    try {
      S.comptes = await api('getComptesPublics');
      dessinerComptes();
    } catch (e) {
      $('nc-liste').innerHTML = '<p class="vide">' + echapper(e && e.message ? e.message : e) + '</p>';
    }
  }

  function dessinerComptes() {
    const c = S.comptes, m = c.monnaie || 'septims';
    if (!S.donnees) { $('nom-boutique').textContent = c.nom_boutique; document.title = c.nom_boutique; }
    const ligne = (libelle, v, signe) => '<li><span>' + libelle + '</span><span class="chiffre' + (signe > 0 ? ' positif' : '') + '">' +
      (signe < 0 && v ? '− ' : '') + chiffre(Math.abs(v)) + ' ' + echapper(m) + '</span></li>';
    $('nc-liste').innerHTML = c.semaines.length ? c.semaines.map(w =>
      '<article class="page compte-semaine' + (w.provisoire ? ' en-cours' : '') + '">' +
        '<div class="cs-tete"><h2>Semaine ' + w.semaine + '</h2><span class="etiquette' + (w.provisoire ? ' ok' : '') + '">' + (w.provisoire ? 'En cours' : 'Close') + '</span></div>' +
        (w.periode ? '<div class="discret petit-texte">' + echapper(w.periode) + '</div>' : '') +
        '<ul class="cs-lignes">' +
          ligne('Gains de la semaine', w.gains, 1) +
          ligne('Dépenses', w.depenses, -1) +
          ligne('Loyer', w.loyer, -1) +
          (w.citoyennete ? ligne('Citoyenneté', w.citoyennete, -1) : '') +
          ligne('Taxe', w.taxe, -1) +
          ligne('Salaires (vendeurs et propriétaire)', w.salaires, -1) +
        '</ul>' +
        '<div class="cs-net"><span class="titre">Bénéfice net</span><span class="chiffre ' + (w.benefice_net >= 0 ? 'positif' : 'negatif') + '">' +
          (w.benefice_net < 0 ? '− ' : '') + chiffre(Math.abs(w.benefice_net)) + ' <small>' + echapper(m) + '</small></span></div>' +
      '</article>').join('') : '<p class="vide">Aucune semaine enregistrée pour l\'instant.</p>';
  }

  async function demarrer() {
    brancher();
    S.jeton = lireLocal('alchimie-jeton') || '';
    $('cx-nom').value = lireLocal('alchimie-nom') || '';
    voile(true, "Ouverture de l'officine…");
    try {
      if (S.jeton) S.donnees = await api('getDonneesInitiales').catch(e => { if (S.jeton) throw e; return null; });
      if (S.donnees) entrerConnecte();
      else passerEnPublic();
    } catch (e) {
      document.querySelector('main').innerHTML =
        '<div class="page bienvenue"><div class="chaudron">⚗</div><h2>Le registre est introuvable</h2><p class="discret">' +
        echapper(e.message || e) + '</p></div>';
    } finally {
      voile(false);
    }
  }

  // ============================================================
  //  RÉSERVE : MISE À JOUR DES STOCKS DEPUIS UNE CAPTURE D'ÉCRAN
  //  Lecture des captures F12 de l'inventaire de Skyrim dans le navigateur (Tesseract.js),
  //  puis correspondance avec les produits de la réserve et inventaire en un seul envoi.
  // ============================================================
  const CAP = {
    TESSERACT: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
    LANGUE: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/fra@1.0.0/4.0.0_best_int',
    // Zones de l'interface (fractions de la largeur / hauteur), réglées sur une capture 16:9
    TITRE: [0.020, 0.008, 0.280, 0.058],
    LISTE: [0.038, 0.165, 0.310, 0.840],
    SEUIL_DOUTE: 65,      // confiance (0-100) sous laquelle une ligne est « à vérifier »
    SEUIL_PRODUIT: 0.75,  // ressemblance minimale pour proposer un produit automatiquement
    fichiers: [],
    lignes: null,         // [{ lu, quantite, douteux, produit, coche }]
    mode: 'remplacer',
    moteurs: null,
    occupe: false
  };

  // ---------- Lecture du texte ----------
  const capSansAccents = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  function capSimilarite(a, b) {
    if (a === b) return 1;
    const n = a.length, m = b.length;
    if (!n || !m) return 0;
    let prec = Array.from({ length: m + 1 }, (_, j) => j);
    for (let i = 1; i <= n; i++) {
      const cour = [i];
      for (let j = 1; j <= m; j++) cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prec = cour;
    }
    return 1 - prec[m] / Math.max(n, m);
  }
  const CAP_RE_QTE = /[\(\[\{]\s*([0-9OoIl|]{1,6})\s*[\)\]\}]/g;
  const CAP_RE_BORDS = /^[\s\-_|.,:;~'"«»‘’]+|[\s\-_|.,:;~'"«»‘’]+$/g;
  const CAP_RE_ROMAIN = /^(?:I{1,3}|IV|VI{0,3}|IX|X)$/;

  /** « Ail (6) ♦ » → { nom: 'Ail', quantite: 6 } ; sans nombre entre parenthèses, quantité 1. */
  function capParserLigne(brut) {
    let quantite = 1, nom;
    const trouves = [...String(brut).matchAll(CAP_RE_QTE)].filter(m => /\d/.test(m[1]));
    if (trouves.length) {
      const m = trouves[trouves.length - 1];
      quantite = parseInt(m[1].replace(/[Oo]/g, '0').replace(/[Il|]/g, '1'), 10) || 1;
      nom = brut.slice(0, m.index);
    } else {
      const jetons = String(brut).split(/\s+/).filter(Boolean);
      while (jetons.length > 1 && jetons[jetons.length - 1].length <= 2 && !CAP_RE_ROMAIN.test(jetons[jetons.length - 1])) jetons.pop();
      nom = jetons.join(' ');
    }
    nom = nom.replace(/\s+/g, ' ').replace(CAP_RE_BORDS, '').replace(/^[^\p{L}\p{N}]+/u, '');
    if (nom.length < 2 || !/\p{L}{2,}/u.test(nom)) return null;
    return { nom, quantite };
  }

  /** Lignes communes en fin de capture précédente / début de la suivante : comptées une seule fois. */
  function capRetirerChevauchement(precedent, courant) {
    const memes = (a, b) => capSimilarite(capSansAccents(a.nom), capSansAccents(b.nom)) >= 0.8;
    for (let k = Math.min(precedent.length, courant.length); k >= 1; k--) {
      const tolerees = k >= 4 ? 1 : 0;
      let erreurs = 0;
      for (let i = 0; i < k && erreurs <= tolerees; i++) if (!memes(precedent[precedent.length - k + i], courant[i])) erreurs++;
      if (erreurs <= tolerees) return courant.slice(k);
    }
    return courant;
  }

  function capChargerTesseract() {
    if (window.Tesseract) return Promise.resolve();
    return new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = CAP.TESSERACT;
      s.onload = () => ok();
      s.onerror = () => ko(new Error('Le moteur de lecture n\'a pas pu être chargé. Vérifiez votre connexion puis réessayez.'));
      document.head.appendChild(s);
    });
  }

  async function capObtenirMoteurs(statut) {
    await capChargerTesseract();
    if (!CAP.moteurs) {
      const combien = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
      const options = {
        langPath: CAP.LANGUE,
        logger: m => {
          if (m.status === 'loading tesseract core') statut('Chargement du moteur de lecture…');
          else if (m.status === 'loading language traineddata') statut('Chargement du français (la première fois seulement)…');
        }
      };
      CAP.moteurs = Promise.all(Array.from({ length: combien }, () => Tesseract.createWorker('fra', 1, options)))
        .catch(e => { CAP.moteurs = null; throw e; });
    }
    return CAP.moteurs;
  }

  /** Découpe une zone, l'agrandit, et la passe en texte noir sur fond blanc bien contrasté. */
  function capPreparer(bmp, zone, zoom, marge) {
    const W = bmp.width, H = bmp.height;
    const sx = Math.round(zone[0] * W), sy = Math.round(zone[1] * H);
    const sw = Math.round((zone[2] - zone[0]) * W), sh = Math.round((zone[3] - zone[1]) * H);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * zoom)); c.height = Math.max(1, Math.round(sh * zoom));
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const img = ctx.getImageData(0, 0, c.width, c.height), px = img.data, n = px.length / 4;
    const v = new Uint8Array(n);
    let min = 255, max = 0;
    for (let i = 0; i < n; i++) {
      const g = 255 - Math.round(0.299 * px[4 * i] + 0.587 * px[4 * i + 1] + 0.114 * px[4 * i + 2]);
      v[i] = g; if (g < min) min = g; if (g > max) max = g;
    }
    const k = max > min ? 255 / (max - min) : 1;
    for (let i = 0; i < n; i++) { const g = Math.round((v[i] - min) * k); px[4 * i] = px[4 * i + 1] = px[4 * i + 2] = g; px[4 * i + 3] = 255; }
    if (!marge) { ctx.putImageData(img, 0, 0); return c; }
    const c2 = document.createElement('canvas');
    c2.width = c.width + 2 * marge; c2.height = c.height + 2 * marge;
    const ctx2 = c2.getContext('2d');
    ctx2.fillStyle = '#fff'; ctx2.fillRect(0, 0, c2.width, c2.height);
    ctx2.putImageData(img, marge, marge);
    return c2;
  }

  async function capLireImage(worker, fichier) {
    const bmp = await createImageBitmap(fichier);
    const echelle = 1080 / bmp.height;
    const avertissements = [];
    if (Math.abs(bmp.width / bmp.height - 16 / 9) > 0.05) avertissements.push('format ' + bmp.width + '×' + bmp.height + ' : prévu pour du 16:9');
    await worker.setParameters({ tessedit_pageseg_mode: '7' });
    const titre = (await worker.recognize(capPreparer(bmp, CAP.TITRE, 3 * echelle, 20))).data.text || '';
    await worker.setParameters({ tessedit_pageseg_mode: '6' });
    const liste = await worker.recognize(capPreparer(bmp, CAP.LISTE, 2 * echelle, 0));
    if (bmp.close) bmp.close();
    const objets = [];
    (liste.data.lines || [])
      .map(l => ({ brut: (l.text || '').trim(), y: (l.bbox.y0 + l.bbox.y1) / 2, conf: l.confidence == null ? 100 : l.confidence }))
      .sort((a, b) => a.y - b.y)
      .forEach(l => {
        const p = capParserLigne(l.brut);
        if (!p) return;
        if (p.nom.length <= 3 && l.conf < 60 && p.nom !== 'Or') return; // bruit court et incertain
        p.douteux = l.conf < CAP.SEUIL_DOUTE;
        objets.push(p);
      });
    return { titre: capSansAccents(titre.replace(/[^\p{L} ]/gu, '')), objets, avertissements };
  }

  // ---------- Correspondance avec les produits ----------
  const capAlias = () => { try { return JSON.parse(lireLocal('herbe-capture-alias') || '{}') || {}; } catch (e) { return {}; } };
  function capMemoriserAlias(lu, nomProduit) {
    const a = capAlias(), cle = capSansAccents(lu);
    if (nomProduit) a[cle] = nomProduit; else a[cle] = '-';
    stockerLocal('herbe-capture-alias', JSON.stringify(a));
  }
  /** Produit de la réserve le plus proche du nom lu (les mentions entre parenthèses sont ignorées). */
  function capTrouverProduit(lu) {
    const alias = capAlias()[capSansAccents(lu)];
    if (alias === '-') return '';
    if (alias && produit(alias)) return alias;
    const variantes = [capSansAccents(lu), capSansAccents(lu.replace(/\s*\([^)]*\)/g, ''))];
    let meilleur = '', score = 0;
    S.donnees.produits.forEach(p => {
      const nom = capSansAccents(p.nom);
      variantes.forEach(v => { const s = capSimilarite(v, nom); if (s > score) { score = s; meilleur = p.nom; } });
    });
    return score >= CAP.SEUIL_PRODUIT ? meilleur : '';
  }

  // ---------- Interface ----------
  function ouvrirCapture() {
    if (!exigerEmploye()) return;
    $('modale-capture').hidden = false;
    capAfficher();
  }
  function fermerCapture() {
    if (CAP.occupe) return;
    $('modale-capture').hidden = true;
  }
  function capAjouterFichiers(liste) {
    const images = [...liste].filter(f => f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(f.name));
    images.forEach(f => { if (!CAP.fichiers.some(x => x.name === f.name && x.size === f.size)) CAP.fichiers.push(f); });
    const tri = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
    CAP.fichiers.sort((a, b) => tri.compare(a.name, b.name)); // ordre de lecture = ordre des noms (captures Steam datées)
    if (images.length < liste.length) toast((liste.length - images.length) + ' fichier(s) ignoré(s) : seules les images sont acceptées.', 'erreur');
    CAP.lignes = null;
    capAfficher();
  }

  function capAfficher() {
    $('mc-liste').innerHTML = CAP.fichiers.map((f, i) =>
      '<li><span>' + echapper(f.name) + '</span><button type="button" data-mc-retirer="' + i + '" title="Retirer" aria-label="Retirer ' + echapper(f.name) + '">×</button></li>').join('');
    $('mc-lire').disabled = CAP.occupe || !CAP.fichiers.length;
    document.querySelectorAll('#mc-mode button').forEach(b => b.classList.toggle('actif', b.dataset.mode === CAP.mode));
    $('mc-aide-mode').textContent = CAP.mode === 'remplacer'
      ? 'Le stock de chaque produit lu devient la quantité vue sur les captures. Les produits absents des captures ne changent pas.'
      : 'La quantité vue s\'ajoute au stock actuel (pratique pour verser un coffre dans la réserve).';
    capAfficherResultat();
  }

  function capAfficherResultat() {
    const zone = $('mc-resultat');
    if (!CAP.lignes) { zone.hidden = true; return; }
    zone.hidden = false;
    const options = '<option value="">— ignorer —</option>' + S.donnees.produits.slice()
      .sort((a, b) => String(a.nom).localeCompare(b.nom, 'fr'))
      .map(p => '<option value="' + echapper(p.nom) + '">' + echapper(icone(p) + p.nom) + '</option>').join('');
    $('mc-table').innerHTML = CAP.lignes.length ? CAP.lignes.map((l, i) =>
      '<tr class="' + (l.douteux ? 'douteux ' : '') + (l.coche && l.produit ? '' : 'ignore') + '" data-i="' + i + '">' +
      '<td><input type="checkbox" class="mc-coche" ' + (l.coche && l.produit ? 'checked' : '') + (l.produit ? '' : ' disabled') + ' aria-label="Appliquer cette ligne"></td>' +
      '<td class="mc-lu">' + echapper(l.lu) + (l.douteux ? '<span class="mc-badge" title="Lu avec peu de certitude : vérifiez">à vérifier</span>' : '') + '</td>' +
      '<td class="num"><input type="number" class="mc-qte" min="0" step="1" value="' + l.quantite + '" aria-label="Quantité lue"></td>' +
      '<td><select class="mc-produit" aria-label="Produit de la réserve">' + options + '</select></td>' +
      '<td class="num mc-ecart"></td></tr>').join('')
      : '<tr><td colspan="5" class="vide">Aucun objet lu : est-ce bien une capture de l\'inventaire (F12) ?</td></tr>';
    $('mc-table').querySelectorAll('tr[data-i]').forEach(tr => {
      const l = CAP.lignes[+tr.dataset.i];
      const sel = tr.querySelector('.mc-produit'), coche = tr.querySelector('.mc-coche'), qte = tr.querySelector('.mc-qte');
      sel.value = l.produit || '';
      sel.onchange = () => { l.produit = sel.value; l.coche = !!sel.value; capMemoriserAlias(l.lu, sel.value); capAfficherResultat(); };
      coche.onchange = () => { l.coche = coche.checked; tr.classList.toggle('ignore', !l.coche); capMajEcarts(); };
      qte.oninput = () => { l.quantite = Math.max(0, Math.floor(nb(qte.value))); capMajEcarts(); };
    });
    capMajEcarts();
  }

  /** Nouveau stock par produit (plusieurs lignes peuvent viser le même produit : elles s'additionnent). */
  function capNouveauxStocks() {
    const vus = {};
    (CAP.lignes || []).filter(l => l.coche && l.produit).forEach(l => { vus[l.produit] = (vus[l.produit] || 0) + l.quantite; });
    const res = {};
    Object.keys(vus).forEach(nom => {
      const p = produit(nom);
      if (!p) return;
      res[nom] = { avant: nb(p.stock), apres: CAP.mode === 'ajouter' ? nb(p.stock) + vus[nom] : vus[nom] };
    });
    return res;
  }

  function capMajEcarts() {
    const stocks = capNouveauxStocks();
    $('mc-table').querySelectorAll('tr[data-i]').forEach(tr => {
      const l = CAP.lignes[+tr.dataset.i], td = tr.querySelector('.mc-ecart');
      const s = l.coche && l.produit ? stocks[l.produit] : null;
      td.innerHTML = s ? chiffre(s.avant) + ' → <b>' + chiffre(s.apres) + '</b>' : (l.produit ? '<span class="discret">' + chiffre(produit(l.produit) ? produit(l.produit).stock : 0) + '</span>' : '');
    });
    const noms = Object.keys(stocks), changes = noms.filter(n => stocks[n].avant !== stocks[n].apres);
    const ignores = (CAP.lignes || []).filter(l => !(l.coche && l.produit)).length;
    const douteux = (CAP.lignes || []).filter(l => l.douteux).length;
    $('mc-resume').textContent = (CAP.lignes || []).length + ' objet(s) lu(s) · ' + noms.length + ' produit(s) reconnu(s) · ' +
      changes.length + ' stock(s) à corriger' + (ignores ? ' · ' + ignores + ' ignoré(s)' : '') + (douteux ? ' · ' + douteux + ' à vérifier' : '');
    $('mc-appliquer').disabled = !changes.length;
    $('mc-appliquer').textContent = changes.length ? 'Appliquer ' + changes.length + ' correction(s)' : 'Rien à corriger';
  }

  async function capLire() {
    if (CAP.occupe || !CAP.fichiers.length) return;
    CAP.occupe = true; CAP.lignes = null;
    capAfficher();
    $('mc-progression').hidden = false;
    const statut = t => { $('mc-statut').textContent = t; };
    const barre = v => { $('mc-barre').style.width = Math.round(v * 100) + '%'; };
    barre(0);
    try {
      statut('Démarrage du moteur de lecture…');
      const lecteurs = await capObtenirMoteurs(statut);
      const taches = CAP.fichiers.map(f => ({ f, res: null }));
      let suivante = 0, fait = 0;
      await Promise.all(lecteurs.map(async w => {
        while (suivante < taches.length) {
          const t = taches[suivante++];
          try { t.res = await capLireImage(w, t.f); }
          catch (e) { t.res = { titre: '', objets: [], avertissements: ['illisible'] }; }
          fait++; barre(fait / taches.length); statut('Lecture ' + fait + '/' + taches.length + '…');
        }
      }));
      // Assemblage dans l'ordre : lignes communes retirées, piles d'un même objet additionnées
      const lus = [];
      let precTitre = null, precObjets = [];
      const alertes = [];
      taches.forEach(t => {
        const { titre, objets, avertissements } = t.res;
        avertissements.forEach(a => alertes.push(t.f.name + ' : ' + a));
        const meme = precTitre !== null && capSimilarite(titre, precTitre) >= 0.7;
        (meme ? capRetirerChevauchement(precObjets, objets) : objets).forEach(o => lus.push(o));
        precTitre = titre; precObjets = objets;
      });
      const groupes = [];
      lus.forEach(o => {
        const g = groupes.find(x => capSimilarite(capSansAccents(x.lu), capSansAccents(o.nom)) >= 0.92);
        if (g) { g.quantite += o.quantite; g.douteux = g.douteux || o.douteux; }
        else groupes.push({ lu: o.nom, quantite: o.quantite, douteux: !!o.douteux });
      });
      groupes.forEach(g => { g.produit = capTrouverProduit(g.lu); g.coche = !!g.produit; });
      // Produits reconnus d'abord, puis le reste
      groupes.sort((a, b) => (b.produit ? 1 : 0) - (a.produit ? 1 : 0) || a.lu.localeCompare(b.lu, 'fr'));
      CAP.lignes = groupes;
      if (alertes.length) toast(alertes.join(' · '), 'erreur');
    } catch (e) {
      toast(e && e.message ? e.message : String(e), 'erreur');
    } finally {
      CAP.occupe = false;
      $('mc-progression').hidden = true;
      capAfficher();
    }
  }

  async function capAppliquer() {
    const stocks = capNouveauxStocks();
    const lignes = Object.keys(stocks).filter(n => stocks[n].avant !== stocks[n].apres).map(n => ({ produit: n, stock_reel: stocks[n].apres }));
    if (!lignes.length) return;
    const ok = await agir('ajusterStocks', [{ employe: employe(), lignes, note: CAP.mode === 'ajouter' ? 'Ajout depuis une capture' : 'Inventaire depuis une capture' }],
      lignes.length + ' stock(s) mis à jour depuis la capture', 'Mise à jour de la réserve…');
    if (ok) { CAP.fichiers = []; CAP.lignes = null; $('modale-capture').hidden = true; }
  }

  function brancherCapture() {
    $('r-capture').onclick = ouvrirCapture;
    $('mc-fermer').onclick = fermerCapture;
    $('mc-lire').onclick = capLire;
    $('mc-appliquer').onclick = capAppliquer;
    $('mc-fichiers').onchange = e => { capAjouterFichiers(e.target.files); e.target.value = ''; };
    const zone = $('mc-zone');
    ['dragenter', 'dragover'].forEach(t => zone.addEventListener(t, e => { e.preventDefault(); zone.classList.add('survol'); }));
    zone.addEventListener('dragleave', () => zone.classList.remove('survol'));
    zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('survol'); if (!CAP.occupe) capAjouterFichiers(e.dataTransfer.files); });
    $('mc-liste').onclick = e => {
      const b = e.target.closest('[data-mc-retirer]');
      if (!b || CAP.occupe) return;
      CAP.fichiers.splice(+b.dataset.mcRetirer, 1); CAP.lignes = null; capAfficher();
    };
    document.querySelectorAll('#mc-mode button').forEach(b => b.onclick = () => { CAP.mode = b.dataset.mode; capAfficher(); });
    $('modale-capture').onclick = e => { if (e.target === $('modale-capture')) fermerCapture(); };
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modale-capture').hidden) fermerCapture(); });
  }

  demarrer();
