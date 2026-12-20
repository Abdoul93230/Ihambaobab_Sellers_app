/**
 * Mini-formulaires de la liste « Pour mettre votre boutique en ligne ».
 * Une fenêtre qui monte du bas, une seule chose à faire par étape, et enchaînement automatique :
 * après « Enregistrer », on propose directement l'étape suivante.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Modal, KeyboardAvoidingView, Platform,
  ScrollView, ActivityIndicator, TouchableWithoutFeedback, Keyboard, Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuthStore } from '../stores/authStore';
import { useTheme } from '../context/ThemeContext';

const PRIMARY = '#30A08B';
// Clé gardée pendant la prise de photo : si Android ferme l'app, on récupère la photo au retour
export const PENDING_FILE_KEY = 'onboarding_pending_file_v1';

export const SHEET_STEPS = ['identity', 'activity', 'location', 'document', 'logo'];
const ORDER = ['identity', 'activity', 'location', 'document', 'product', 'logo'];

const META = {
  identity: { title: 'Votre nom et prénom', sub: 'Tel qu\'il figure sur votre pièce d\'identité.', icon: 'person-outline' },
  activity: { title: 'Votre activité', sub: 'Aide les clients à trouver votre boutique.', icon: 'grid-outline' },
  location: { title: 'Où est votre boutique ?', sub: 'Pour la livraison et les clients proches de vous.', icon: 'location-outline' },
  document: { title: 'Pièce d\'identité', sub: 'Carte d\'identité, passeport ou carte consulaire.', icon: 'id-card-outline' },
  logo: { title: 'Logo de la boutique', sub: 'Facultatif, mais une boutique avec un logo inspire confiance.', icon: 'image-outline' },
  product: { title: 'Ajouter un produit', icon: 'cube-outline' },
};

const NEXT_LABEL = {
  identity: 'Nom et prénom', activity: 'Activité', location: 'Localisation',
  document: 'Pièce d\'identité', product: 'Ajouter un produit', logo: 'Logo (facultatif)',
};

/** Prochaine étape à faire après `current` (puis on reboucle depuis le début) */
export function nextStepAfter(items, current) {
  const todo = new Set((items || []).filter((i) => !i.done).map((i) => i.key));
  const idx = ORDER.indexOf(current);
  const rotated = [...ORDER.slice(idx + 1), ...ORDER.slice(0, idx + 1)];
  return rotated.find((k) => k !== current && todo.has(k)) || null;
}

export default function OnboardingStepSheet({ visible, step, initialAsset, onClose, onOpenProduct }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const ob = useAuthStore((s) => s.onboarding);
  const [current, setCurrent] = useState(step);
  const [savedStep, setSavedStep] = useState(null); // étape tout juste enregistrée → écran « Suivant »

  useEffect(() => { if (visible) { setCurrent(step); setSavedStep(null); } }, [visible, step]);

  if (!visible || !current) return null;
  const meta = META[current];
  const requiredIdx = ['identity', 'activity', 'location', 'document'].indexOf(current);

  const goNext = () => {
    const next = nextStepAfter(ob?.items, savedStep);
    if (!next) { onClose('done'); return; }
    if (next === 'product') { onClose(); onOpenProduct?.(); return; }
    setSavedStep(null);
    setCurrent(next);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => onClose()} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <TouchableWithoutFeedback onPress={() => onClose()}>
          <View style={st.backdrop} />
        </TouchableWithoutFeedback>
        <View style={[st.sheet, { backgroundColor: colors.bgCard, paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
          <View style={[st.handle, { backgroundColor: colors.border }]} />

          {savedStep ? (
            <SavedView savedStep={savedStep} ob={ob} colors={colors} onNext={goNext} onLater={() => onClose()} />
          ) : (
            <>
              <View style={st.header}>
                <View style={st.headerIcon}><Ionicons name={meta.icon} size={20} color={PRIMARY} /></View>
                <View style={{ flex: 1 }}>
                  {requiredIdx >= 0 && <Text style={[st.stepOf, { color: colors.textMuted }]}>Étape {requiredIdx + 1} sur 4</Text>}
                  <Text style={[st.title, { color: colors.text }]}>{meta.title}</Text>
                  <Text style={[st.sub, { color: colors.textMuted }]}>{meta.sub}</Text>
                </View>
                <TouchableOpacity onPress={() => onClose()} hitSlop={12}>
                  <Ionicons name="close" size={22} color={colors.textMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: 4 }}>
                {current === 'identity' && <IdentityStep ob={ob} colors={colors} onSaved={() => setSavedStep('identity')} />}
                {current === 'activity' && <ActivityStep ob={ob} colors={colors} onSaved={() => setSavedStep('activity')} />}
                {current === 'location' && <LocationStep ob={ob} colors={colors} onSaved={() => setSavedStep('location')} />}
                {current === 'document' && <FileStep kind="document" ob={ob} colors={colors} initialAsset={current === step ? initialAsset : null} onSaved={() => setSavedStep('document')} />}
                {current === 'logo' && <FileStep kind="logo" ob={ob} colors={colors} initialAsset={current === step ? initialAsset : null} onSaved={() => setSavedStep('logo')} onSkip={() => onClose()} />}
              </ScrollView>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─── Écran « C'est fait » + étape suivante ──────────────────────────────────
function SavedView({ savedStep, ob, colors, onNext, onLater }) {
  const next = nextStepAfter(ob?.items, savedStep);
  const allRequired = ob?.ready;
  return (
    <View style={{ alignItems: 'center', paddingVertical: 10 }}>
      <View style={st.doneCircle}><Ionicons name="checkmark" size={34} color="#fff" /></View>
      <Text style={[st.title, { color: colors.text, marginTop: 12, textAlign: 'center' }]}>C'est enregistré !</Text>
      {ob && <Text style={[st.sub, { color: colors.textMuted, textAlign: 'center' }]}>{ob.done}/{ob.total} étapes obligatoires faites</Text>}
      {ob && (
        <View style={[st.track, { backgroundColor: colors.bgHover }]}>
          <View style={[st.fill, { width: `${Math.round((ob.done / Math.max(1, ob.total)) * 100)}%` }]} />
        </View>
      )}
      {allRequired ? (
        <>
          <Text style={[st.sub, { color: colors.text, textAlign: 'center', marginTop: 10 }]}>
            Tout est prêt : envoyez votre boutique pour validation.
          </Text>
          <TouchableOpacity style={[st.btn, { alignSelf: 'stretch', marginTop: 14 }]} onPress={() => onLater()}>
            <Text style={st.btnText}>Voir ma liste</Text>
          </TouchableOpacity>
          {next === 'logo' && (
            <TouchableOpacity onPress={onNext} style={{ marginTop: 12 }}>
              <Text style={{ color: PRIMARY, fontWeight: '700' }}>Ajouter mon logo (facultatif)</Text>
            </TouchableOpacity>
          )}
        </>
      ) : next ? (
        <>
          <TouchableOpacity style={[st.btn, { alignSelf: 'stretch', marginTop: 16 }]} onPress={onNext}>
            <Text style={st.btnText}>Suivant : {NEXT_LABEL[next]}</Text>
            <Ionicons name="arrow-forward" size={18} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity onPress={onLater} style={{ marginTop: 12 }}>
            <Text style={{ color: colors.textMuted, fontWeight: '600' }}>Plus tard</Text>
          </TouchableOpacity>
        </>
      ) : (
        <TouchableOpacity style={[st.btn, { alignSelf: 'stretch', marginTop: 16 }]} onPress={onLater}>
          <Text style={st.btnText}>Terminer</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// ─── Bouton principal + erreur ──────────────────────────────────────────────
function SaveButton({ disabled, loading, onPress, label = 'Enregistrer' }) {
  return (
    <TouchableOpacity style={[st.btn, (disabled || loading) && { opacity: 0.5 }]} disabled={disabled || loading} onPress={onPress} activeOpacity={0.85}>
      {loading ? <ActivityIndicator color="#fff" /> : <Text style={st.btnText}>{label}</Text>}
    </TouchableOpacity>
  );
}
const ErrorText = ({ msg }) => (msg ? <Text style={st.error}>{msg}</Text> : null);

// ─── 1. Nom et prénom ──────────────────────────────────────────────────────
function IdentityStep({ ob, colors, onSaved }) {
  const save = useAuthStore((s) => s.saveOnboardingStep);
  const [name, setName] = useState(ob?.values?.name || '');
  const [first, setFirst] = useState(ob?.values?.userName2 || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const firstRef = React.useRef(null);
  const valid = first.trim().length >= 2 && name.trim().length >= 2;

  const submit = async () => {
    Keyboard.dismiss();
    setLoading(true); setError('');
    const r = await save('identity', { name, userName2: first });
    setLoading(false);
    r.success ? onSaved() : setError(r.error);
  };

  return (
    <View style={{ gap: 14 }}>
      <Field label="Prénom" colors={colors}>
        <TextInput style={[st.input, { color: colors.text, borderColor: colors.border }]} value={first} onChangeText={setFirst}
          placeholder="Ex : Aïcha" placeholderTextColor={colors.textMuted} autoCapitalize="words" autoFocus
          returnKeyType="next" onSubmitEditing={() => firstRef.current?.focus()} maxLength={50} />
      </Field>
      <Field label="Nom" colors={colors}>
        <TextInput ref={firstRef} style={[st.input, { color: colors.text, borderColor: colors.border }]} value={name} onChangeText={setName}
          placeholder="Ex : Moussa" placeholderTextColor={colors.textMuted} autoCapitalize="words"
          returnKeyType="done" onSubmitEditing={() => valid && submit()} maxLength={50} />
      </Field>
      <ErrorText msg={error} />
      <SaveButton disabled={!valid} loading={loading} onPress={submit} />
    </View>
  );
}

// ─── 2. Activité ───────────────────────────────────────────────────────────
function ActivityStep({ ob, colors, onSaved }) {
  const save = useAuthStore((s) => s.saveOnboardingStep);
  const opts = ob?.options || {};
  const [category, setCategory] = useState(ob?.values?.category || '');
  const [storeType, setStoreType] = useState(ob?.values?.storeType || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setLoading(true); setError('');
    const r = await save('activity', { category, storeType });
    setLoading(false);
    r.success ? onSaved() : setError(r.error);
  };

  return (
    <View style={{ gap: 14 }}>
      <Text style={[st.label, { color: colors.text }]}>Que vendez-vous ?</Text>
      <View style={st.grid}>
        {(opts.categories || []).map((c) => {
          const on = category === c.value;
          return (
            <TouchableOpacity key={c.value} onPress={() => setCategory(c.value)} activeOpacity={0.8}
              style={[st.tile, { borderColor: on ? PRIMARY : colors.border, backgroundColor: on ? `${PRIMARY}12` : colors.bg }]}>
              <Ionicons name={c.icon || 'pricetag-outline'} size={22} color={on ? PRIMARY : colors.textMuted} />
              <Text style={[st.tileText, { color: on ? PRIMARY : colors.text }]} numberOfLines={2}>{c.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[st.label, { color: colors.text }]}>Comment vendez-vous ?</Text>
      <View style={{ gap: 8 }}>
        {(opts.storeTypes || []).map((t) => {
          const on = storeType === t.value;
          return (
            <TouchableOpacity key={t.value} onPress={() => setStoreType(t.value)} activeOpacity={0.8}
              style={[st.card, { borderColor: on ? PRIMARY : colors.border, backgroundColor: on ? `${PRIMARY}12` : colors.bg }]}>
              <Ionicons name={t.icon || 'storefront-outline'} size={22} color={on ? PRIMARY : colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={[st.cardTitle, { color: colors.text }]}>{t.label}</Text>
                <Text style={[st.cardDesc, { color: colors.textMuted }]}>{t.desc}</Text>
              </View>
              <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? PRIMARY : colors.border} />
            </TouchableOpacity>
          );
        })}
      </View>
      <ErrorText msg={error} />
      <SaveButton disabled={!category || !storeType} loading={loading} onPress={submit} />
    </View>
  );
}

// ─── 3. Localisation ───────────────────────────────────────────────────────
function LocationStep({ ob, colors, onSaved }) {
  const save = useAuthStore((s) => s.saveOnboardingStep);
  const countries = ob?.options?.countries || [];
  const [region, setRegion] = useState(ob?.values?.region || 'Niger'); // pays
  const [city, setCity] = useState(ob?.values?.city || '');
  const [picking, setPicking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const country = useMemo(() => countries.find((c) => c.name === region), [countries, region]);
  const hasList = !!country?.regions?.length;
  const valid = !!country && (hasList ? country.regions.includes(city) : city.trim().length >= 2);

  const submit = async () => {
    Keyboard.dismiss();
    setLoading(true); setError('');
    const r = await save('location', { region, city });
    setLoading(false);
    r.success ? onSaved() : setError(r.error);
  };

  if (picking) {
    return (
      <View style={{ gap: 6 }}>
        <Text style={[st.label, { color: colors.text }]}>Choisissez votre pays</Text>
        {countries.map((c) => (
          <TouchableOpacity key={c.name} onPress={() => { setRegion(c.name); setCity(''); setPicking(false); }}
            style={[st.listRow, { borderColor: colors.border }]}>
            <Text style={{ fontSize: 20 }}>{c.flag}</Text>
            <Text style={[st.cardTitle, { color: colors.text, flex: 1 }]}>{c.name}</Text>
            {c.name === region && <Ionicons name="checkmark" size={20} color={PRIMARY} />}
          </TouchableOpacity>
        ))}
      </View>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <Field label="Pays" colors={colors}>
        <TouchableOpacity onPress={() => setPicking(true)} style={[st.input, st.rowBetween, { borderColor: colors.border }]}>
          <Text style={{ color: colors.text, fontSize: 15 }}>{country ? `${country.flag}  ${country.name}` : 'Choisir'}</Text>
          <Text style={{ color: PRIMARY, fontWeight: '700' }}>Changer</Text>
        </TouchableOpacity>
      </Field>

      {hasList ? (
        <View>
          <Text style={[st.label, { color: colors.text, marginBottom: 8 }]}>Région</Text>
          <View style={st.chips}>
            {country.regions.map((r) => {
              const on = city === r;
              return (
                <TouchableOpacity key={r} onPress={() => setCity(r)} activeOpacity={0.8}
                  style={[st.chip, { borderColor: on ? PRIMARY : colors.border, backgroundColor: on ? PRIMARY : colors.bg }]}>
                  <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '600', fontSize: 13 }}>{r}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : (
        <Field label="Ville" colors={colors}>
          <TextInput style={[st.input, { color: colors.text, borderColor: colors.border }]} value={city} onChangeText={setCity}
            placeholder="Votre ville" placeholderTextColor={colors.textMuted} autoCapitalize="words" maxLength={60} />
        </Field>
      )}
      <ErrorText msg={error} />
      <SaveButton disabled={!valid} loading={loading} onPress={submit} />
    </View>
  );
}

// ─── 4. Pièce d'identité / 5. Logo ─────────────────────────────────────────
function FileStep({ kind, ob, colors, initialAsset, onSaved, onSkip }) {
  const upload = useAuthStore((s) => s.uploadOnboardingFile);
  const isDoc = kind === 'document';
  const [asset, setAsset] = useState(initialAsset || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const already = isDoc ? ob?.values?.hasDocument : !!ob?.values?.logo;
  const isPdf = asset && (asset.mimeType === 'application/pdf' || /\.pdf$/i.test(asset.name || ''));

  const pickerOpts = isDoc
    ? { mediaTypes: ['images'], quality: 0.8, allowsEditing: false }
    : { mediaTypes: ['images'], quality: 0.85, allowsEditing: true, aspect: [1, 1] };

  const fromCamera = async () => {
    setError('');
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { setError('Autorisez l\'appareil photo pour prendre la photo.'); return; }
    // Si Android ferme l'app pendant la photo, on saura quoi en faire au retour
    await AsyncStorage.setItem(PENDING_FILE_KEY, kind).catch(() => {});
    try {
      const r = await ImagePicker.launchCameraAsync(pickerOpts);
      if (!r.canceled && r.assets?.[0]) setAsset(r.assets[0]);
    } finally {
      AsyncStorage.removeItem(PENDING_FILE_KEY).catch(() => {});
    }
  };

  const fromGallery = async () => {
    setError('');
    const r = await ImagePicker.launchImageLibraryAsync(pickerOpts);
    if (!r.canceled && r.assets?.[0]) setAsset(r.assets[0]);
  };

  const fromPdf = async () => {
    setError('');
    const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (!r.canceled && r.assets?.[0]) {
      const a = r.assets[0];
      if (a.size && a.size > 8 * 1024 * 1024) { setError('PDF trop lourd (8 Mo maximum).'); return; }
      setAsset({ uri: a.uri, name: a.name, mimeType: 'application/pdf' });
    }
  };

  const submit = async () => {
    setLoading(true); setError('');
    const r = await upload(kind, asset);
    setLoading(false);
    r.success ? onSaved() : setError(r.error);
  };

  return (
    <View style={{ gap: 14 }}>
      {asset ? (
        <View style={[st.preview, { borderColor: colors.border, backgroundColor: colors.bg }]}>
          {isPdf ? (
            <View style={{ alignItems: 'center', gap: 6, paddingVertical: 20 }}>
              <Ionicons name="document-text-outline" size={44} color={PRIMARY} />
              <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>{asset.name || 'Document PDF'}</Text>
            </View>
          ) : (
            <Image source={{ uri: asset.uri }} style={isDoc ? st.docImg : st.logoImg} resizeMode={isDoc ? 'contain' : 'cover'} />
          )}
          <TouchableOpacity onPress={() => setAsset(null)} style={{ marginTop: 8 }}>
            <Text style={{ color: colors.textMuted, fontWeight: '600' }}>Choisir une autre {isDoc ? 'photo' : 'image'}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {already && (
            <View style={[st.okBox, { backgroundColor: `${PRIMARY}12` }]}>
              <Ionicons name="checkmark-circle" size={18} color={PRIMARY} />
              <Text style={{ color: colors.text, flex: 1, fontSize: 13 }}>
                {isDoc ? 'Pièce d\'identité reçue. Vous pouvez la remplacer.' : 'Logo enregistré. Vous pouvez le changer.'}
              </Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <BigChoice icon="camera-outline" label="Prendre une photo" onPress={fromCamera} colors={colors} />
            <BigChoice icon="images-outline" label="Galerie" onPress={fromGallery} colors={colors} />
          </View>
          {isDoc && (
            <TouchableOpacity onPress={fromPdf} style={st.pdfLink}>
              <Ionicons name="document-attach-outline" size={16} color={PRIMARY} />
              <Text style={{ color: PRIMARY, fontWeight: '700' }}>J'ai un PDF</Text>
            </TouchableOpacity>
          )}
          {isDoc && (
            <View style={{ gap: 6 }}>
              {['Les 4 coins de la pièce sont visibles', 'Le texte est net et lisible', 'Pas de reflet ni de flash'].map((t) => (
                <View key={t} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={PRIMARY} />
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>{t}</Text>
                </View>
              ))}
            </View>
          )}
        </>
      )}

      {isDoc && (
        <View style={st.privacy}>
          <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
          <Text style={{ color: colors.textMuted, fontSize: 12, flex: 1 }}>
            Visible uniquement par l'équipe Ihambaobab, pour vérifier votre boutique. Jamais affichée aux clients.
          </Text>
        </View>
      )}

      <ErrorText msg={error} />
      {asset && <SaveButton loading={loading} onPress={submit} label={isDoc ? 'Envoyer ma pièce d\'identité' : 'Enregistrer mon logo'} />}
      {!isDoc && !asset && onSkip && (
        <TouchableOpacity onPress={onSkip} style={{ alignItems: 'center', paddingVertical: 6 }}>
          <Text style={{ color: colors.textMuted, fontWeight: '600' }}>Passer pour l'instant</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function BigChoice({ icon, label, onPress, colors }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} style={[st.bigChoice, { borderColor: `${PRIMARY}55`, backgroundColor: `${PRIMARY}0D` }]}>
      <Ionicons name={icon} size={28} color={PRIMARY} />
      <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13, textAlign: 'center' }}>{label}</Text>
    </TouchableOpacity>
  );
}

function Field({ label, colors, children }) {
  return (
    <View>
      <Text style={[st.label, { color: colors.text, marginBottom: 6 }]}>{label}</Text>
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 8 },
  handle: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 12 },
  header: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginBottom: 16 },
  headerIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: `${PRIMARY}18`, alignItems: 'center', justifyContent: 'center' },
  stepOf: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  title: { fontSize: 18, fontWeight: '800' },
  sub: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  label: { fontSize: 14, fontWeight: '700' },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: Platform.OS === 'ios' ? 14 : 11, fontSize: 15 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  btn: { backgroundColor: PRIMARY, borderRadius: 14, paddingVertical: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  error: { color: '#DC2626', fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '31.5%', borderWidth: 1.5, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 6, alignItems: 'center', gap: 6 },
  tileText: { fontSize: 11.5, fontWeight: '700', textAlign: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: 14, padding: 12 },
  cardTitle: { fontSize: 14, fontWeight: '700' },
  cardDesc: { fontSize: 12, marginTop: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  bigChoice: { flex: 1, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 16, paddingVertical: 20, alignItems: 'center', gap: 8 },
  pdfLink: { flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'center' },
  preview: { borderWidth: 1, borderRadius: 16, padding: 12, alignItems: 'center' },
  docImg: { width: '100%', height: 200, borderRadius: 10 },
  logoImg: { width: 140, height: 140, borderRadius: 70 },
  okBox: { flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: 12, padding: 10 },
  privacy: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  doneCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: PRIMARY, alignItems: 'center', justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, alignSelf: 'stretch', marginTop: 12, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: PRIMARY },
});
