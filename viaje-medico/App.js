import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image, ImageBackground, Linking, Modal, Platform, Pressable, ScrollView, StatusBar,
  StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Icon from './Icon';
import { colors, s } from './styles';

const { categories, checklist, directory, byId, searchPlaces, displayName, toggle, restoreTrip } = require('./trip.cjs');
const PORTAL = 'https://growa-turismo-medico-qoon.onrender.com';
const STORAGE_KEY = 'growa-viaje-medico:plan:v1';
const directoryDate = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  .format(new Date(`${directory.edition}-01T00:00:00Z`));
const photos = {
  coast: require('./assets/mazatlan-olas-altas.webp'),
  plaza: require('./assets/mazatlan-plazuela-machado.webp'),
  care: require('./assets/marketplace-clinic.webp'),
  stay: require('./assets/marketplace-stay.webp'),
};
const tabs = [
  ['home', 'Home', 'home'], ['directory', 'Services', 'services'],
  ['trip', 'My Trip', 'trip'], ['community', 'Community', 'community'],
];
const featured = [
  { key: 'care', icon: 'medical', title: 'Medical services', detail: 'Clinics, dental care and diagnostics', image: photos.care },
  { key: 'lodging', icon: 'hotel', title: 'Accommodation', detail: 'Find a place to stay in Mazatlán', image: photos.stay },
];

function Button({ children, onPress, icon, variant = 'primary', style, disabled = false }) {
  const lightText = variant === 'primary';
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, s[`${variant}Button`], style, (pressed || disabled) && s.pressed]}>
    {icon ? <Icon name={icon} size={17} color={lightText ? colors.white : colors.accent} /> : null}
    <Text style={[s.buttonText, lightText && s.lightText]}>{children}</Text>
  </Pressable>;
}

function Heading({ title, subtitle }) {
  return <View style={s.heading}>
    <Text accessibilityRole="header" style={s.pageTitle}>{title}</Text>
    {subtitle ? <Text style={s.muted}>{subtitle}</Text> : null}
  </View>;
}

function SectionHeader({ title, action, onPress }) {
  return <View style={s.sectionHeader}>
    <Text accessibilityRole="header" style={s.sectionTitle}>{title}</Text>
    {action ? <Pressable accessibilityRole="button" onPress={onPress} style={s.inlineAction}>
      <Text style={s.linkText}>{action}</Text>
    </Pressable> : null}
  </View>;
}

function IconTile({ name }) {
  return <View style={s.iconTile}><Icon name={name} size={19} color={colors.accent} /></View>;
}

function PlaceCard({ place, saved, ready, onOpen, onSave }) {
  const info = categories[place.category];
  const name = displayName(place.name);
  return <View style={s.placeCard}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${info.detail}, ${place.district}`}
      onPress={onOpen} style={({ pressed }) => [s.placeMain, pressed && s.pressed]}>
      <IconTile name={info.icon} />
      <View style={s.placeText}>
        <Text style={s.rowTitle}>{name}</Text>
        <Text style={s.small}>{info.detail} · {place.district}</Text>
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready, selected: saved }}
      accessibilityLabel={saved ? `Remove ${name} from My Trip` : `Save ${name} to My Trip`}
      disabled={!ready} onPress={onSave} style={({ pressed }) => [s.bookmark, saved && s.bookmarkSaved, pressed && s.pressed]}>
      <Icon name={saved ? 'saved' : 'bookmark'} size={19} color={saved ? colors.accent : colors.muted} />
    </Pressable>
  </View>;
}

function Home({ openDirectory, go, savedCount, wide }) {
  return <>
    <ImageBackground source={photos.coast} resizeMode="cover" style={[s.hero, wide && s.heroWide]} imageStyle={s.heroImage}>
      <View pointerEvents="none" style={s.heroShade} />
      <View style={[s.heroContent, wide && s.heroContentWide]}>
        <View style={s.location}>
          <Icon name="pin" size={16} color={colors.blush} />
          <Text style={s.locationLabel}>MAZATLÁN, MEXICO</Text>
        </View>
        <Text accessibilityRole="header" style={[s.heroTitle, wide && s.heroTitleWide]}>Find care.{'\n'}<Text style={s.heroAccent}>Plan your stay.</Text></Text>
        <Text style={s.heroCopy}>Explore local care and accommodation, and keep your travel plans in one place.</Text>
        <Button variant="inverse" icon="search" style={s.heroButton} onPress={() => openDirectory('all')}>Find services</Button>
      </View>
    </ImageBackground>

    <View style={s.section}>
      <SectionHeader title="Explore services" action="View directory" onPress={() => openDirectory('all')} />
      <View style={s.featureGrid}>
        {featured.map(item => <Pressable key={item.key} accessibilityRole="button" onPress={() => openDirectory(item.key)}
          style={({ pressed }) => [s.featureCard, pressed && s.pressed]}>
          <Image source={item.image} accessible={false} resizeMode="cover" style={[s.featurePhoto, wide && s.featurePhotoWide]} />
          <View style={s.featureInfo}>
            <View style={s.featureTitleRow}>
              <Text style={s.featureTitle}>{item.title}</Text>
              <Icon name="chevron" color={colors.accent} size={15} />
            </View>
            <Text style={s.small}>{item.detail}</Text>
          </View>
        </Pressable>)}
      </View>
    </View>

    <Pressable accessibilityRole="button" onPress={() => go('trip')} style={({ pressed }) => [s.tripBanner, pressed && s.pressed]}>
      <IconTile name="trip" />
      <View style={s.placeText}>
        <Text style={s.rowTitle}>My Trip</Text>
        <Text style={s.small}>{savedCount ? `${savedCount} saved ${savedCount === 1 ? 'place' : 'places'}` : 'Your saved places and travel checklist'}</Text>
      </View>
      <Icon name="chevron" color={colors.accent} size={18} />
    </Pressable>
  </>;
}

function Directory({ query, setQuery, category, setCategory, saved, setPlace, togglePlace, ready, wide }) {
  const [limit, setLimit] = useState(16);
  const matches = useMemo(() => searchPlaces(query, category), [query, category]);
  useEffect(() => setLimit(16), [query, category]);
  const sections = [['all', 'All services'], ['care', 'Medical care'], ...Object.entries(categories).map(([key, item]) => [key, item.label])];

  return <>
    <Heading title="Find services" subtitle="Mazatlán, Mexico" />
    <View style={s.searchRow}>
      <Icon name="search" size={20} color={colors.muted} />
      <TextInput accessibilityLabel="Search services" autoCapitalize="none" autoCorrect={false}
        value={query} onChangeText={setQuery} placeholder="Search by name, service or area" placeholderTextColor={colors.muted}
        returnKeyType="search" style={s.search} />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} style={s.clearSearch}>
        <Icon name="close" size={17} color={colors.muted} />
      </Pressable> : null}
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.filterScroll} contentContainerStyle={s.filters}>
      {sections.map(([key, label]) => <Pressable key={key} accessibilityRole="button"
        accessibilityState={{ selected: category === key }} onPress={() => setCategory(key)}
        style={[s.filter, category === key && s.filterActive]}>
        <Text style={[s.filterText, category === key && s.filterTextActive]}>{label}</Text>
      </Pressable>)}
    </ScrollView>
    <Text accessibilityLiveRegion="polite" style={s.count}>{matches.length} {matches.length === 1 ? 'result' : 'results'}</Text>
    {matches.length ? <View style={wide ? s.resultGrid : s.rows}>
      {matches.slice(0, limit).map(place => <View key={place.id} style={wide ? s.resultCell : undefined}>
        <PlaceCard place={place} ready={ready} saved={saved.includes(place.id)} onOpen={() => setPlace(place)} onSave={() => togglePlace(place.id)} />
      </View>)}
    </View> : <View style={s.panel}>
      <Text style={s.rowTitle}>No matches found</Text>
      <Text style={s.muted}>Try a different name, area or category.</Text>
      <Button variant="secondary" onPress={() => { setQuery(''); setCategory('all'); }}>Clear filters</Button>
    </View>}
    {matches.length > limit ? <Button variant="secondary" onPress={() => setLimit(limit + 16)}>Show more results</Button> : null}
    <Text style={s.credit}>Source: Growa local directory · INEGI DENUE, {directoryDate}.</Text>
  </>;
}

function Trip({ trip, openDirectory, setPlace, toggleTask, togglePlace, ready }) {
  const saved = trip.saved.map(id => byId.get(id));
  const tasks = Object.entries(checklist);
  const progress = trip.completed.length;
  return <>
    <Heading title="My Trip" subtitle="Saved places and travel preparation for Mazatlán." />
    <View style={s.panel}>
      <SectionHeader title="Saved places" action="Find services" onPress={() => openDirectory('all')} />
      {saved.length ? <View style={s.rows}>
        {saved.map(place => <PlaceCard key={place.id} place={place} saved ready={ready} onOpen={() => setPlace(place)} onSave={() => togglePlace(place.id)} />)}
      </View> : <View style={s.emptyTrip}>
        <IconTile name="bookmark" />
        <View style={s.placeText}>
          <Text style={s.rowTitle}>No saved places yet</Text>
          <Text style={s.small}>Save clinics, stays or pharmacies from the directory.</Text>
        </View>
      </View>}
    </View>
    <View style={s.panel}>
      <View style={s.sectionHeader}>
        <Text accessibilityRole="header" style={s.sectionTitle}>Travel checklist</Text>
        <Text style={s.small}>{progress} of {tasks.length} complete</Text>
      </View>
      <View style={s.progressTrack} accessible={false}><View style={[s.progress, { width: `${progress / tasks.length * 100}%` }]} /></View>
      {tasks.map(([key, label]) => {
        const checked = trip.completed.includes(key);
        return <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{ checked, disabled: !ready }}
          disabled={!ready} onPress={() => toggleTask(key)} style={s.task}>
          <View style={[s.checkbox, checked && s.checked]}>{checked ? <Icon name="check" color={colors.white} size={15} /> : null}</View>
          <Text style={[s.taskText, checked && s.taskDone]}>{label}</Text>
        </Pressable>;
      })}
    </View>
    <Text style={s.credit}>Your saved places and checklist are stored on this device.</Text>
  </>;
}

function Community({ open }) {
  return <>
    <Heading title="Mazatlán Community" subtitle="Local updates and conversations for your trip." />
    <View style={s.communityCard}>
      <Image source={photos.plaza} accessibilityLabel="Plazuela Machado, Mazatlán" style={s.communityPhoto} resizeMode="cover" />
      <View style={s.panelBody}>
        <Text accessibilityRole="header" style={s.sectionTitle}>News and traveler discussions</Text>
        <Text style={s.muted}>Explore Mazatlán news, read traveler experiences and join the conversation with your Growa account.</Text>
        <Button icon="external" onPress={() => open(PORTAL + '/comunidad/mazatlan')}>Open Community</Button>
        <Button variant="secondary" icon="community" onPress={() => open(PORTAL + '/marketplace/local')}>Traveler forum</Button>
      </View>
    </View>
  </>;
}

function PlaceDetails({ place, close, saved, ready, save, open }) {
  if (!place) return null;
  const info = categories[place.category];
  return <Modal transparent visible animationType="fade" onRequestClose={close}>
    <View style={s.modalBackdrop}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close listing" style={StyleSheet.absoluteFill} onPress={close} />
      <View style={s.sheet} accessibilityViewIsModal>
        <View style={s.sectionHeader}>
          <IconTile name={info.icon} />
          <Pressable accessibilityRole="button" accessibilityLabel="Close listing" style={s.close} onPress={close}>
            <Icon name="close" size={19} color={colors.ink} />
          </Pressable>
        </View>
        <Text accessibilityRole="header" style={s.detailTitle}>{displayName(place.name)}</Text>
        <Text style={s.muted}>{info.detail} · {place.district}</Text>
        <View style={s.addressRow}><Icon name="pin" color={colors.accent} size={19} /><Text style={s.address}>{place.address}</Text></View>
        <Button disabled={!ready} variant={saved ? 'secondary' : 'primary'} icon={saved ? 'saved' : 'bookmark'}
          onPress={save}>{saved ? 'Remove from My Trip' : 'Save to My Trip'}</Button>
        <Button variant="secondary" icon="pin" onPress={() => open(`https://www.google.com/maps/search/?api=1&query=${place.latitude}%2C${place.longitude}`)}>Open map</Button>
        <Button variant="secondary" icon="external" onPress={() => open(PORTAL + '/marketplace/local?business=' + encodeURIComponent(place.id))}>Full listing on Growa</Button>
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
      if (active) setNotice('Your saved trip could not be loaded.');
    }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!ready || !persist) return;
    writes.current = writes.current.then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(trip)))
      .catch(() => setNotice('Changes could not be saved on this device.'));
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
    Linking.openURL(url).catch(() => setNotice('The link could not be opened. Please try again.'));
  }

  const togglePlace = id => changeTrip('saved', id);
  const screens = {
    home: <Home openDirectory={openDirectory} go={go} savedCount={trip.saved.length} wide={wide} />,
    directory: <Directory query={query} setQuery={setQuery} category={category} setCategory={setCategory}
      saved={trip.saved} setPlace={setPlace} togglePlace={togglePlace} ready={ready} wide={wide} />,
    trip: <Trip trip={trip} openDirectory={openDirectory} setPlace={setPlace}
      togglePlace={togglePlace} toggleTask={id => changeTrip('completed', id)} ready={ready} />,
    community: <Community open={open} />,
  };

  return <SafeAreaView style={s.safe} edges={['top', 'bottom', 'left', 'right']}>
    <StatusBar barStyle="dark-content" backgroundColor={colors.white} />
    <View style={s.header}>
      <View style={s.headerInner}>
        <Pressable accessibilityRole="button" accessibilityLabel="Growa Medical Travel Home" onPress={() => go('home')} style={s.brand}>
          <Text style={s.logo}>growa<Text style={s.logoDot}>.</Text></Text>
          <Text style={s.brandName}>Medical Travel</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="My account" onPress={() => open(PORTAL + '/account')}
          style={({ pressed }) => [s.account, pressed && s.pressed]}>
          <Icon name="account" size={19} color={colors.accent} />
          <Text style={s.accountText}>Account</Text>
        </Pressable>
      </View>
    </View>
    <ScrollView ref={scroll} style={s.scroll} contentContainerStyle={s.scrollInner} keyboardShouldPersistTaps="handled">
      <View style={[s.content, wide && s.contentWide]}>
        {notice ? <Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text> : null}
        {screens[tab]}
        {(tab === 'home' || tab === 'community') ? <Text style={s.credit}>
          {tab === 'home' ? 'Olas Altas photo: David Adame' : 'Plazuela Machado photo: Gzzz'} · CC BY-SA 4.0
        </Text> : null}
      </View>
    </ScrollView>
    <View style={s.tabBar}>
      <View style={s.tabInner}>
        {tabs.map(([key, label, icon]) => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
          onPress={() => go(key)} style={({ pressed }) => [s.tab, pressed && s.pressed]}>
          <View style={[s.tabIcon, tab === key && s.tabActive]}><Icon name={icon} size={21} color={tab === key ? colors.accent : colors.muted} /></View>
          <Text style={[s.tabLabel, tab === key && s.activeText]}>{label}</Text>
        </Pressable>)}
      </View>
    </View>
    <PlaceDetails place={place} close={() => setPlace(null)} saved={!!place && trip.saved.includes(place.id)}
      ready={ready} save={() => togglePlace(place.id)} open={open} />
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><AppScreen /></SafeAreaProvider>;
}
