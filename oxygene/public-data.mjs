import { initializeApp } from 'https://www.gstatic.com/firebasejs/9.6.8/firebase-app.js';
import { getFirestore, doc, onSnapshot, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/9.6.8/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.mjs';
import { BALANCE_PATH, RECEIPTS, WITHDRAWALS, subtractWithdrawal } from './core.mjs';

const db = getFirestore(initializeApp(firebaseConfig, 'crbo-oxygen-public'));
const balanceRef = doc(db, BALANCE_PATH);

export function watchBalance(next, error) {
  return onSnapshot(balanceRef, { includeMetadataChanges: true }, next, error);
}

export function recordWithdrawal(id, payload) {
  return runTransaction(db, async tx => {
    const receipt = doc(db, RECEIPTS, id);
    const existing = await tx.get(receipt);
    if (existing.exists()) {
      if (existing.data().b5 !== payload.b5 || existing.data().b10 !== payload.b10) {
        throw new Error('Le retrait enregistré porte des quantités différentes. Prévenez le responsable.');
      }
      return;
    }
    const balance = await tx.get(balanceRef);
    const { b5, b10 } = payload;
    tx.set(receipt, { b5, b10 });
    tx.set(doc(db, WITHDRAWALS, id), { ...payload, createdAt: serverTimestamp() });
    tx.set(balanceRef, subtractWithdrawal(balance.data(), payload, id));
  });
}
