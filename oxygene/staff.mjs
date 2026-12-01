import { amountsFor, emptyCounts, FORM_PATH } from './core.mjs?v=3';
import { watchAuth, verifyStaff, watchStock, watchBalance, watchInSync, watchHistory, recordAction } from './staff-data.mjs?v=3';
import { qrSvg } from './qr-render.mjs';

const $ = id => document.getElementById(id);
const setup = $('setupForm'), form = $('actionForm');
const messages = {
  init: 'Stock initial enregistré.', order: 'Commande ajoutée.', receive: 'Réception enregistrée et stock mis à jour.',
  cancel: 'Restant à recevoir annulé.', correction: 'Correction de stock enregistrée.', rotate: 'QR remplacé. Imprimez le nouveau.',
  countEmpties: 'Comptage des bouteilles couchées enregistré.'
};
const labels = { init: 'Stock initial', order: 'Commande', receive: 'Réception', withdrawal: 'Retrait', cancel: 'Annulation', correction: 'Correction', rotate: 'QR remplacé', countEmpties: 'Comptage des couchées' };
const hints = {
  order: ['Enregistrer la commande', 'Les quantités passent en « À recevoir ». Le stock disponible ne change pas.'],
  receive: ['Confirmer la réception', 'Les quantités reçues augmentent les pleines et réduisent les couchées du même format, jusqu’à zéro. Le reste de la commande reste à recevoir.'],
  cancel: ['Annuler les quantités', 'Le restant à recevoir sera réduit sans changer le stock.'],
  correction: ['Enregistrer la correction', 'Indiquez l’écart de bouteilles pleines, par exemple 2 ou −2. Les couchées ne changent pas.'],
  countEmpties: ['Enregistrer le comptage', 'Saisissez le nombre réel de B5 et de B10 couchées, même si les deux sont à zéro. Les pleines et les commandes ne changent pas.']
};
const formatDate = new Intl.DateTimeFormat('fr-BE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Brussels' });
let subscriptions = [], generation = 0, stock, balance, qrToken, qrUrl, saving = false, queued, history = {}, firstLoad = true, authorized = false;

function status(message, error = false) {
  $('status').textContent = message;
  $('status').dataset.error = String(error);
}
function clearQr() {
  $('qrImage').removeAttribute('src');
  $('openForm').removeAttribute('href');
  if (qrUrl) URL.revokeObjectURL(qrUrl);
  qrToken = qrUrl = undefined;
}
function setQr(token) {
  if (qrToken === token) return;
  clearQr();
  const link = new URL(FORM_PATH, location.href);
  link.hash = token;
  qrUrl = URL.createObjectURL(new Blob([qrSvg(link.href)], { type: 'image/svg+xml' }));
  $('qrImage').src = qrUrl;
  $('openForm').href = link.href;
  qrToken = token;
}
function setHistory() {
  const entries = [...(history.withdrawal || []), ...(history.staff || [])]
    .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0)).slice(0, 60);
  $('history').replaceChildren(...entries.map(entry => {
    const tr = document.createElement('tr');
    const when = entry.createdAt ? formatDate.format(entry.createdAt.toDate()) : '—';
    for (const value of [when, labels[entry.kind] || 'Mouvement', entry.b5, entry.b10, [entry.name, entry.note].filter(Boolean).join(' · ')]) {
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(td);
    }
    return tr;
  }));
  $('historyState').textContent = entries.length ? '' : 'Aucun mouvement affiché.';
}
function render() {
  const loaded = authorized && stock !== undefined && balance !== undefined;
  const initialized = loaded && !!stock && !!balance;
  const incomplete = loaded && !!stock !== !!balance;
  const syncAlert = $('stockSyncAlert');
  syncAlert.hidden = !incomplete || saving;
  syncAlert.textContent = syncAlert.hidden ? '' :
    'Une partie du stock n’est pas disponible. Rechargez la page. Si le message revient, prévenez le responsable Firebase.';
  $('dashboard').hidden = !initialized;
  $('setup').hidden = !loaded || !!stock || !!balance;
  if (!authorized) return;
  if (!loaded) return;
  if (firstLoad) {
    firstLoad = false;
    status('');
  }
  if (!initialized) return;
  const empties = emptyCounts(stock, balance);
  $('emptySetup').hidden = !!empties;
  for (const key of ['b5', 'b10']) {
    const suffix = key.toUpperCase();
    $('stock' + suffix).textContent = balance[key];
    $('stock' + suffix).classList.toggle('negative', balance[key] < 0);
    $('order' + suffix).textContent = `À recevoir : ${stock.ordered[key]}`;
    $('empty' + suffix).textContent = empties ? empties[key] : '—';
  }
  $('stockAlert').textContent = balance.b5 < 0 || balance.b10 < 0
    ? 'Le solde est négatif. Vérifiez le stock physique et enregistrez une correction si nécessaire.' : '';
  $('stockAlert').dataset.error = 'true';
  setQr(stock.token);
}
function stop() {
  subscriptions.forEach(unsubscribe => unsubscribe());
  subscriptions = [];
  authorized = false;
  stock = balance = undefined;
  queued = undefined;
  saving = false;
  history = {};
  firstLoad = true;
  setHistory();
  $('stockB5').textContent = $('stockB10').textContent = $('orderB5').textContent = $('orderB10').textContent = '—';
  clearQr();
  render();
  controlForms();
}

watchAuth(async user => {
  const session = ++generation;
  stop();
  $('login').hidden = !!user;
  if (!user) {
    status('Connexion Staff requise.');
    return;
  }
  status('Vérification de l’accès Staff…');
  const accessError = () => {
    if (session !== generation) return;
    generation++;
    stop();
    status('Impossible de vérifier l’accès. Vérifiez la connexion et les autorisations dans Firebase, puis rechargez.', true);
  };
  try {
    const access = await verifyStaff(user.uid);
    if (session !== generation) return;
    if (!access) {
      status('Ce compte Staff n’a pas encore accès à la gestion O₂. Contactez le responsable du site.', true);
      return;
    }
    authorized = true;
    const current = (snapshot, setter) => {
      if (session !== generation || snapshot.metadata.fromCache) return;
      setter(snapshot.exists() ? snapshot.data() : null);
    };
    subscriptions = [
      watchStock(s => current(s, v => { stock = v; }), accessError),
      watchBalance(s => current(s, v => { balance = v; }), accessError),
      watchInSync(() => { if (session === generation) render(); }),
      ...['staff', 'withdrawal'].map(kind => watchHistory(kind, snapshot => {
        if (session !== generation || snapshot.metadata.fromCache) return;
        history[kind] = snapshot.docs.map(item => {
          const { b5, b10, createdAt, note, name, kind: storedKind } = item.data();
          return { b5, b10, createdAt, note, name, kind: kind === 'staff' ? storedKind : kind };
        });
        setHistory();
      }, accessError))
    ];
  } catch { accessError(); }
});

function actionUi() {
  const kind = form.elements.kind.value;
  const correction = kind === 'correction';
  $('hint').textContent = hints[kind][1];
  $('actionButton').textContent = hints[kind][0];
  $('noteLabel').hidden = !correction;
  form.elements.note.required = correction;
  for (const key of ['b5', 'b10']) form.elements[key].min = correction ? '-9999' : '0';
}
function controlForms() {
  for (const source of [setup, form]) {
    for (const el of source.querySelectorAll('input,select,button')) el.disabled = saving || !!queued;
  }
  actionUi();
  $('rotateQr').disabled = saving || !!queued;
  $('retryAction').hidden = saving || !queued;
}
function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}
async function commit(action, source = null) {
  if (saving || !authorized) return;
  const session = generation;
  if (!queued) queued = { id: crypto.randomUUID(), action, source };
  saving = true;
  controlForms();
  status('Enregistrement en cours…');
  try {
    await recordAction(queued.id, queued.action);
    if (session !== generation) return;
    status(messages[queued.action.kind]);
    queued.source?.reset();
    queued = undefined;
  } catch (error) {
    if (session !== generation) return;
    const uncertain = ['unavailable', 'deadline-exceeded', 'unknown', 'internal', 'aborted'].includes(error.code);
    status(uncertain ? 'Résultat non confirmé. Réessayez la même action pour éviter un doublon.'
      : error.code === 'permission-denied' ? 'Enregistrement refusé par Firebase. Vérifiez les droits du compte.' : error.message, true);
    if (!uncertain) queued = undefined;
  } finally {
    if (session === generation) {
      saving = false;
      controlForms();
      render();
    }
  }
}
for (const source of [setup, form]) source.addEventListener('submit', event => {
  event.preventDefault();
  if (queued) return;
  try {
    const data = Object.fromEntries(new FormData(source));
    const kind = source === setup ? 'init' : data.kind;
    const note = data.note?.trim() || '';
    if (kind === 'correction' && !note) throw new Error('Indiquez le motif de la correction.');
    void commit({ kind, ...amountsFor(kind, data.b5, data.b10), note, token: kind === 'init' ? randomToken() : undefined }, source);
  } catch (error) { status(error.message, true); }
});
form.elements.kind.addEventListener('change', actionUi);
$('retryAction').addEventListener('click', () => { if (queued) void commit(); });
$('printQr').addEventListener('click', () => {
  const images = $('qrPanel').querySelectorAll('img');
  if ([...images].some(img => !img.complete || !img.naturalWidth)) {
    status('L’affiche ou le QR n’a pas fini de charger. Attendez un instant, puis réessayez.', true);
    return;
  }
  window.print();
});
$('rotateQr').addEventListener('click', () => {
  if (!queued && window.confirm('Remplacer ce QR ? Le code imprimé actuellement ne permettra plus de retirer des bouteilles.')) {
    void commit({ kind: 'rotate', token: randomToken(), b5: 0, b10: 0 });
  }
});
actionUi();
