// ─── Brouillon produit pendant la prise de photo ──────────────────────────────
// Sur Android, l'appareil photo est une autre app : quand le téléphone manque de
// mémoire, le système ferme Ihambaobab Pro pendant la prise de vue. Au retour,
// l'app redémarre sur l'accueil et le formulaire est perdu.
// On sauvegarde donc le formulaire juste avant d'ouvrir l'appareil photo (ou la
// galerie), puis au redémarrage on rouvre l'écran produit, on remet les champs
// et on récupère la photo via ImagePicker.getPendingResultAsync().
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';

const KEY = 'produit_camera_draft_v1';
const MAX_AGE_MS = 60 * 60 * 1000; // 1 h

// Le base64 est trop lourd pour AsyncStorage : on garde l'uri et on le relit au retour
const stripImage = (img) => (img ? { uri: img.uri, ext: img.ext, isNew: !!img.isNew } : null);

export async function saveCameraDraft(draft) {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify({
      ...draft,
      img1: stripImage(draft.img1),
      img2: stripImage(draft.img2),
      img3: stripImage(draft.img3),
      savedAt: Date.now(),
    }));
  } catch (_) {}
}

export async function clearCameraDraft() {
  try { await AsyncStorage.removeItem(KEY); } catch (_) {}
}

export async function readCameraDraft() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d?.savedAt || Date.now() - d.savedAt > MAX_AGE_MS) {
      await clearCameraDraft();
      return null;
    }
    return d;
  } catch (_) {
    return null;
  }
}

export async function hasCameraDraft() {
  return !!(await readCameraDraft());
}

// Relit le base64 d'une image nouvellement choisie (nécessaire à l'envoi)
export async function rehydrateImage(img) {
  if (!img) return null;
  if (!img.isNew || img.base64) return img;
  try {
    const info = await FileSystem.getInfoAsync(img.uri);
    if (!info.exists) return null; // fichier temporaire supprimé par le système
    const base64 = await FileSystem.readAsStringAsync(img.uri, { encoding: FileSystem.EncodingType.Base64 });
    return { ...img, base64 };
  } catch (_) {
    return null;
  }
}

// Photo prise pendant que l'app était fermée (Android uniquement, sinon null)
export async function getPendingPickerAsset() {
  try {
    let pending = await ImagePicker.getPendingResultAsync();
    if (Array.isArray(pending)) pending = pending[0]; // anciennes versions : tableau
    if (!pending || pending.canceled || pending.code || !pending.assets?.length) return null;
    return pending.assets[0];
  } catch (_) {
    return null;
  }
}
