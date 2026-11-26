import { TOKEN_PATTERN, withdrawal } from './core.mjs';
import { recordWithdrawal, watchBalance } from './public-data.mjs';

const $ = id => document.getElementById(id);
const token = location.hash.slice(1);
const validToken = TOKEN_PATTERN.test(token);
const form = $('withdrawForm');
const retryKey = 'crbo-oxygen-pending:' + token;
let pending, saving = false, ready = false, completed = false;

function status(message, error = false) {
  $('status').textContent = message;
  $('status').dataset.error = String(error);
}
function renderForm() {
  $('entry').hidden = !ready || !validToken || completed;
  for (const element of [form.elements.name, form.elements.b5, form.elements.b10]) {
    element.disabled = saving || !!pending;
  }
  $('submit').disabled = saving || !ready;
  $('submit').textContent = saving ? 'Enregistrement…' : pending ? 'Réessayer ce retrait' : 'Confirmer le retrait';
}
function savePending(value) {
  pending = value;
  try {
    if (value) sessionStorage.setItem(retryKey, JSON.stringify(value));
    else sessionStorage.removeItem(retryKey);
  } catch { /* Un nouvel essai reste possible tant que la page est ouverte. */ }
}

if (validToken) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(retryKey));
    if (saved?.payload?.token === token && /^[a-f\d-]{36}$/.test(saved.id)) {
      pending = saved;
      for (const key of ['name', 'b5', 'b10']) form.elements[key].value = saved.payload[key];
    }
  } catch { /* Aucun retrait récupérable. */ }
}

watchBalance(snapshot => {
  if (snapshot.metadata.fromCache) {
    if (ready) $('stockNote').textContent = 'Dernier solde connu. Reconnectez-vous pour le vérifier.';
    ready = false;
    if (!saving && !completed) status('Connexion au stock en cours…');
    renderForm();
    return;
  }
  ready = snapshot.exists();
  $('stock').hidden = !ready;
  if (ready) {
    const balance = snapshot.data();
    $('stockB5').textContent = balance.b5;
    $('stockB10').textContent = balance.b10;
    $('stockNote').textContent = balance.b5 < 0 || balance.b10 < 0
      ? 'Écart de stock : prévenez le responsable.' : 'Si le solde affiché ne correspond pas au comptage, prévenez le responsable.';
  }
  if (!saving && !completed && $('status').dataset.error !== 'true') {
    status(!ready ? 'Le stock n’est pas encore activé.' : !validToken
      ? 'Pour déclarer un retrait, scannez le QR code affiché dans la réserve.'
      : pending ? 'Un retrait est en attente de confirmation. Réessayez le même retrait.' : '');
  }
  renderForm();
}, () => {
  ready = false;
  status('Le stock est temporairement inaccessible. Prévenez le responsable si le problème persiste.', true);
  renderForm();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!ready || !validToken || saving) return;
  try {
    if (!pending) {
      const data = Object.fromEntries(new FormData(form));
      savePending({ id: crypto.randomUUID(), payload: withdrawal({ ...data, token }) });
    }
    saving = true;
    renderForm();
    status('Attendez la confirmation avant de fermer cette page.');
    await recordWithdrawal(pending.id, pending.payload);
    $('summary').textContent = `B5 : ${pending.payload.b5} · B10 : ${pending.payload.b10}`;
    completed = true;
    savePending(null);
    $('success').hidden = false;
    status('');
    $('again').focus();
  } catch (error) {
    status(error.code === 'permission-denied'
      ? 'Ce retrait n’a pas été confirmé. Vérifiez que vous utilisez le dernier QR affiché ou prévenez le responsable.'
      : pending && error.code
        ? 'Retrait non confirmé. Réessayez avec le même bouton pour éviter un double retrait.'
        : error.message, true);
    if (error.code === 'permission-denied') savePending(null);
  } finally {
    saving = false;
    renderForm();
  }
});

$('again').addEventListener('click', () => {
  completed = false;
  $('success').hidden = true;
  form.reset();
  status('');
  renderForm();
  form.elements.name.focus();
});
