import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import apiClient, { BACKEND_URL, abortSessionRequests, TIMEOUTS } from '../config/api';
import { STORAGE_KEY } from '../config/constants';
import axios from 'axios';
import { resetFailedSellerMutations, ensureDbOwner } from '../db/database';

const storeIdOf = (seller) => seller?._id || seller?.id || null;

const saveSession = async (data) => {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  if (data.token) {
    try { await SecureStore.setItemAsync('sellerToken', data.token); } catch (_) {}
  }
};

const clearSession = async () => {
  await AsyncStorage.removeItem(STORAGE_KEY);
  try { await SecureStore.deleteItemAsync('sellerToken'); } catch (_) {}
};

const resetSyncStore = async () => {
  abortSessionRequests(); // d'abord : plus aucune réponse de l'ancien compte ne doit arriver
  try {
    const { useSyncStore } = require('./syncStore');
    useSyncStore.getState().reset();
    const { syncService } = require('../services/syncService');
    await syncService.reset();
  } catch (_) {}
};

const BLOCKED_KEY = 'sellerBlockedInfo';

const loadBlockedInfo = async () => {
  try {
    const raw = await AsyncStorage.getItem(BLOCKED_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch { return null; }
};

const saveBlockedInfo = async (reason) => {
  try { await AsyncStorage.setItem(BLOCKED_KEY, JSON.stringify({ blocked: true, reason: reason || null })); } catch (_) {}
};

const clearBlockedInfo = async () => {
  try { await AsyncStorage.removeItem(BLOCKED_KEY); } catch (_) {}
};

export const useAuthStore = create((set) => ({
  seller: null,
  token: null,
  subscription: null,
  isAuthenticated: false,
  authChecked: false,
  loading: false,
  error: null,
  isResubscriptionToken: false, // true = token limité abonnement uniquement (1h)
  blockedByAdmin: false,        // compte bloqué manuellement par un admin (≠ abonnement expiré)
  adminBlockReason: null,       // raison communiquée par l'admin
  // Inscription simplifiée : boutique en préparation (pas encore validée) et sa liste « Pour mettre en ligne »
  onboarding: null,             // { status: preparing|submitted|live, items, ready, done, total, reviewNote }

  // ─── Liste « Pour mettre votre boutique en ligne » ────────────────────────
  refreshOnboarding: async () => {
    const { seller } = useAuthStore.getState();
    const id = storeIdOf(seller);
    if (!id || seller?.isvalid) return null;
    try {
      const r = await apiClient.get(`/seller/onboarding/${id}`);
      const data = r.data?.data || null;
      if (data) set({ onboarding: data });
      // Boutique validée entre-temps : on repasse en session normale (abonnement d'essai démarré)
      if (data?.status === 'live') {
        const st = useAuthStore.getState();
        const liveSeller = { ...st.seller, isvalid: true, subscriptionStatus: 'trial' };
        await saveSession({ token: st.token, seller: liveSeller, subscription: { ...(st.subscription || {}), status: 'trial' } });
        set({ onboarding: null });
        await useAuthStore.getState().verifyAuth();
      }
      return data;
    } catch (_) { return null; }
  },

  // Mini-formulaire d'une étape (identity | activity | location)
  saveOnboardingStep: async (step, body) => {
    const id = storeIdOf(useAuthStore.getState().seller);
    try {
      const r = await apiClient.post(`/seller/onboarding/${id}/step/${step}`, body);
      const data = r.data?.data;
      if (data) {
        set({ onboarding: data });
        // Nom de boutique, logo… : on garde la fiche locale à jour
        if (data.values) {
          const st = useAuthStore.getState();
          const seller = { ...st.seller, name: data.values.name, userName2: data.values.userName2 };
          set({ seller });
          saveSession({ token: st.token, seller, subscription: st.subscription }).catch(() => {});
        }
      }
      return { success: true, data };
    } catch (e) {
      const d = e.response?.data;
      return { success: false, error: d?.message || 'Enregistrement impossible. Vérifiez votre connexion.', field: d?.field };
    }
  },

  // Pièce d'identité (image ou PDF) ou logo : asset = { uri, mimeType?, name? }
  uploadOnboardingFile: async (kind, asset) => {
    const id = storeIdOf(useAuthStore.getState().seller);
    try {
      const uri = asset.uri;
      const ext = (asset.name || uri).split('?')[0].split('.').pop()?.toLowerCase() || 'jpg';
      const type = asset.mimeType || (ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : 'image/jpeg');
      const form = new FormData();
      form.append('file', { uri, name: asset.name || `${kind}.${ext}`, type });
      const r = await apiClient.post(`/seller/onboarding/${id}/${kind}`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: TIMEOUTS.UPLOAD,
      });
      const data = r.data?.data;
      if (data) {
        set({ onboarding: data });
        if (kind === 'logo' && data.values?.logo) {
          const st = useAuthStore.getState();
          const seller = { ...st.seller, logo: data.values.logo };
          set({ seller });
          saveSession({ token: st.token, seller, subscription: st.subscription }).catch(() => {});
        }
      }
      return { success: true, data };
    } catch (e) {
      const d = e.response?.data;
      return { success: false, error: d?.message || 'Envoi impossible. Vérifiez votre connexion et réessayez.' };
    }
  },

  submitOnboarding: async () => {
    const { seller } = useAuthStore.getState();
    const id = storeIdOf(seller);
    try {
      const r = await apiClient.post(`/seller/onboarding/${id}/submit`);
      if (r.data?.data) set({ onboarding: r.data.data });
      return { success: true, message: r.data?.message };
    } catch (e) {
      const d = e.response?.data;
      if (d?.checklist) set({ onboarding: { ...(useAuthStore.getState().onboarding || {}), ...d.checklist } });
      return { success: false, error: d?.message || 'Envoi impossible. Vérifiez votre connexion.' };
    }
  },

  // ─── Ouvre la session à partir d'une réponse de connexion / d'inscription ─
  applyLoginResponse: async (data) => {
    const token = data?.token;
    const seller = data?.user || data?.seller;
    if (!token || !seller) return { success: false, error: 'Réponse serveur invalide' };
    const preparing = data.accountStatus === 'preparing';
    const subscription = {
      planName: data.subscription?.current?.planType || 'Starter',
      status: preparing ? 'preparing' : (data.subscription?.statusInfo?.status || seller.subscriptionStatus || 'active'),
      endDate: preparing ? null : (data.subscription?.current?.endDate || null),
      daysRemaining: preparing ? null : (data.subscription?.daysRemaining ?? null),
      commission: data.subscription?.current?.commission ?? 5,
    };
    await saveSession({ token, seller, subscription });
    await ensureDbOwner(storeIdOf(seller)).catch(() => {}); // cache d'une autre boutique → vidé
    set({
      seller, token, subscription, isAuthenticated: true, loading: false, error: null, isResubscriptionToken: false,
      onboarding: preparing ? (data.onboarding || null) : null,
    });
    return { success: true, preparing };
  },

  // ─── Vérification au démarrage de l'app ───────────────────────────────────
  verifyAuth: async () => {
    try {
      // Vérifie d'abord si le compte a été bloqué par un admin (persiste entre les redémarrages)
      const blockedInfo = await loadBlockedInfo();
      if (blockedInfo?.blocked) {
        return set({
          authChecked: true,
          isAuthenticated: false,
          blockedByAdmin: true,
          adminBlockReason: blockedInfo.reason || null,
        });
      }

      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (!raw) return set({ authChecked: true });

      const stored = JSON.parse(raw);
      if (!stored.token || !stored.seller) return set({ authChecked: true });

      const sellerId = stored.seller?.id || stored.seller?._id;
      // App relancée : le cache doit appartenir à cette boutique
      await ensureDbOwner(sellerId).catch(() => {});

      if (sellerId) {
        try {
          // GET /Sellerverify/:id — retourne { message, isvalid, subscriptionStatus }
          const res = await axios.get(`${BACKEND_URL}/Sellerverify/${sellerId}`, {
            headers: { Authorization: `Bearer ${stored.token}` },
            timeout: 8000,
          });

          if (res.data?.code === 'ACCOUNT_SUSPENDED' || res.data?.code === 'ACCOUNT_BLOCKED' || res.data?.isAdminBlock === true) {
            const isAdminBlock = res.data?.code === 'ACCOUNT_BLOCKED' || res.data?.isAdminBlock === true;
            if (isAdminBlock) {
              // Bloc admin : déconnecte + persiste la raison
              const reason = res.data?.reason || res.data?.message || null;
              await saveBlockedInfo(reason);
              await clearSession();
              return set({ seller: null, token: null, isAuthenticated: false, authChecked: true, blockedByAdmin: true, adminBlockReason: reason });
            }
            // Garde la session avec statut suspendu → le navigator affiche le mur abonnement
            return set({
              seller: stored.seller, token: stored.token,
              subscription: { ...(stored.subscription || {}), status: 'suspended' },
              isAuthenticated: true, authChecked: true,
            });
          }

          // Boutique en préparation (inscription simplifiée) : pas d'abonnement actif à vérifier
          if (res.data?.accountStatus === 'preparing') {
            const prepSeller = { ...stored.seller, isvalid: false, subscriptionStatus: 'preparing' };
            const prepSub = { ...(stored.subscription || {}), status: 'preparing', daysRemaining: null };
            await saveSession({ token: stored.token, seller: prepSeller, subscription: prepSub });
            set({ seller: prepSeller, token: stored.token, subscription: prepSub, isAuthenticated: true, authChecked: true, isResubscriptionToken: false });
            useAuthStore.getState().refreshOnboarding().catch(() => {});
            return;
          }

          // Mise à jour des champs dynamiques (isvalid, subscriptionStatus)
          const updatedSeller = {
            ...stored.seller,
            isvalid: res.data?.isvalid ?? stored.seller?.isvalid,
            subscriptionStatus: res.data?.subscriptionStatus ?? stored.seller?.subscriptionStatus,
          };
          await saveSession({ token: stored.token, seller: updatedSeller, subscription: stored.subscription });
          set({ seller: updatedSeller, token: stored.token, subscription: stored.subscription || null, isAuthenticated: true, authChecked: true, isResubscriptionToken: false });

          // Rafraîchit subscription ET logo en arrière-plan (non bloquant)
          // subscription.daysRemaining doit être recalculé côté serveur à chaque démarrage
          // Ne pas lancer si un agent est connecté : son token serait injecté sur ces routes vendeur
          try {
            const { useAgentStore } = require('./agentStore');
            if (useAgentStore.getState().isAuthenticated) return;
          } catch (_) {}
          Promise.allSettled([
            // Abonnement frais depuis le serveur
            apiClient.get('/api/seller/subscription/complete-status', {
              headers: { Authorization: `Bearer ${stored.token}` },
            }).then(r => {
              const data = r.data?.data;
              if (!data) return;
              const freshSubscription = {
                planName:     data.activeSubscription?.planType || stored.subscription?.planName || 'Starter',
                status:       data.statusInfo?.status || stored.subscription?.status || 'active',
                endDate:      data.activeSubscription?.endDate || null,
                daysRemaining: (data.statusInfo?.status === 'trial' || data.statusInfo?.status === 'active') && data.activeSubscription?.endDate
                  ? Math.ceil((new Date(data.activeSubscription.endDate) - new Date()) / (1000 * 60 * 60 * 24))
                  : null,
                commission:   data.activeSubscription?.commission ?? stored.subscription?.commission ?? 5,
              };
              saveSession({ token: stored.token, seller: updatedSeller, subscription: freshSubscription });
              set({ subscription: freshSubscription });
            }),

            // Logo et businessProfile si absents
            (!updatedSeller.logo || !updatedSeller.businessProfile)
              ? apiClient.get(`/getSeller/${sellerId}`, {
                  headers: { Authorization: `Bearer ${stored.token}` },
                }).then(r => {
                  const full = r.data?.data || r.data?.seller || r.data;
                  if (full) {
                    const withExtras = {
                      ...updatedSeller,
                      ...(full.logo            && { logo: full.logo }),
                      ...(full.phone           && { phone: full.phone }),
                      ...(full.businessProfile && { businessProfile: full.businessProfile }),
                    };
                    saveSession({ token: stored.token, seller: withExtras, subscription: stored.subscription });
                    set({ seller: withExtras });
                  }
                })
              : Promise.resolve(),
          ]).catch(() => {});
          return;
        } catch (networkErr) {
          if (!networkErr.response) {
            return set({ seller: stored.seller, token: stored.token, subscription: stored.subscription || null, isAuthenticated: true, authChecked: true });
          }
          if (networkErr.response?.status === 401) {
            await clearSession();
            return set({ seller: null, token: null, isAuthenticated: false, authChecked: true });
          }
          if (networkErr.response?.status === 403) {
            // Token resubscription → garder connecté avec statut suspendu
            return set({
              seller: stored.seller, token: stored.token,
              subscription: { ...(stored.subscription || {}), status: stored.subscription?.status || 'suspended' },
              isAuthenticated: true, authChecked: true, isResubscriptionToken: true,
            });
          }
          return set({ seller: stored.seller, token: stored.token, subscription: stored.subscription || null, isAuthenticated: true, authChecked: true });
        }
      }

      set({ seller: stored.seller, token: stored.token, subscription: stored.subscription || null, isAuthenticated: true, authChecked: true });
    } catch (_) {
      set({ authChecked: true });
    }
  },

  // ─── Connexion ────────────────────────────────────────────────────────────
  login: async (identifier, password) => {
    set({ loading: true, error: null });
    try {
      // Détecte email vs numéro de téléphone
      const isPhone = /^[+\d][\d\s\-().]{5,}$/.test(identifier.trim());
      const body = isPhone
        ? { phoneNumber: identifier.trim(), password }
        : { email: identifier.trim().toLowerCase(), password };

      const res = await apiClient.post('/SellerLogin', body);
      const data = res.data;

      // Réponse : { token, user, subscription, accountStatus? ('preparing' = boutique en préparation) }
      const applied = await useAuthStore.getState().applyLoginResponse(data);
      if (!applied.success) {
        set({ loading: false, error: applied.error });
        return applied;
      }
      const token = data.token;
      const seller = data.user || data.seller;
      const subscription = useAuthStore.getState().subscription;

      // Rescue les mutations vendeur bloquées sur 'failed' (ex: token expiré)
      try {
        const reset = await resetFailedSellerMutations();
        if (reset > 0) {
          const mod = require('../services/syncService');
          (mod.syncService || mod.default || mod).pushPendingMutations();
        }
      } catch (_) {}

      // Warm cache — précharge toutes les entités en arrière-plan (fire-and-forget)
      // Garantit que les pages jamais visitées ont des données offline dès la 1ère session
      try {
        const mod = require('../services/syncService');
        (mod.syncService || mod.default || mod).pullAll().catch(() => {});
      } catch (_) {}

      // Le login ne retourne pas logo — on le charge en arrière-plan
      const sellerId = seller?.id || seller?._id;
      if (sellerId) {
        apiClient.get(`/getSeller/${sellerId}`)
          .then(r => {
            const fullSeller = r.data?.data || r.data?.seller || r.data;
            if (fullSeller) {
              const updated = {
                ...seller,
                ...(fullSeller.logo            && { logo: fullSeller.logo }),
                ...(fullSeller.phone           && { phone: fullSeller.phone }),
                ...(fullSeller.storeName       && { storeName: fullSeller.storeName }),
                ...(fullSeller.businessProfile && { businessProfile: fullSeller.businessProfile }),
              };
              saveSession({ token, seller: updated, subscription });
              set({ seller: updated });
            }
          })
          .catch(() => {});
      }

      return { success: true };
    } catch (e) {
      const status  = e.response?.status;
      const errData = e.response?.data;

      // 403 avec token + accountStatus abonnement → suspended / no_subscription
      // Le web redirige vers /abonnement — on connecte avec le statut bloquant
      // pour que le navigator affiche le mur d'abonnement au lieu du message d'erreur.
      // On exclut pending_validation (pas de token dans ce cas de toute façon).
      const isSubscriptionBlock = status === 403
        && errData?.token
        && (errData?.accountStatus === 'suspended' || errData?.canReactivate === true
            || errData?.statusInfo?.status === 'no_subscription'
            || errData?.accessibility?.canResubscribe === true);

      // 403 bloc admin : compte désactivé manuellement par un admin
      const isAdminBlock = status === 403
        && (errData?.code === 'ACCOUNT_BLOCKED'
            || errData?.isAdminBlock === true
            || (!errData?.token && (
                errData?.message === 'Compte vendeur inactif'
                || errData?.error?.includes('actif'))));

      if (isAdminBlock) {
        const reason = errData?.suspensionReason || errData?.message || errData?.error || null;
        await saveBlockedInfo(reason);
        set({ loading: false, blockedByAdmin: true, adminBlockReason: reason });
        return { success: false, blocked: true, reason };
      }

      if (isSubscriptionBlock) {
        const seller = errData.user || errData.seller || {};
        const subStatus = errData.statusInfo?.status || errData.completeStatus?.statusInfo?.status || 'suspended';
        const subscription = {
          planName:      errData.subscription?.current?.planType || seller.planType || 'Starter',
          status:        subStatus === 'no_subscription' ? 'no_subscription' : 'suspended',
          daysRemaining: null,
          commission:    5,
        };
        await saveSession({ token: errData.token, seller, subscription });
        await ensureDbOwner(storeIdOf(seller)).catch(() => {});
        set({ seller, token: errData.token, subscription, isAuthenticated: true, loading: false, error: null, isResubscriptionToken: true });
        return { success: true };
      }

      const msg = errData?.message || 'Erreur de connexion. Vérifiez votre connexion internet.';
      set({ loading: false, error: msg });
      return { success: false, error: msg };
    }
  },

  // ─── Bloc admin : déconnecte + persiste la raison ───────────────────────
  markBlockedByAdmin: async (reason = null) => {
    await saveBlockedInfo(reason);
    await clearSession();
    await resetSyncStore();
    try {
      const { mutationQueue } = require('../services/mutationQueue');
      mutationQueue.reset();
    } catch (_) {}
    set({ seller: null, token: null, isAuthenticated: false, authChecked: true,
          isResubscriptionToken: false, blockedByAdmin: true, adminBlockReason: reason || null });
  },

  // Efface le flag de blocage admin (appelé quand l'utilisateur clique "Retour à la connexion")
  clearBlockedFlag: async () => {
    await clearBlockedInfo();
    set({ blockedByAdmin: false, adminBlockReason: null });
  },

  // ─── Déconnexion ──────────────────────────────────────────────────────────
  logout: async () => {
    await clearSession();
    await clearBlockedInfo();
    await resetSyncStore();
    try {
      const { mutationQueue } = require('../services/mutationQueue');
      mutationQueue.reset();
    } catch (_) {}
    set({ seller: null, token: null, isAuthenticated: false, authChecked: true, error: null, onboarding: null,
          isResubscriptionToken: false, blockedByAdmin: false, adminBlockReason: null });
  },

  // Logout forcé (401 intercepté par axios)
  forceLogout: async () => {
    await clearSession();
    await resetSyncStore();
    set({ seller: null, token: null, isAuthenticated: false, authChecked: true,
          isResubscriptionToken: false });
  },

  updateSeller: async (data) => {
    const state = useAuthStore.getState();
    const updated = { ...state.seller, ...data };
    await saveSession({ token: state.token, seller: updated, subscription: state.subscription });
    set({ seller: updated });
  },

  // Met à jour le statut d'abonnement en mémoire + AsyncStorage (appelé après essai/activation)
  updateSubscription: async (newSub) => {
    const state = useAuthStore.getState();
    const merged = { ...state.subscription, ...newSub };
    await saveSession({ token: state.token, seller: state.seller, subscription: merged });
    set({ subscription: merged });
  },

  clearError: () => set({ error: null }),
}));
