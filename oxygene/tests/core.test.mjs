import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOperation, withdrawal, subtractWithdrawal } from '../core.mjs';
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
