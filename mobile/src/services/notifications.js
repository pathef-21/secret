import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import api from './api';

let swRegistration = null;
let vapidPublicKey = null;
let webPushActive = false;

const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';

/**
 * 'unsupported' | 'install' (iPhone : ajouter d'abord à l'écran d'accueil)
 * | 'default' | 'granted' | 'denied'
 */
export function getWebPushState() {
  if (!isWeb) return 'unsupported';
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const installed =
    navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  if (isIOS && !installed) return 'install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

function decodeKey(base64Url) {
  const padded = base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4);
  const raw = window.atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

// Préparé à l'avance : l'iPhone exige que l'abonnement suive immédiatement le toucher du bouton
async function prepareWebPush() {
  if (!('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('/sw.js');
  swRegistration = await navigator.serviceWorker.ready;
  if (!vapidPublicKey) {
    const res = await api.get('/notifications/webpush/');
    vapidPublicKey = res.data.public_key;
  }
}

async function subscribeWebPush() {
  if (!swRegistration || !vapidPublicKey) await prepareWebPush();
  let subscription = await swRegistration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await swRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeKey(vapidPublicKey),
    });
  }
  await api.post('/notifications/webpush/', subscription.toJSON());
  webPushActive = true;
}

// À la déconnexion : ce téléphone ne doit plus recevoir les messages de ce compte
export async function disableWebPush() {
  webPushActive = false;
  if (!isWeb || !swRegistration?.pushManager) return;
  try {
    const subscription = await swRegistration.pushManager.getSubscription();
    if (!subscription) return;
    await api.delete('/notifications/webpush/', { data: { endpoint: subscription.endpoint } });
    await subscription.unsubscribe();
  } catch (e) {
    console.warn('Web push unsubscribe failed:', e?.message || e);
  }
}

export async function initNotifications() {
  if (Platform.OS === 'web') {
    if (!isWeb) return;
    try {
      await prepareWebPush();
      if (getWebPushState() === 'granted') await subscribeWebPush();
    } catch (e) {
      console.warn('Web push setup failed:', e?.message || e);
    }
    return;
  }

  // Native iOS / Android Expo Push Token registration
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus === 'granted') {
      const tokenObj = await Notifications.getExpoPushTokenAsync();
      if (tokenObj?.data) {
        await api.post('/notifications/token/', {
          token: tokenObj.data,
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
        });
      }
    }
  } catch (e) {
    console.warn('Native push registration skipped:', e?.message || e);
  }
}

export async function requestNotificationPermission() {
  if (Platform.OS === 'web') {
    const state = getWebPushState();
    if (state === 'install') {
      return {
        granted: false,
        reason: 'Sur iPhone : touche Partager dans Safari, puis « Sur l’écran d’accueil ». Ouvre l’app depuis cette icône et réessaie.',
      };
    }
    if (state === 'unsupported') {
      return { granted: false, reason: 'Ce navigateur ne supporte pas les notifications.' };
    }
    const perm = await window.Notification.requestPermission();
    if (perm !== 'granted') {
      return { granted: false, reason: 'Permission refusée. Autorise les notifications dans les réglages du téléphone.' };
    }
    try {
      await subscribeWebPush();
    } catch (e) {
      console.warn('Web push subscribe failed:', e?.message || e);
      return { granted: false, reason: 'Abonnement impossible pour le moment, réessaie.' };
    }
    return { granted: true };
  }

  const { status } = await Notifications.requestPermissionsAsync();
  if (status === 'granted') {
    await initNotifications();
    return { granted: true };
  }
  return { granted: false, reason: 'Permission refusée.' };
}

export function showLocalNotification(title, body) {
  if (Platform.OS === 'web') {
    // Le serveur notifie déjà cet appareil : pas de doublon
    if (webPushActive) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;
    try {
      if (swRegistration && swRegistration.showNotification) {
        swRegistration.showNotification(title, {
          body,
          icon: '/dashboard-admin/logo.png',
          badge: '/dashboard-admin/logo.png',
          vibrate: [200, 100, 200],
          tag: 'man-ak-bae-msg',
          renotify: true,
        });
      } else {
        new window.Notification(title, {
          body,
          icon: '/dashboard-admin/logo.png',
        });
      }
    } catch (e) {
      console.warn('Web notification error:', e);
    }
  }
}
