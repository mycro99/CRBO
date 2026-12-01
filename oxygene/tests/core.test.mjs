import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOperation, emptyCounts, withdrawal, subtractWithdrawal } from '../core.mjs';
import { qrSvg } from '../qr-render.mjs';

const token = 'a'.repeat(32);
test('stock initial, retrait, deux commandes, réception partielle puis annulation', () => {
  const initial = applyOperation(null, null, { kind: 'init', b5: 5, b10: 4, token });
  const move = withdrawal({ token, name: ' Équipe test ', b5: '2', b10: '1' });
  assert.equal(move.name, 'Équipe test');
  const after = subtractWithdrawal(initial.balance, move, 'first');
  assert.deepEqual(after, { b5: 3, b10: 3, lastWithdrawal: 'first' });
  const a = applyOperation(initial.state, after, { kind: 'order', b5: 4, b10: 2 });
  const b = applyOperation(a.state, after, { kind: 'order', b5: 2, b10: 0 });
  assert.deepEqual(b.state.ordered, { b5: 6, b10: 2 });
  assert.equal(b.balance, undefined);
  const c = applyOperation(b.state, after, { kind: 'receive', b5: 3, b10: 1 });
  assert.deepEqual(c.state.ordered, { b5: 3, b10: 1 });
  assert.deepEqual(c.balance, { b5: 6, b10: 4, lastWithdrawal: 'first' });
  const d = applyOperation(c.state, c.balance, { kind: 'cancel', b5: 3, b10: 0 });
  assert.deepEqual(d.state.ordered, { b5: 0, b10: 1 });
  assert.equal(d.balance, undefined);
  assert.throws(() => applyOperation(d.state, c.balance, { kind: 'receive', b5: 0, b10: 2 }), /restant/);
  assert.throws(() => applyOperation(d.state, c.balance, { kind: 'init', b5: 10, b10: 10, token }), /déjà/);
});
test('un retrait est borné, signé par un QR et ne disparaît pas en cas de stock négatif', () => {
  for (const [b5, b10] of [['0', '0'], ['-1', '1'], ['1.5', '1'], ['11', '0'], ['1e0', '0']]) {
    assert.throws(() => withdrawal({ token, name: 'Équipe', b5, b10 }));
  }
  assert.throws(() => withdrawal({ token: '', name: 'Équipe', b5: 1, b10: 0 }), /QR/);
  const movement = withdrawal({ token, name: 'Équipe', b5: 3, b10: 0 });
  assert.deepEqual(subtractWithdrawal({ b5: 1, b10: 2 }, movement, 'id'), { b5: -2, b10: 2, lastWithdrawal: 'id' });
});
test('le QR est rendu sans contenir de requête vers un service de génération', () => {
  const link = 'https://mycro99.github.io/CRBO/retrait-oxygene.html#' + token;
  const svg = qrSvg(link);
  assert.match(svg, /^<svg[^>]+viewBox="0 0 45 45"/);
  assert.match(svg, /<path d="M\d+ \d+h1v1h-1z/);
  assert.notEqual(svg, qrSvg(link.replace(/a+$/, 'b'.repeat(32))));
});

test('les couchées suivent les retraits par format, les réceptions partielles et les corrections', () => {
  const count = emptyCounts;
  const previous = { token, ordered: { b5: 0, b10: 0 } };
  const full = { b5: 5, b10: 4, lastWithdrawal: '' };
  assert.equal(count(previous, full), null, 'ne pas inventer le solde de bouteilles déjà couchées');
  const baseline = applyOperation(previous, full, { kind: 'countEmpties', b5: 1, b10: 2 });
  assert.equal(baseline.balance, undefined, 'le comptage ne change pas les pleines');
  assert.deepEqual(count(baseline.state, full), { b5: 1, b10: 2 });
  const afterQR = subtractWithdrawal(full, { b5: 2, b10: 1 }, 'qr');
  assert.deepEqual(count(baseline.state, afterQR), { b5: 3, b10: 3 });

  const order = applyOperation(baseline.state, afterQR, { kind: 'order', b5: 6, b10: 3 });
  assert.deepEqual(count(order.state, afterQR), { b5: 3, b10: 3 });
  const partial = applyOperation(order.state, afterQR, { kind: 'receive', b5: 2, b10: 3 });
  assert.deepEqual(partial.state.ordered, { b5: 4, b10: 0 });
  assert.deepEqual(partial.balance, { b5: 5, b10: 6, lastWithdrawal: 'qr' });
  assert.deepEqual(count(partial.state, partial.balance), { b5: 1, b10: 0 });

  const surplus = applyOperation(partial.state, partial.balance, { kind: 'receive', b5: 3, b10: 0 });
  assert.deepEqual(surplus.state.ordered, { b5: 1, b10: 0 });
  assert.deepEqual(count(surplus.state, surplus.balance), { b5: 0, b10: 0 });
  const nextQR = subtractWithdrawal(surplus.balance, { b5: 1, b10: 0 }, 'qr2');
  assert.deepEqual(count(surplus.state, nextQR), { b5: 1, b10: 0 }, 'pas de dette après une réception excédentaire');
  const correction = applyOperation(surplus.state, nextQR, { kind: 'correction', b5: -2, b10: 1 });
  assert.deepEqual(count(correction.state, correction.balance), { b5: 1, b10: 0 });
  const recount = applyOperation(correction.state, correction.balance, { kind: 'countEmpties', b5: 0, b10: 0 });
  assert.deepEqual(count(recount.state, correction.balance), { b5: 0, b10: 0 });
  assert.deepEqual(recount.state.ordered, { b5: 1, b10: 0 });
});

test('le nouveau stock commence à zéro bouteille couchée', () => {
  const { state, balance } = applyOperation(null, null, { kind: 'init', token, b5: 5, b10: 2 });
  assert.deepEqual(emptyCounts(state, balance), { b5: 0, b10: 0 });
});
