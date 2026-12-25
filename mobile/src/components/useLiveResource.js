import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import api from '../services/api';

// Charge une ressource, puis la rafraîchit au retour sur l'écran, au "tirer pour actualiser" et toutes les 30 s.
export default function useLiveResource(url, refreshKey) {
  const [data, setData] = useState(null);

  const reload = useCallback(async () => {
    try {
      const res = await api.get(url);
      setData(res.data);
    } catch {
      // Réseau ou serveur en veille : on garde l'affichage précédent
    }
  }, [url]);

  useEffect(() => {
    reload();
  }, [reload, refreshKey]);

  useFocusEffect(
    useCallback(() => {
      reload();
      const timer = setInterval(reload, 30000);
      return () => clearInterval(timer);
    }, [reload])
  );

  return [data, setData, reload];
}
