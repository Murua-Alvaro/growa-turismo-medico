import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image, ImageBackground, Linking, Modal, Platform, Pressable, ScrollView, StatusBar,
  StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

const { categories, checklist, directory, byId, searchPlaces, toggle, restoreTrip } = require('./trip.cjs');
const PORTAL = 'https://growa-turismo-medico-qoon.onrender.com';
const STORAGE_KEY = 'growa-viaje-medico:plan:v1';
const photo = require('./assets/mazatlan-olas-altas.webp');
const plaza = require('./assets/mazatlan-plazuela-machado.webp');
const tabs = [
  ['home', 'Inicio', '⌂'], ['directory', 'Directorio', '⌕'],
  ['trip', 'Mi viaje', '✓'], ['community', 'Comunidad', '◇'],
];
const quickCategories = ['medical', 'lodging', 'dental', 'pharmacies'];
const colors = {
  ink: '#2c2230', subtle: '#665c68', paper: '#f7f4f6', white: '#ffffff',
  plum: '#783254', plumDark: '#55203c', tint: '#f3e7ef', line: '#e9e0e7',
};

function Button({ children, onPress, secondary = false, style, disabled = false }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, secondary ? s.secondary : s.primary, style, (pressed || disabled) && s.pressed]}>
    <Text style={[s.buttonText, secondary && s.secondaryText]}>{children}</Text>
  </Pressable>;
}

function CategoryIcon({ category }) {
  const item = categories[category];
  return <View style={[s.categoryIcon, { backgroundColor: item.tint }]}>
    <Text accessible={false} style={[s.categorySymbol, { color: item.color }]}>{item.symbol}</Text>
  </View>;
}

function Heading({ title, subtitle, compact = false }) {
  return <View style={s.heading}>
    <Text accessibilityRole="header" style={compact ? s.sectionTitle : s.pageTitle}>{title}</Text>
    {subtitle ? <Text style={s.muted}>{subtitle}</Text> : null}
  </View>;
}

function PlaceCard({ place, saved, onOpen }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${place.name}, ${categories[place.category].detail}, ${place.district}`}
    onPress={onOpen} style={({ pressed }) => [s.placeCard, pressed && s.pressed]}>
    <CategoryIcon category={place.category} />
    <View style={s.placeText}>
      <Text style={s.rowTitle}>{place.name}</Text>
      <Text style={s.small}>{categories[place.category].detail} · {place.district}</Text>
    </View>
    <Text accessible={false} style={s.marker}>{saved ? '✓' : '›'}</Text>
  </Pressable>;
}

function Home({ openDirectory, go, savedCount, wide }) {
  return <>
    <ImageBackground source={photo} resizeMode="cover" style={s.hero} imageStyle={s.heroImage}>
      <View style={s.heroShade} />
      <View style={s.heroContent}>
        <Text style={s.heroLocation}>MAZATLÁN, SINALOA</Text>
        <Text accessibilityRole="header" style={[s.heroTitle, wide && s.heroTitleWide]}>Organiza tu viaje médico.</Text>
        <Text style={s.heroCopy}>Encuentra dónde atenderte y hospedarte. Guarda los lugares que quieres tener a mano durante tu visita.</Text>
        <Button onPress={() => openDirectory('all')} style={s.heroButton}>Explorar directorio</Button>
      </View>
    </ImageBackground>
    <Heading title="¿Qué necesitas para tu viaje?" compact />
    <View style={s.quickGrid}>
      {quickCategories.map(category => <Pressable key={category} accessibilityRole="button"
        onPress={() => openDirectory(category)} style={({ pressed }) => [s.quickCard, wide && s.quickCardWide, pressed && s.pressed]}>
        <CategoryIcon category={category} />
        <Text style={s.rowTitle}>{categories[category].label}</Text>
      </Pressable>)}
    </View>
    <View style={s.feature}>
      <View style={s.featureText}>
        <Text style={s.sectionTitle}>Mi viaje</Text>
        <Text style={s.muted}>{savedCount ? `${savedCount} ${savedCount === 1 ? 'lugar guardado' : 'lugares guardados'}` : 'Reúne tus lugares y pendientes antes de salir.'}</Text>
      </View>
      <Button secondary onPress={() => go('trip')}>Abrir</Button>
    </View>
  </>;
}

function Directory({ query, setQuery, category, setCategory, saved, setPlace }) {
  const [limit, setLimit] = useState(16);
  const matches = useMemo(() => searchPlaces(query, category), [query, category]);
  useEffect(() => setLimit(16), [query, category]);

  return <>
    <Heading title="Directorio de Mazatlán" subtitle="Busca por nombre, tipo de servicio o zona." />
    <TextInput accessibilityLabel="Buscar en el directorio" autoCapitalize="none" autoCorrect={false}
      value={query} onChangeText={setQuery} placeholder="Ej. clínica en Centro" placeholderTextColor={colors.subtle}
      returnKeyType="search" style={s.search} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterScroll} contentContainerStyle={s.filters}>
      {['all', ...Object.keys(categories)].map(key => <Pressable key={key} accessibilityRole="button"
        accessibilityState={{ selected: category === key }} onPress={() => setCategory(key)}
        style={[s.filter, category === key && s.filterActive]}>
        <Text style={[s.filterText, category === key && s.filterTextActive]}>{key === 'all' ? 'Todos' : categories[key].label}</Text>
      </Pressable>)}
    </ScrollView>
    <Text accessibilityLiveRegion="polite" style={s.small}>{matches.length} {matches.length === 1 ? 'resultado' : 'resultados'}</Text>
    {matches.length ? <View style={s.rows}>
      {matches.slice(0, limit).map(place => <PlaceCard key={place.id} place={place} saved={saved.includes(place.id)} onOpen={() => setPlace(place)} />)}
    </View> : <View style={s.panel}>
      <Text style={s.rowTitle}>No encontramos coincidencias</Text>
      <Text style={s.muted}>Prueba con otro nombre o elige una categoría diferente.</Text>
      <Button secondary onPress={() => { setQuery(''); setCategory('all'); }}>Limpiar búsqueda</Button>
    </View>}
    {matches.length > limit ? <Button secondary onPress={() => setLimit(limit + 16)}>Mostrar más</Button> : null}
    <Text style={s.small}>Fuente · Directorio local de Growa, DENUE {directory.edition}.</Text>
  </>;
}

function Trip({ trip, openDirectory, setPlace, toggleTask }) {
  const saved = trip.saved.map(id => byId.get(id));
  return <>
    <Heading title="Mi viaje" subtitle="Consulta tus lugares y pendientes en este dispositivo." />
    <View style={s.panel}>
      <Text accessibilityRole="header" style={s.sectionTitle}>Lugares guardados</Text>
      {saved.length ? <View style={s.rows}>
        {saved.map(place => <PlaceCard key={place.id} place={place} saved onOpen={() => setPlace(place)} />)}
      </View> : <>
        <Text style={s.muted}>Guarda una clínica, hotel o farmacia desde el directorio para tener su dirección a mano.</Text>
        <Button secondary onPress={() => openDirectory('all')}>Buscar lugares</Button>
      </>}
    </View>
    <View style={s.panel}>
      <Text accessibilityRole="header" style={s.sectionTitle}>Antes de salir</Text>
      {Object.entries(checklist).map(([key, label]) => {
        const checked = trip.completed.includes(key);
        return <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{ checked }}
          onPress={() => toggleTask(key)} style={s.task}>
          <View style={[s.checkbox, checked && s.checked]}><Text accessible={false} style={s.checkmark}>{checked ? '✓' : ''}</Text></View>
          <Text style={[s.taskText, checked && s.taskDone]}>{label}</Text>
        </Pressable>;
      })}
    </View>
  </>;
}

function Community({ open }) {
  return <>
    <Heading title="Comunidad de Mazatlán" subtitle="Conecta con viajeros y residentes desde el portal de Growa." />
    <View style={s.communityCard}>
      <Image source={plaza} accessibilityLabel="Plazuela Machado en el Centro Histórico de Mazatlán" style={s.communityPhoto} resizeMode="cover" />
      <View style={s.panelBody}>
        <Text accessibilityRole="header" style={s.sectionTitle}>Publicaciones y noticias</Text>
        <Text style={s.muted}>Lee experiencias de viaje, consulta las noticias y participa con tu cuenta de Growa.</Text>
        <Button onPress={() => open(PORTAL + '/comunidad/mazatlan')}>Abrir Comunidad</Button>
        <Button secondary onPress={() => open(PORTAL + '/marketplace/local')}>Ir al foro</Button>
      </View>
    </View>
  </>;
}

function PlaceDetails({ place, close, saved, disabled, save, open }) {
  if (!place) return null;
  const info = categories[place.category];
  return <Modal transparent visible animationType="fade" onRequestClose={close}>
    <View style={s.modalBackdrop}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar ficha" style={StyleSheet.absoluteFill} onPress={close} />
      <View style={s.sheet} accessibilityViewIsModal>
        <View style={s.sheetHeader}>
          <CategoryIcon category={place.category} />
          <Pressable accessibilityRole="button" accessibilityLabel="Cerrar ficha" style={s.close} onPress={close}>
            <Text style={s.closeLabel}>×</Text>
          </Pressable>
        </View>
        <Text accessibilityRole="header" style={s.detailTitle}>{place.name}</Text>
        <Text style={s.muted}>{info.detail} · {place.district}</Text>
        <Text style={s.address}>{place.address}</Text>
        <Button disabled={disabled} secondary={saved} onPress={save}>{disabled ? 'Preparando tu viaje…' : saved ? 'Quitar de mi viaje' : 'Guardar en mi viaje'}</Button>
        <Button secondary onPress={() => open(`https://www.google.com/maps/search/?api=1&query=${place.latitude}%2C${place.longitude}`)}>Ver en el mapa</Button>
        <Button secondary onPress={() => open(PORTAL + '/marketplace/local?business=' + encodeURIComponent(place.id))}>Ver ficha en Growa</Button>
      </View>
    </View>
  </Modal>;
}

function AppScreen() {
  const { width } = useWindowDimensions();
  const wide = width >= 720;
  const scroll = useRef(null);
  const writes = useRef(Promise.resolve());
  const [tab, setTab] = useState('home');
  const [trip, setTrip] = useState({ saved: [], completed: [] });
  const [ready, setReady] = useState(false);
  const [persist, setPersist] = useState(false);
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [place, setPlace] = useState(null);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY).then(raw => {
      if (!active) return;
      setTrip(restoreTrip(raw));
      setPersist(true);
    }).catch(() => {
      if (active) setNotice('No se pudo cargar el viaje guardado.');
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ready || !persist) return;
    writes.current = writes.current.then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(trip)))
      .catch(() => setNotice('No se pudieron guardar los cambios en este dispositivo.'));
  }, [ready, persist, trip]);

  function go(next) {
    if (next !== tab) scroll.current?.scrollTo({ y: 0, animated: false });
    setTab(next);
  }

  function openDirectory(nextCategory) {
    setQuery('');
    setCategory(nextCategory);
    go('directory');
  }

  function changeTrip(field, id) {
    if (!ready) return;
    setTrip(previous => ({ ...previous, [field]: toggle(previous[field], id) }));
  }

  function open(url) {
    Linking.openURL(url).catch(() => setNotice('No se pudo abrir el enlace. Inténtalo de nuevo.'));
  }

  const screens = {
    home: <Home openDirectory={openDirectory} go={go} savedCount={trip.saved.length} wide={wide} />,
    directory: <Directory query={query} setQuery={setQuery} category={category} setCategory={setCategory} saved={trip.saved} setPlace={setPlace} />,
    trip: <Trip trip={trip} openDirectory={openDirectory} setPlace={setPlace} toggleTask={id => changeTrip('completed', id)} />,
    community: <Community open={open} />,
  };

  return <SafeAreaView style={s.safe} edges={['top', 'bottom', 'left', 'right']}>
    <StatusBar barStyle="dark-content" backgroundColor={colors.white} />
    <View style={s.header}>
      <View style={s.headerInner}>
        <Pressable accessibilityRole="button" accessibilityLabel="Growa Viaje Médico, inicio" onPress={() => go('home')} style={s.brand}>
          <Text style={s.logo}>growa<Text style={s.logoDot}>.</Text></Text>
          <Text style={s.brandName}>Viaje Médico</Text>
        </Pressable>
        <Button secondary onPress={() => open(PORTAL + '/account')}>Mi cuenta</Button>
      </View>
    </View>
    <ScrollView ref={scroll} style={s.scroll} contentContainerStyle={s.scrollInner} keyboardShouldPersistTaps="handled">
      <View style={[s.content, wide && s.contentWide]}>
        {notice ? <Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text> : null}
        {screens[tab]}
        {(tab === 'home' || tab === 'community') ? <Text style={s.credits}>
          {tab === 'home' ? 'Olas Altas · David Adame' : 'Plazuela Machado · Gzzz'} · CC BY-SA 4.0
        </Text> : null}
      </View>
    </ScrollView>
    <View style={s.tabBar}>
      <View style={s.tabInner}>
        {tabs.map(([key, label, icon]) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
          onPress={() => go(key)} style={({ pressed }) => [s.tab, tab === key && s.tabActive, pressed && s.pressed]}>
          <Text accessible={false} style={[s.tabIcon, tab === key && s.activeText]}>{icon}</Text>
          <Text style={[s.tabLabel, tab === key && s.activeText]}>{label}</Text>
        </Pressable>)}
      </View>
    </View>
    <PlaceDetails place={place} close={() => setPlace(null)} saved={!!place && trip.saved.includes(place.id)}
      disabled={!ready} save={() => changeTrip('saved', place.id)} open={open} />
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><AppScreen /></SafeAreaProvider>;
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  header: { backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.line },
  headerInner: { width: '100%', maxWidth: 990, alignSelf: 'center', minHeight: 66, paddingHorizontal: 17, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  brand: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 44 },
  logo: { color: colors.ink, fontSize: 31, letterSpacing: -2.7, fontWeight: '800' },
  logoDot: { color: colors.plum },
  brandName: { color: colors.subtle, fontSize: 13, fontWeight: '600', borderLeftWidth: 1, borderLeftColor: colors.line, paddingLeft: 11 },
  scroll: { flex: 1, backgroundColor: colors.paper },
  scrollInner: { flexGrow: 1 },
  content: { width: '100%', maxWidth: 990, alignSelf: 'center', paddingHorizontal: 15, paddingVertical: 18, gap: 15 },
  contentWide: { paddingHorizontal: 22, paddingVertical: 24, gap: 19 },
  hero: { borderRadius: 24, overflow: 'hidden', justifyContent: 'flex-end', minHeight: 320, backgroundColor: '#593746' },
  heroImage: { opacity: 0.9 },
  heroShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(28, 18, 30, 0.65)' },
  heroContent: { alignItems: 'flex-start', padding: 24, gap: 13 },
  heroLocation: { color: '#f5e6ef', fontSize: 13, fontWeight: '700', letterSpacing: 0.9 },
  heroTitle: { color: colors.white, fontSize: 40, lineHeight: 43, fontWeight: '800', letterSpacing: -1.9, maxWidth: 500 },
  heroTitleWide: { fontSize: 59, lineHeight: 61, letterSpacing: -3 },
  heroCopy: { color: '#fbf1f6', fontSize: 16, lineHeight: 23, maxWidth: 365 },
  heroButton: { marginTop: 4, alignSelf: 'flex-start', backgroundColor: '#78435f' },
  button: { minHeight: 44, paddingHorizontal: 15, paddingVertical: 10, justifyContent: 'center', alignItems: 'center', borderRadius: 11 },
  primary: { backgroundColor: colors.plum },
  secondary: { backgroundColor: colors.tint },
  buttonText: { textAlign: 'center', color: colors.white, fontSize: 14, fontWeight: '700' },
  secondaryText: { color: colors.plumDark },
  pressed: { opacity: 0.78 },
  heading: { gap: 5 },
  pageTitle: { color: colors.ink, fontSize: 33, fontWeight: '800', letterSpacing: -1.15 },
  sectionTitle: { color: colors.ink, fontSize: 21, fontWeight: '700', letterSpacing: -0.5 },
  muted: { color: colors.subtle, fontSize: 15, lineHeight: 22 },
  small: { color: colors.subtle, fontSize: 13, lineHeight: 19 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  quickCard: { flexBasis: '47%', flexGrow: 1, flexDirection: 'row', minHeight: 68, alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 13, paddingHorizontal: 11, backgroundColor: colors.white },
  quickCardWide: { flexBasis: '22%' },
  categoryIcon: { width: 38, height: 38, flexShrink: 0, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  categorySymbol: { fontWeight: '700', fontSize: 24, lineHeight: 28 },
  feature: { backgroundColor: '#efe3ee', borderRadius: 15, padding: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  featureText: { flex: 1, gap: 3 },
  search: { borderWidth: 1, borderColor: '#d9c8d6', backgroundColor: colors.white, borderRadius: 12, minHeight: 51, paddingHorizontal: 13, color: colors.ink, fontSize: 16 },
  filterScroll: { flexGrow: 0 },
  filters: { gap: 7, paddingBottom: 4, paddingHorizontal: 1 },
  filter: { minHeight: 44, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, paddingHorizontal: 13 },
  filterActive: { backgroundColor: colors.plum, borderColor: colors.plum },
  filterText: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  filterTextActive: { color: colors.white },
  rows: { gap: 8 },
  placeCard: { padding: 12, minHeight: 73, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 12 },
  placeText: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { color: colors.ink, fontSize: 15, lineHeight: 19, fontWeight: '700', flexShrink: 1 },
  marker: { width: 18, textAlign: 'center', color: colors.plum, fontSize: 21, fontWeight: '700' },
  panel: { gap: 10, backgroundColor: colors.white, borderRadius: 16, borderColor: colors.line, borderWidth: 1, padding: 15 },
  panelBody: { padding: 15, gap: 10 },
  task: { minHeight: 46, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 9 },
  taskText: { flex: 1, fontSize: 15, color: colors.ink },
  taskDone: { textDecorationLine: 'line-through', color: colors.subtle },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: colors.plum, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.plum },
  checkmark: { color: colors.white, fontSize: 16, fontWeight: '800' },
  communityCard: { borderRadius: 17, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  communityPhoto: { width: '100%', height: 210 },
  notice: { padding: 10, borderRadius: 9, backgroundColor: colors.tint, color: colors.plumDark, fontSize: 14 },
  credits: { color: colors.subtle, fontSize: 12, lineHeight: 18 },
  tabBar: { backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line },
  tabInner: { width: '100%', maxWidth: 640, alignSelf: 'center', flexDirection: 'row', paddingHorizontal: 6, paddingVertical: 5, gap: 4 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 55, borderRadius: 12, paddingHorizontal: 2 },
  tabActive: { backgroundColor: colors.tint },
  tabIcon: { color: colors.subtle, fontSize: 21, lineHeight: 24, fontWeight: '700' },
  tabLabel: { color: colors.subtle, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  activeText: { color: colors.plumDark },
  modalBackdrop: { flex: 1, justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: 'center', padding: 13, backgroundColor: 'rgba(29, 19, 29, 0.57)' },
  sheet: { width: '100%', maxWidth: 500, padding: 18, gap: 10, borderRadius: 20, backgroundColor: colors.white },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.tint },
  closeLabel: { fontSize: 22, color: colors.plumDark },
  detailTitle: { color: colors.ink, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  address: { color: colors.ink, fontSize: 15, lineHeight: 22, marginBottom: 5 },
});
