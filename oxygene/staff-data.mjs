import { initializeApp } from 'https://www.gstatic.com/firebasejs/9.6.8/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/9.6.8/firebase-auth.js';
import { getFirestore, doc, collection, onSnapshot, onSnapshotsInSync, query, orderBy, limit, runTransaction, serverTimestamp, getDocFromServer } from 'https://www.gstatic.com/firebasejs/9.6.8/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.mjs';
import { applyOperation, STOCK_PATH, BALANCE_PATH, WITHDRAWALS, ACTIONS } from './core.mjs?v=3';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const stock = doc(db, STOCK_PATH), balance = doc(db, BALANCE_PATH);
const options = { includeMetadataChanges: true };

export const watchAuth = handler => onAuthStateChanged(auth, handler);
export const watchInSync = handler => onSnapshotsInSync(db, handler);
export const verifyStaff = async uid => (await getDocFromServer(doc(db, 'crboOxygenStaff', uid))).data()?.enabled === true;
export function watchStock(next, error) {
  return onSnapshot(stock, options, next, error);
}
export function watchBalance(next, error) {
  return onSnapshot(balance, options, next, error);
}
export function watchHistory(kind, next, error) {
  return onSnapshot(query(collection(db, kind === 'withdrawal' ? WITHDRAWALS : ACTIONS),
    orderBy('createdAt', 'desc'), limit(60)), options, next, error);
}
export function recordAction(id, action) {
  const user = auth.currentUser;
  if (!user) throw new Error('Reconnectez-vous à l’espace Staff.');
  return runTransaction(db, async tx => {
    const audit = doc(db, ACTIONS, id);
    if ((await tx.get(audit)).exists()) return;
    const current = (await tx.get(stock)).data();
    const currentBalance = (await tx.get(balance)).data();
    const result = applyOperation(current, currentBalance, action);
    tx.set(stock, result.state);
    if (result.balance) tx.set(balance, result.balance);
    tx.set(audit, { kind: action.kind, b5: action.b5, b10: action.b10,
      note: action.note || '', name: user.email || user.uid, createdAt: serverTimestamp() });
  });
}
