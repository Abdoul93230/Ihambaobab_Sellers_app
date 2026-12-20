/**
 * Accueil d'une boutique en préparation (inscription simplifiée) :
 * liste « Pour mettre votre boutique en ligne », puis envoi pour validation.
 * Remplace le tableau de bord tant que la boutique n'est pas validée.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Toast from 'react-native-toast-message';
import { useAuthStore } from '../stores/authStore';
import { useTheme } from '../context/ThemeContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import OnboardingStepSheet, { SHEET_STEPS, PENDING_FILE_KEY } from '../components/OnboardingStepSheet';
import { getPendingPickerAsset } from '../services/cameraDraftService';

const ICONS = {
  identity: 'person-outline',
  activity: 'grid-outline',
  location: 'location-outline',
  document: 'id-card-outline',
  product: 'cube-outline',
  logo: 'image-outline',
};

export default function OnboardingChecklistScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const seller = useAuthStore((s) => s.seller);
  const onboarding = useAuthStore((s) => s.onboarding);
  const refreshOnboarding = useAuthStore((s) => s.refreshOnboarding);
  const submitOnboarding = useAuthStore((s) => s.submitOnboarding);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);

  // À chaque retour sur l'accueil (après un produit ou une modification du profil)
  useFocusEffect(useCallback(() => { refreshOnboarding(); }, [refreshOnboarding]));

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshOnboarding();
    setRefreshing(false);
  };

  const [sheet, setSheet] = useState(null); // { step, asset? }

  const openProduct = () => navigation.navigate('Produits', { screen: 'ProduitUpdate', params: { produit: null }, initial: false });

  const openItem = (key) => {
    if (key === 'product') { openProduct(); return; }
    // Mini-formulaire dédié (ancien serveur sans listes de choix : on garde les paramètres)
    if (SHEET_STEPS.includes(key) && onboarding?.options) { setSheet({ step: key }); return; }
    navigation.navigate('SellerSettings');
  };

  const closeSheet = (reason) => {
    setSheet(null);
    if (reason === 'done') Toast.show({ type: 'success', text1: 'Tout est prêt 🎉', text2: 'Envoyez votre boutique pour validation.' });
  };

  // Android a pu fermer l'app pendant la photo de la pièce d'identité ou du logo : on la récupère
  useEffect(() => {
    (async () => {
      const kind = await AsyncStorage.getItem(PENDING_FILE_KEY).catch(() => null);
      if (!kind) return;
      await AsyncStorage.removeItem(PENDING_FILE_KEY).catch(() => {});
      const asset = await getPendingPickerAsset();
      if (asset && SHEET_STEPS.includes(kind)) setSheet({ step: kind, asset });
    })();
  }, []);

  const submit = async () => {
    setSending(true);
    const r = await submitOnboarding();
    setSending(false);
    Toast.show(r.success
      ? { type: 'success', text1: 'Boutique envoyée 🎉', text2: r.message, visibilityTime: 5000 }
      : { type: 'error', text1: 'Pas encore', text2: r.error, visibilityTime: 5000 });
  };

  const ob = onboarding;
  const submitted = ob?.status === 'submitted';
  const pct = ob ? Math.round((ob.done / Math.max(1, ob.total)) * 100) : 0;
  const shop = seller?.storeName || 'votre boutique';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#30A08B" />}
    >
      {/* En-tête */}
      <View style={[s.hero]}>
        <Text style={s.heroHello}>Bienvenue 👋</Text>
        <Text style={s.heroShop} numberOfLines={1}>{shop}</Text>
        <Text style={s.heroSub}>
          {submitted
            ? 'Votre boutique est en cours de validation.'
            : 'Encore quelques étapes et votre boutique sera en ligne.'}
        </Text>
        {ob && (
          <>
            <View style={s.track}><View style={[s.fill, { width: `${pct}%` }]} /></View>
            <Text style={s.progress}>{ob.done}/{ob.total} étapes obligatoires</Text>
          </>
        )}
      </View>

      {/* Corrections demandées par l'équipe */}
      {ob?.reviewNote ? (
        <View style={[s.note, { borderColor: '#F59E0B', backgroundColor: '#FFFBEB' }]}>
          <Ionicons name="alert-circle-outline" size={20} color="#B45309" />
          <View style={{ flex: 1 }}>
            <Text style={[s.noteTitle, { color: '#92400E' }]}>Corrections demandées</Text>
            <Text style={[s.noteText, { color: '#92400E' }]}>{ob.reviewNote}</Text>
            <Text style={[s.noteText, { color: '#92400E', marginTop: 4 }]}>Corrigez puis renvoyez votre boutique.</Text>
          </View>
        </View>
      ) : null}

      {/* Envoyée : en attente */}
      {submitted && (
        <View style={[s.note, { borderColor: '#30A08B55', backgroundColor: '#30A08B12' }]}>
          <Ionicons name="time-outline" size={20} color="#30A08B" />
          <View style={{ flex: 1 }}>
            <Text style={[s.noteTitle, { color: colors.text }]}>Boutique envoyée ✅</Text>
            <Text style={[s.noteText, { color: colors.textMuted }]}>
              Notre équipe la vérifie, en général sous 24 à 48 h ouvrées. Vous serez prévenu par notification et SMS.
              En attendant, vous pouvez continuer à ajouter des produits : ils seront en ligne avec la boutique.
            </Text>
          </View>
        </View>
      )}

      {/* Liste */}
      <View style={[s.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
        <Text style={[s.cardTitle, { color: colors.text }]}>Pour mettre votre boutique en ligne</Text>
        {!ob ? (
          <ActivityIndicator color="#30A08B" style={{ marginVertical: 20 }} />
        ) : (
          ob.items.map((it, i) => (
            <TouchableOpacity
              key={it.key}
              onPress={() => openItem(it.key)}
              activeOpacity={0.7}
              style={[s.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
            >
              <View style={[s.rowIcon, { backgroundColor: it.done ? '#30A08B' : colors.bgHover }]}>
                <Ionicons name={it.done ? 'checkmark' : ICONS[it.key] || 'ellipse-outline'} size={16} color={it.done ? '#fff' : colors.textMuted} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.rowLabel, { color: colors.text }, it.done && { color: colors.textMuted }]}>{it.label}</Text>
                {!it.required && <Text style={[s.rowHint, { color: colors.textMuted }]}>Facultatif</Text>}
              </View>
              {!it.done && <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
            </TouchableOpacity>
          ))
        )}
      </View>

      {/* Envoi */}
      {!submitted && (
        <TouchableOpacity
          onPress={submit}
          disabled={!ob?.ready || sending}
          activeOpacity={0.85}
          style={[s.cta, (!ob?.ready || sending) && { opacity: 0.5 }]}
        >
          {sending ? <ActivityIndicator color="#fff" /> : (
            <>
              <Ionicons name="paper-plane-outline" size={18} color="#fff" />
              <Text style={s.ctaText}>Envoyer ma boutique pour validation</Text>
            </>
          )}
        </TouchableOpacity>
      )}
      {!submitted && ob && !ob.ready && (
        <Text style={[s.hint, { color: colors.textMuted }]}>
          Le bouton s'active quand toutes les étapes obligatoires sont faites.
        </Text>
      )}

      <OnboardingStepSheet
        visible={!!sheet}
        step={sheet?.step}
        initialAsset={sheet?.asset}
        onClose={closeSheet}
        onOpenProduct={openProduct}
      />

      {/* Comment ça marche */}
      <View style={[s.card, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
        <Text style={[s.cardTitle, { color: colors.text }]}>Comment ça marche</Text>
        {[
          'Préparez votre boutique et vos produits (ils ne sont pas encore visibles).',
          'Envoyez-la : notre équipe la vérifie sous 24 à 48 h.',
          'Elle passe en ligne avec vos produits, et votre essai gratuit démarre.',
        ].map((t, i) => (
          <View key={i} style={s.howRow}>
            <View style={s.howNum}><Text style={s.howNumText}>{i + 1}</Text></View>
            <Text style={[s.howText, { color: colors.textSub || colors.text }]}>{t}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: '#30A08B', borderRadius: 18, padding: 18 },
  heroHello: { color: 'rgba(255,255,255,0.85)', fontSize: 13, fontWeight: '600' },
  heroShop: { color: '#fff', fontSize: 22, fontWeight: '800', marginTop: 2 },
  heroSub: { color: 'rgba(255,255,255,0.92)', fontSize: 13, marginTop: 6, lineHeight: 18 },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)', marginTop: 14, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: '#fff' },
  progress: { color: '#fff', fontSize: 12, fontWeight: '700', marginTop: 6 },
  note: { flexDirection: 'row', gap: 10, borderWidth: 1, borderRadius: 14, padding: 14 },
  noteTitle: { fontSize: 14, fontWeight: '800' },
  noteText: { fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  card: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800', marginVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 14, fontWeight: '600' },
  rowHint: { fontSize: 11, marginTop: 1 },
  cta: { backgroundColor: '#30A08B', borderRadius: 14, paddingVertical: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ctaText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  hint: { fontSize: 12, textAlign: 'center', marginTop: -6 },
  howRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 6 },
  howNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#B2905F', alignItems: 'center', justifyContent: 'center' },
  howNumText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  howText: { flex: 1, fontSize: 13, lineHeight: 19 },
});
