export const MAX_STAFF = 9999;
export const MAX_WITHDRAWAL = 10;
export const STOCK_PATH = 'crboOxygenStock/centre';
export const BALANCE_PATH = 'crboOxygenBalance/centre';
export const RECEIPTS = 'crboOxygenReceipts';
export const WITHDRAWALS = 'crboOxygenWithdrawals';
export const ACTIONS = 'crboOxygenActions';
export const FORM_PATH = '../retrait-oxygene.html';
export const TOKEN_PATTERN = /^[a-f0-9]{32}$/;

export function quantities(b5, b10, min = 0, max = MAX_STAFF) {
  const parse = value => {
    if (typeof value === 'string' && /^-?\d+$/.test(value)) value = Number(value);
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw new Error('Indiquez des quantités entières valides.');
    }
    return value;
  };
  return { b5: parse(b5), b10: parse(b10) };
}

export function amountsFor(kind, b5, b10) {
  const isCorrection = kind === 'correction';
  const amounts = quantities(b5, b10, isCorrection ? -MAX_STAFF : 0,
    kind === 'withdrawal' ? MAX_WITHDRAWAL : MAX_STAFF);
  if (kind !== 'init' && !amounts.b5 && !amounts.b10) {
    throw new Error('Indiquez au moins une quantité pour la B5 ou la B10.');
  }
  return amounts;
}

export function applyOperation(current, balance, action) {
  const { kind, token } = action;
  if (kind === 'init') {
    if (current || balance) throw new Error('Le stock a déjà été initialisé.');
    if (!TOKEN_PATTERN.test(token)) throw new Error('Impossible de créer le QR code.');
    return {
      state: { token, ordered: { b5: 0, b10: 0 } },
      balance: { ...amountsFor(kind, action.b5, action.b10), lastWithdrawal: '' }
    };
  }
  if (!current || !balance) throw new Error('Enregistrez d’abord le stock initial.');
  if (kind === 'rotate') {
    if (!TOKEN_PATTERN.test(token)) throw new Error('Impossible de créer le QR code.');
    return { state: { ...current, token } };
  }
  if (!['order', 'receive', 'cancel', 'correction'].includes(kind)) throw new Error('Action inconnue.');
  const amounts = amountsFor(kind, action.b5, action.b10);
  const ordered = { ...current.ordered };
  const revised = { ...balance };
  for (const type of ['b5', 'b10']) {
    const qty = amounts[type];
    if (kind === 'order') ordered[type] += qty;
    if (kind === 'receive' || kind === 'cancel') {
      if (qty > ordered[type]) throw new Error('La quantité dépasse le restant à recevoir.');
      ordered[type] -= qty;
    }
    if (kind === 'receive' || kind === 'correction') revised[type] += qty;
  }
  return { state: { ...current, ordered }, balance: ['receive', 'correction'].includes(kind) ? revised : undefined };
}

export function subtractWithdrawal(balance, amounts, id) {
  if (!balance) throw new Error('Le stock n’est pas encore activé.');
  return { b5: balance.b5 - amounts.b5, b10: balance.b10 - amounts.b10, lastWithdrawal: id };
}

export function withdrawal({ b5, b10, name, token }) {
  if (!TOKEN_PATTERN.test(token)) throw new Error('Scannez le QR code affiché dans la réserve.');
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 80) throw new Error('Indiquez votre nom (80 caractères maximum).');
  return { ...amountsFor('withdrawal', b5, b10), name: trimmed, token };
}
