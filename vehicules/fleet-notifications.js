const url = 'https://crbo-demandes-materiel.mycro99.chatgpt.site/api/vehicle-notifications';
const root = new URL('./', import.meta.url);

async function call(user, action, data = {}) {
  const response = await fetch(url, {
    method: 'POST',
    keepalive: action === 'notify',
    headers: {
      Authorization: 'Bearer ' + await user.getIdToken(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action, ...data }),
    signal: AbortSignal.timeout(25000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Notifications indisponibles.');
  return result;
}

export function notifyVehicleChange(user, operationId) {
  return call(user, 'notify', { operationId });
}

function keyBytes(key) {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '=');
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
}

export function setupVehicleNotifications(button, status) {
  let user, registration, subscription, settings;
  let generation = 0;
  let busy = false;

  async function refresh(next) {
    const current = ++generation;
    user = next;
    settings = undefined;
    button.hidden = true;
    button.disabled = true;
    status.textContent = '';
    if (!user) return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      status.textContent = 'Sur iPhone, ouvrez CRBO depuis l’écran d’accueil pour activer les notifications véhicules.';
      return;
    }
    try {
      const reg = await navigator.serviceWorker.register(new URL('sw.js', root), { scope: root.pathname });
      if (!reg.active) {
        const worker = reg.installing ?? reg.waiting;
        if (!worker) throw new Error('Notifications indisponibles sur cet appareil.');
        await new Promise((resolve, reject) => {
          const check = () => {
            if (worker.state !== 'activated' && worker.state !== 'redundant') return;
            worker.removeEventListener('statechange', check);
            if (worker.state === 'activated') resolve();
            else reject(new Error('Notifications indisponibles sur cet appareil.'));
          };
          worker.addEventListener('statechange', check);
          check();
        });
      }
      const sub = await reg.pushManager.getSubscription();
      const result = await call(next, 'status', { endpoint: sub?.endpoint });
      if (current !== generation) return;
      registration = reg;
      subscription = sub;
      settings = result;
      button.textContent = result.subscribed ? 'Désactiver les notifications véhicules' : 'Activer les notifications véhicules';
      button.hidden = false;
      button.disabled = busy;
    } catch (error) {
      if (current === generation) status.textContent = error.message;
    }
  }

  button.addEventListener('click', async () => {
    if (!user || !settings || busy) return;
    const owner = user;
    const current = generation;
    busy = true;
    button.disabled = true;
    let message;
    try {
      if (settings.subscribed) {
        await call(owner, 'unsubscribe', { subscription: subscription.toJSON() });
        message = 'Notifications véhicules désactivées sur cet appareil.';
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') throw new Error('Autorisez les notifications dans les réglages de votre navigateur.');
        if (current !== generation) return;
        const sub = subscription ?? await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: keyBytes(settings.publicKey),
        });
        if (current !== generation) return;
        try {
          await call(owner, 'subscribe', { subscription: sub.toJSON() });
        } catch (error) {
          if (!subscription) await sub.unsubscribe().catch(() => {});
          throw error;
        }
        message = 'Notifications véhicules activées sur cet appareil.';
      }
    } catch (error) {
      message = error.message;
    } finally {
      busy = false;
      if (current === generation) {
        const refreshed = refresh(owner);
        const refreshedGeneration = generation;
        await refreshed;
        if (generation === refreshedGeneration && settings && message) status.textContent = message;
      } else if (settings) {
        button.disabled = false;
      }
    }
  });

  return refresh;
}
