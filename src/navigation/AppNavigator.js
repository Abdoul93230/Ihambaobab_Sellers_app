import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, ActivityIndicator, Text, TouchableOpacity, StyleSheet, StatusBar, Alert, Image, Modal, TextInput } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { checkImageSize } from '../utils/imageUtils';
import CachedImage from '../components/CachedImage';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator, BottomTabBar } from '@react-navigation/bottom-tabs';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { navigationRef } from './RootNavigation';
import { readCameraDraft } from '../services/cameraDraftService';
import { useNavigation } from '@react-navigation/native';
import { useAuthStore } from '../stores/authStore';
import { useAgentStore } from '../stores/agentStore';
import { useTheme } from '../context/ThemeContext';
import { TourTabProvider, useTourTabContext } from '../context/TourTabContext';
import { useTourOverlayStore } from '../stores/tourOverlayStore';
import DashboardTour from '../components/DashboardTour';
import { socketService } from '../services/socketService';
import { useSyncStore } from '../stores/syncStore';
import Toast from 'react-native-toast-message';

import LoginScreen from '../screens/LoginScreen';
import AgentLoginScreen from '../screens/AgentLoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';
import AbonnementScreen, { AbonnementWallScreen } from '../screens/AbonnementScreen';
import AccountBlockedScreen from '../screens/AccountBlockedScreen';
import DashboardScreen from '../screens/DashboardScreen';
import VenteScreen from '../screens/VenteScreen';
import ProduitsScreen from '../screens/ProduitsScreen';
import ProduitUpdateScreen from '../screens/ProduitUpdateScreen';
import ImportMasseScreen from '../screens/ImportMasseScreen';
import CommandesScreen from '../screens/CommandesScreen';
import PlusScreen from '../screens/PlusScreen';
import PortefeuilleScreen from '../screens/PortefeuilleScreen';
import InventaireScreen from '../screens/InventaireScreen';
import BannièresScreen from '../screens/BannièresScreen';
import CarnetCreancesScreen from '../screens/CarnetCreancesScreen';
import BilanVentesScreen from '../screens/BilanVentesScreen';
import SellerSettingsScreen from '../screens/SellerSettingsScreen';
import NotificationsScreen from '../screens/NotificationsScreen';
import AgentsScreen from '../screens/AgentsScreen';
import AgentHistoriqueScreen from '../screens/AgentHistoriqueScreen';
import AgentsPerformanceScreen from '../screens/AgentsPerformanceScreen';
import PerformanceProduitsScreen from '../screens/PerformanceProduitsScreen';
import AlertesStockScreen from '../screens/AlertesStockScreen';
import AProposScreen from '../screens/AProposScreen';
import LegalScreen from '../screens/LegalScreen';
import MonBadgeScreen from '../screens/MonBadgeScreen';
import SyncIndicator from '../components/SyncIndicator';
import PhotoProfileModal from '../components/PhotoProfileModal';
import { useNotificationStore } from '../stores/notificationStore';

const Stack = createStackNavigator();
const Tab = createBottomTabNavigator();

// Exactement comme BOTTOM_NAV du web
const BOTTOM_NAV = [
  { name: 'Dashboard',    label: 'Accueil',      icon: 'home',       iconOut: 'home-outline',       component: DashboardScreen,     hideHeader: false },
  { name: 'Portefeuille', label: 'Portefeuille', icon: 'wallet',     iconOut: 'wallet-outline',     component: PortefeuilleScreen,  hideHeader: false },
  { name: 'Produits',     label: 'Produits',     icon: 'cube',       iconOut: 'cube-outline',       component: ProduitsNavigator,   hideHeader: false },
  { name: 'Vente',        label: 'Caisse',       icon: 'storefront', iconOut: 'storefront-outline', component: VenteScreen,         hideHeader: false },
  { name: 'Plus',         label: 'Paramètres',   icon: 'settings',   iconOut: 'settings-outline',   component: PlusNavigator,       hideHeader: false },
];

// PAGE_TITLES identiques au web
export const PAGE_TITLES = {
  Dashboard:    "Vue d'ensemble",
  Portefeuille: 'Mon Portefeuille',
  Produits:     'Mes produits',
  Vente:        'Caisse Physique',
  Plus:         'Paramètres',
  Abonnement:   'Mon Abonnement',
  Inventaire:   'Inventaire',
  Bannières:       'Bannières',
  CarnetCreances:  'Carnet de créances',
  BilanVentes:        'Bilan des ventes',
  AlertesStock:       'Alertes stock',
  PerformanceProduits:'Performance produits',
};

// ─── Mur abonnement (suspended / no_subscription) ────────────────────────────
function SubscriptionWall() {
  const { colors } = useTheme();
  const { subscription } = useAuthStore();
  const status = subscription?.status;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppHeader pageTitle="Mon Abonnement" />
      <AbonnementWallScreen />
    </View>
  );
}

// ─── Bannière grace_period (insérée dans AppHeader) ───────────────────────────
function GraceBanner() {
  const { subscription } = useAuthStore();
  const { colors } = useTheme();
  const navigation = useNavigation();
  if (subscription?.status !== 'grace_period') return null;
  const days = subscription?.daysRemaining ?? '?';
  return (
    <TouchableOpacity
      style={styles.graceBanner}
      onPress={() => navigation.navigate('Abonnement')}
      activeOpacity={0.85}
    >
      <Ionicons name="warning-outline" size={14} color="#fff" />
      <Text style={styles.graceBannerText}>
        Période de grâce — {days}j avant suspension. Renouveler →
      </Text>
    </TouchableOpacity>
  );
}

// ─── Top Header (identique au web) ───────────────────────────────────────────
function AppHeader({ pageTitle }) {
  const { colors, isDark, toggleTheme } = useTheme();
  const { seller, subscription } = useAuthStore();
  const navigation = useNavigation();
  const [photoVisible, setPhotoVisible] = useState(false);
  const unreadCount = useNotificationStore(s => s.unreadCount());

  const initial = (seller?.storeName || seller?.name || 'V').charAt(0).toUpperCase();
  const subStatus = subscription?.status;
  const isBlocked = subStatus === 'suspended' || subStatus === 'no_subscription';

  return (
    <SafeAreaView edges={['top']} style={[styles.headerSafe, { backgroundColor: colors.bgCard, borderBottomColor: colors.border }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <SyncIndicator />
      <View style={styles.headerRow}>
        {/* Gauche : titre + store */}
        <View style={styles.headerLeft}>
          <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>{pageTitle}</Text>
          <Text style={[styles.headerStore, { color: colors.textMuted }]} numberOfLines={1}>
            {seller?.storeName || 'Votre boutique'}
          </Text>
        </View>

        {/* Droite : dark mode + notif + avatar */}
        <View style={styles.headerRight}>
          {/* Toggle thème */}
          <TouchableOpacity
            onPress={toggleTheme}
            style={[styles.headerBtn, { backgroundColor: colors.bgHover }]}
            activeOpacity={0.7}
          >
            <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={18} color={colors.textSub} />
          </TouchableOpacity>

          {/* Notifications — masquées si compte bloqué (pas de screen Notifications dans ce contexte) */}
          {!isBlocked && (
            <TouchableOpacity
              style={[styles.headerBtn, { backgroundColor: colors.bgHover }]}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('Notifications')}
            >
              <Ionicons name="notifications-outline" size={18} color={colors.textSub} />
              {unreadCount > 0 && (
                <View style={styles.notifBadge}>
                  <Text style={styles.notifBadgeText}>
                    {unreadCount > 9 ? '9+' : String(unreadCount)}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          )}

          {/* Avatar cliquable → PhotoProfileModal (masqué si bloqué) */}
          {!isBlocked && (
            <TouchableOpacity
              style={[styles.avatar, { backgroundColor: seller?.logo ? colors.bgHover : colors.primary }]}
              onPress={() => setPhotoVisible(true)}
              activeOpacity={0.8}
            >
              {seller?.logo
                ? <CachedImage uri={seller.logo} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />
                : <Text style={styles.avatarText}>{initial}</Text>
              }
            </TouchableOpacity>
          )}
        </View>
      </View>

      {!isBlocked && <PhotoProfileModal visible={photoVisible} onClose={() => setPhotoVisible(false)} />}
      <GraceBanner />
    </SafeAreaView>
  );
}

// ─── Tab Navigator avec header custom ────────────────────────────────────────
// Stack imbriqué pour la section Produits (liste + détail/update)
const ProduitsStack = createStackNavigator();
function ProduitsNavigator() {
  return (
    <ProduitsStack.Navigator screenOptions={{ headerShown: false }}>
      <ProduitsStack.Screen name="ProduitsList" component={ProduitsScreen} />
      <ProduitsStack.Screen name="ProduitUpdate" component={ProduitUpdateScreen} />
      <ProduitsStack.Screen name="ImportMasse" component={ImportMasseScreen} />
    </ProduitsStack.Navigator>
  );
}

const PlusStack = createStackNavigator();
function PlusNavigator() {
  return (
    <PlusStack.Navigator screenOptions={{ headerShown: false }}>
      <PlusStack.Screen name="PlusMain" component={PlusScreen} />
    </PlusStack.Navigator>
  );
}

// ─── Header simplifié pour l'agent ───────────────────────────────────────────
function AgentHeader({ pageTitle }) {
  const { colors, isDark, toggleTheme } = useTheme();
  const { agent, logout, updatePhoto, updateName } = useAgentStore();
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [editingName,    setEditingName]    = useState(false);
  const [nameInput,      setNameInput]      = useState('');
  const [savingName,     setSavingName]     = useState(false);

  const handlePickPhoto = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission requise', 'Autorisez l\'accès à la galerie pour changer votre photo.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
        base64: true,
      });
      if (result.canceled || !result.assets?.[0]?.base64) return;
      if (!checkImageSize(result.assets[0])) return;
      setUploadingPhoto(true);
      const base64 = `data:image/jpeg;base64,${result.assets[0].base64}`;
      const res = await updatePhoto(base64);
      if (!res.success) Alert.alert('Erreur', res.error || 'Impossible d\'enregistrer la photo.');
    } catch (_) {
      Alert.alert('Erreur', 'Impossible de charger l\'image.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveName = async () => {
    if (!nameInput.trim()) return;
    setSavingName(true);
    const res = await updateName(nameInput.trim());
    setSavingName(false);
    if (res.success) {
      setEditingName(false);
    } else {
      Alert.alert('Erreur', res.error || 'Impossible de mettre à jour le nom.');
    }
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.headerSafe, { backgroundColor: colors.bgCard, borderBottomColor: colors.border }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={styles.headerRow}>
        {/* Avatar agent (tap pour changer la photo) */}
        <TouchableOpacity onPress={handlePickPhoto} activeOpacity={0.8} style={styles.agentAvatarWrap}>
          {uploadingPhoto ? (
            <View style={[styles.agentAvatarCircle, { backgroundColor: colors.bgHover }]}>
              <ActivityIndicator size="small" color={colors.primary} />
            </View>
          ) : agent?.photo ? (
            <Image source={{ uri: agent.photo }} style={styles.agentAvatarCircle} />
          ) : (
            <View style={[styles.agentAvatarCircle, { backgroundColor: colors.primary + '22' }]}>
              <Text style={[styles.agentAvatarLetter, { color: colors.primary }]}>
                {(agent?.name || '?')[0].toUpperCase()}
              </Text>
            </View>
          )}
          <View style={[styles.agentAvatarEditDot, { backgroundColor: colors.primary }]}>
            <Ionicons name="camera" size={8} color="#fff" />
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.headerLeft, { flex: 1 }]}
          onPress={() => { setNameInput(agent?.name || ''); setEditingName(true); }}
          activeOpacity={0.7}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>{agent?.name || pageTitle}</Text>
            <Ionicons name="pencil-outline" size={12} color={colors.textMuted} />
          </View>
          <Text style={[styles.headerStore, { color: colors.textMuted }]} numberOfLines={1}>
            {agent?.storeName || 'Caisse'}
          </Text>
        </TouchableOpacity>

        <View style={styles.headerRight}>
          {/* Toggle thème */}
          <TouchableOpacity
            onPress={toggleTheme}
            style={[styles.headerBtn, { backgroundColor: colors.bgHover }]}
            activeOpacity={0.7}
          >
            <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={18} color={colors.textSub} />
          </TouchableOpacity>
          {/* Déconnexion */}
          <TouchableOpacity
            style={[styles.headerBtn, { backgroundColor: colors.bgDanger }]}
            onPress={() => {
              Alert.alert('Déconnexion', 'Quitter la session caissier ?', [
                { text: 'Annuler', style: 'cancel' },
                { text: 'Quitter', style: 'destructive', onPress: logout },
              ]);
            }}
            activeOpacity={0.7}
          >
            <Ionicons name="log-out-outline" size={18} color="#EF4444" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Modal édition nom */}
      <Modal visible={editingName} transparent animationType="fade" onRequestClose={() => setEditingName(false)}>
        <TouchableOpacity style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center' }} activeOpacity={1} onPress={() => setEditingName(false)}>
          <TouchableOpacity activeOpacity={1} onPress={() => {}}>
            <View style={[styles.nameModal, { backgroundColor: colors.bgCard }]}>
              <Text style={[styles.nameModalTitle, { color: colors.text }]}>Modifier mon nom</Text>
              <View style={[styles.nameInputWrap, { backgroundColor: colors.bg, borderColor: colors.border }]}>
                <TextInput
                  style={[styles.nameInput, { color: colors.text }]}
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder="Votre nom"
                  placeholderTextColor={colors.textDisabled}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={handleSaveName}
                />
              </View>
              <View style={styles.nameModalBtns}>
                <TouchableOpacity
                  style={[styles.nameModalBtn, { backgroundColor: colors.bgHover }]}
                  onPress={() => setEditingName(false)}
                >
                  <Text style={[styles.nameModalBtnText, { color: colors.textMuted }]}>Annuler</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.nameModalBtn, { backgroundColor: colors.primary }]}
                  onPress={handleSaveName}
                  disabled={savingName}
                >
                  {savingName
                    ? <ActivityIndicator size="small" color="#fff" />
                    : <Text style={[styles.nameModalBtnText, { color: '#fff' }]}>Enregistrer</Text>
                  }
                </TouchableOpacity>
              </View>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

// ─── Navigator restreint pour l'agent (caisse + historique) ──────────────────
function AgentTabNavigator() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const AGENT_TITLES = {
    Vente:           'Caisse Physique',
    AgentHistorique: 'Mes ventes',
  };

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        header: () => <AgentHeader pageTitle={AGENT_TITLES[route.name] || route.name} />,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.bgCard,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 60 + insets.bottom,
          paddingBottom: insets.bottom + 6,
          paddingTop: 4,
        },
        tabBarLabelStyle: { fontSize: 9, fontWeight: '700' },
      })}
    >
      <Tab.Screen
        name="Vente"
        component={VenteScreen}
        options={{
          tabBarLabel: 'Caisse',
          tabBarIcon: ({ focused, color }) => (
            <View style={[styles.tabIconWrap, focused && { backgroundColor: colors.primaryLight }]}>
              <Ionicons name={focused ? 'storefront' : 'storefront-outline'} size={20} color={color} />
            </View>
          ),
        }}
      />
      <Tab.Screen
        name="AgentHistorique"
        component={AgentHistoriqueScreen}
        options={{
          tabBarLabel: 'Historique',
          tabBarIcon: ({ focused, color }) => (
            <View style={[styles.tabIconWrap, focused && { backgroundColor: colors.primaryLight }]}>
              <Ionicons name={focused ? 'receipt' : 'receipt-outline'} size={20} color={color} />
            </View>
          ),
        }}
      />
    </Tab.Navigator>
  );
}

// Overlay du tour guidé — rendu APRÈS NavigationContainer pour s'afficher au-dessus de la tabbar
function TourPortal() {
  const { show, targets, hasPosAccess, onDone, onRemeasure } = useTourOverlayStore();
  if (!show) return null;
  // Pas de asOverlay : on utilise le Modal natif de DashboardTour.
  // TourPortal est déjà hors NavigationContainer → le Modal passe au-dessus du tab bar.
  return (
    <DashboardTour
      targets={targets}
      hasPosAccess={hasPosAccess}
      onDone={onDone}
      onRemeasure={onRemeasure}
    />
  );
}

// Tab bar custom — pose un ref sur le conteneur pour mesurer sa position exacte
function MeasurableTabBar(props) {
  const ctx = useTourTabContext();
  return (
    <View
      ref={ctx?.tabBarRef}
      onLayout={() => setTimeout(() => ctx?.onTabBarLayout(), 200)}
      collapsable={false}
    >
      <BottomTabBar {...props} />
    </View>
  );
}

function TabNavigator() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tab.Navigator
      tabBar={(props) => <MeasurableTabBar {...props} />}
      screenOptions={({ route }) => {
        const tab = BOTTOM_NAV.find(t => t.name === route.name);
        return {
          header: tab?.hideHeader
            ? () => null
            : () => <AppHeader pageTitle={PAGE_TITLES[route.name] || route.name} />,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarStyle: {
            backgroundColor: colors.bgCard,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            height: 60 + insets.bottom,
            paddingBottom: insets.bottom + 6,
            paddingTop: 4,
          },
          tabBarLabelStyle: { fontSize: 9, fontWeight: '700' },
          tabBarIcon: ({ focused, color }) => (
            <View style={[styles.tabIconWrap, focused && { backgroundColor: colors.primaryLight }]}>
              <Ionicons name={focused ? tab?.icon : tab?.iconOut} size={20} color={color} />
            </View>
          ),
        };
      }}
    >
      {BOTTOM_NAV.map(tab => (
        <Tab.Screen
          key={tab.name}
          name={tab.name}
          component={tab.component}
          options={{ tabBarLabel: tab.label }}
        />
      ))}
      <Tab.Screen
        name="Abonnement"
        component={AbonnementScreen}
        options={{
          tabBarButton: () => null,
          tabBarItemStyle: { display: 'none' },
          header: () => <AppHeader pageTitle="Mon Abonnement" />,
        }}
      />
    </Tab.Navigator>
  );
}

// ─── Root Navigator ───────────────────────────────────────────────────────────
export default function AppNavigator() {
  const { isAuthenticated, authChecked, subscription, seller, updateSubscription, blockedByAdmin, adminBlockReason, markBlockedByAdmin } = useAuthStore();
  const { isAuthenticated: isAgentAuth, authChecked: agentAuthChecked } = useAgentStore();
  const { colors, isDark } = useTheme();

  const sellerId = seller?._id || seller?.id || null;

  // Statuts qui bloquent l'accès à l'app et forcent l'AbonnementScreen
  const subStatus = subscription?.status;
  const isBlocked = isAuthenticated && (subStatus === 'suspended' || subStatus === 'no_subscription');

  // ─── Socket : connexion + events abonnement/suspension ────────────────────
  useEffect(() => {
    if (!isAuthenticated || !sellerId) {
      socketService.disconnect();
      return;
    }

    socketService.connect(sellerId, useAuthStore.getState().token);

    const offNewOrder = socketService.on('new_order', (payload) => {
      useSyncStore.getState().invalidate('commandes', 'bilan');
      if (payload?.notif) {
        // Notification inline dans le payload — pas besoin de fetch réseau
        useNotificationStore.getState().addNotification(payload.notif);
      } else {
        // Fallback : fetch complet si le backend n'a pas envoyé le notif
        useNotificationStore.getState().fetchFromAPI(sellerId);
      }
    });
    const offBilanUpdated = socketService.on('bilan_updated', () => {
      useSyncStore.getState().invalidate('bilan');
      useSyncStore.getState().notifyPortfolioUpdate();
    });

    const offOrderStatus = socketService.on('order_status_updated', () => {
      useSyncStore.getState().invalidate('commandes', 'bilan');
      useSyncStore.getState().notifyPortfolioUpdate();
      useSyncStore.getState().notifyOrdersUpdate();
    });

    const offSuspended = socketService.on('account_suspended', ({ suspensionReason, isAdminBlock }) => {
      if (isAdminBlock !== false) {
        // Bloc manuel par admin : déconnecte + affiche l'écran dédié
        markBlockedByAdmin(suspensionReason || null);
      } else {
        // Suspension automatique (abonnement expiré) → mur abonnement
        updateSubscription({ status: 'suspended' });
        Toast.show({
          type: 'error',
          text1: 'Abonnement expiré',
          text2: suspensionReason || 'Renouvelez votre abonnement pour continuer.',
          visibilityTime: 5000,
        });
      }
    });

    const offReconnect = socketService.on('reconnect', () => {
      useSyncStore.getState().triggerSync();
      useSyncStore.getState().notifyPortfolioUpdate();
    });

    const offReactivated = socketService.on('account_reactivated', () => {
      const { token: currentToken } = useAuthStore.getState();
      let isResub = false;
      try {
        const b64 = currentToken?.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
        if (b64) {
          const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
          isResub = JSON.parse(atob(b64 + pad))?.purpose === 'resubscription';
        }
      } catch {}
      if (isResub) {
        // Token resubscription (24h) — un vrai token est nécessaire → forcer la reconnexion
        useAuthStore.getState().forceLogout();
        Toast.show({
          type: 'success',
          text1: 'Compte réactivé !',
          text2: 'Reconnectez-vous pour accéder à votre boutique.',
          visibilityTime: 5000,
        });
      } else {
        Toast.show({
          type: 'success',
          text1: 'Compte réactivé !',
          text2: 'Votre abonnement est de nouveau actif.',
          visibilityTime: 3000,
        });
        useAuthStore.getState().verifyAuth();
        useSyncStore.getState().triggerSync();
      }
    });

    return () => {
      offNewOrder();
      offBilanUpdated();
      offOrderStatus();
      offReconnect();
      offSuspended();
      offReactivated();
    };
  }, [isAuthenticated, sellerId]); // eslint-disable-line

  // ─── Reprise de la création produit si Android a fermé l'app pendant la photo ─
  const cameraRestoreDone = useRef(false);
  const canUseMain = isAuthenticated && !isAgentAuth && !blockedByAdmin && !isBlocked;
  useEffect(() => {
    if (!canUseMain || cameraRestoreDone.current) return;
    cameraRestoreDone.current = true;
    let timer;
    readCameraDraft().then((d) => {
      if (!d) return;
      const start = Date.now();
      const go = () => {
        if (navigationRef.current?.isReady()) {
          navigationRef.current.navigate('Main', {
            screen: 'Produits',
            params: { screen: 'ProduitUpdate', initial: false, params: { produit: d.produit || null, restoreDraft: Date.now() } },
          });
        } else if (Date.now() - start < 8000) {
          timer = setTimeout(go, 100);
        }
      };
      go();
    });
    return () => clearTimeout(timer);
  }, [canUseMain]);

  // Attend que les deux stores aient vérifié leur session
  if (!authChecked || !agentAuthChecked) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <TourTabProvider>
    <NavigationContainer
      ref={navigationRef}
      theme={{
        ...(isDark ? DarkTheme : DefaultTheme),
        colors: {
          ...(isDark ? DarkTheme : DefaultTheme).colors,
          primary: colors.primary,
          background: colors.bg,
          card: colors.bgCard,
          text: colors.text,
          border: colors.border,
          notification: colors.danger,
        },
      }}
    >
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {isAgentAuth ? (
          /* ─ Session agent : accès restreint caisse seulement ─ */
          <Stack.Screen name="AgentMain" component={AgentTabNavigator} />
        ) : blockedByAdmin ? (
          /* ─ Compte bloqué manuellement par un admin ─ */
          <Stack.Screen name="AccountBlocked" component={AccountBlockedScreen} />
        ) : !isAuthenticated ? (
          <>
            <Stack.Screen name="Login" component={LoginScreen} options={{ contentStyle: { backgroundColor: '#0D2218' } }} />
            <Stack.Screen name="AgentLogin" component={AgentLoginScreen} options={{ contentStyle: { backgroundColor: '#0D2218' } }} />
            <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
            <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} options={{ headerShown: false }} />
          </>
        ) : isBlocked ? (
          <Stack.Screen name="SubscriptionWall" component={SubscriptionWall} />
        ) : (
          <>
            <Stack.Screen name="Main"       component={TabNavigator} />
            <Stack.Screen name="Commandes"  component={CommandesScreen} />
            <Stack.Screen
              name="Inventaire"
              component={InventaireScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Inventaire" /> }}
            />
            <Stack.Screen
              name="Bannières"
              component={BannièresScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Bannières" /> }}
            />
            <Stack.Screen
              name="CarnetCreances"
              component={CarnetCreancesScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Carnet de créances" /> }}
            />
            <Stack.Screen
              name="BilanVentes"
              component={BilanVentesScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Bilan des ventes" /> }}
            />
            <Stack.Screen
              name="SellerSettings"
              component={SellerSettingsScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Paramètres du compte" /> }}
            />
            <Stack.Screen
              name="MonBadge"
              component={MonBadgeScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Mon badge" /> }}
            />
            <Stack.Screen
              name="APropos"
              component={AProposScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="À propos" /> }}
            />
            <Stack.Screen
              name="Legal"
              component={LegalScreen}
              options={({ route }) => ({
                headerShown: true,
                header: () => <AppHeader pageTitle={route.params?.type === 'privacy' ? 'Confidentialité' : 'CGU'} />,
              })}
            />
            <Stack.Screen
              name="Notifications"
              component={NotificationsScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Notifications" /> }}
            />
            <Stack.Screen
              name="Agents"
              component={AgentsScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Agents caissier" /> }}
            />
            <Stack.Screen
              name="AgentsPerformance"
              component={AgentsPerformanceScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Performance agents" /> }}
            />
            <Stack.Screen
              name="PerformanceProduits"
              component={PerformanceProduitsScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Performance produits" /> }}
            />
            <Stack.Screen
              name="AlertesStock"
              component={AlertesStockScreen}
              options={{ headerShown: true, header: () => <AppHeader pageTitle="Alertes stock" /> }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
    <TourPortal />
    </TourTabProvider>
  );
}

const styles = StyleSheet.create({
  // Header
  headerSafe: {
    borderBottomWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    elevation: 3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    height: 56,
  },
  headerLeft: { flex: 1, marginRight: 12 },
  headerTitle: { fontSize: 16, fontWeight: '800', lineHeight: 20 },
  headerStore: { fontSize: 11, marginTop: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerBtn: {
    width: 36, height: 36, borderRadius: 10,
    justifyContent: 'center', alignItems: 'center',
  },
  avatar: {
    width: 32, height: 32, borderRadius: 16,
    justifyContent: 'center', alignItems: 'center',
    overflow: 'hidden',
  },
  avatarText: { fontSize: 13, fontWeight: '800', color: '#fff' },
  agentAvatarWrap: { marginRight: 10, position: 'relative' },
  agentAvatarCircle: {
    width: 36, height: 36, borderRadius: 18,
    justifyContent: 'center', alignItems: 'center',
    overflow: 'hidden',
  },
  agentAvatarLetter: { fontSize: 16, fontWeight: '900' },
  agentAvatarEditDot: {
    position: 'absolute', bottom: 0, right: -2,
    width: 14, height: 14, borderRadius: 7,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1.5, borderColor: '#fff',
  },
  nameModal: {
    width: 300, borderRadius: 18, padding: 20, gap: 14,
    shadowColor: '#000', shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18, shadowRadius: 20, elevation: 12,
  },
  nameModalTitle: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
  nameInputWrap: {
    borderRadius: 10, borderWidth: 1, paddingHorizontal: 12,
  },
  nameInput: { fontSize: 15, paddingVertical: 11 },
  nameModalBtns: { flexDirection: 'row', gap: 10 },
  nameModalBtn: {
    flex: 1, borderRadius: 10, paddingVertical: 11,
    alignItems: 'center', justifyContent: 'center',
  },
  nameModalBtnText: { fontSize: 14, fontWeight: '700' },

  // Badge notifications
  notifBadge: {
    position: 'absolute', top: 4, right: 4,
    minWidth: 16, height: 16, borderRadius: 8,
    backgroundColor: '#EF4444',
    justifyContent: 'center', alignItems: 'center',
    paddingHorizontal: 3,
  },
  notifBadgeText: { fontSize: 9, fontWeight: '800', color: '#fff' },

  // Grace banner
  graceBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, backgroundColor: '#EF4444',
    paddingVertical: 7, paddingHorizontal: 16,
  },
  graceBannerText: { fontSize: 12, fontWeight: '700', color: '#fff' },

  // Tab icon
  tabIconWrap: {
    width: 34, height: 28, borderRadius: 8,
    justifyContent: 'center', alignItems: 'center',
  },
});
