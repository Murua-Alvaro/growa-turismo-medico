import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image, Linking, Modal, Pressable, ScrollView, StatusBar,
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
  ['home', 'Explore', 'home'], ['directory', 'Services', 'services'],
  ['trip', 'My Trip', 'bookmark'], ['community', 'Community', 'community'],
];
const filters = [['all', 'All'], ...Object.entries(categories).map(([key, item]) => [key, item.label]), ['care', 'All medical care']];
const quickCategories = [
  ['medical', 'Clinics', 'medical'], ['dental', 'Dental', 'medical'],
  ['lodging', 'Stays', 'hotel'], ['pharmacies', 'Pharmacies', 'medical'],
];
const neighborhoods = [...new Set([...byId.values()].map(place => place.district))].sort((a, b) => a.localeCompare(b, 'es'));
const featured = [
  { key: 'care', title: 'Medical care', detail: 'Clinics, dental care and labs', image: photos.care },
  { key: 'lodging', title: 'Places to stay', detail: 'Hotels and accommodation', image: photos.stay },
  { key: 'community', title: 'Mazatlán community', detail: 'Local news and traveler discussions', image: photos.plaza },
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

function SearchBar({ query, setQuery, onSubmit, wide }) {
  return <View style={[s.searchRow, wide && s.searchRowWide]}>
    <View style={s.searchLocation}>
      <Icon name="pin" size={18} color={colors.accent} />
      {wide ? <Text style={s.searchPlace}>Mazatlán</Text> : null}
    </View>
    <TextInput accessibilityLabel="Search services" autoCapitalize="none" autoCorrect={false}
      value={query} onChangeText={setQuery} placeholder="Clinics, stays, or neighborhoods" placeholderTextColor={colors.muted}
      returnKeyType="search" onSubmitEditing={onSubmit} style={s.search} />
    {query ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} style={s.clearSearch}>
      <Icon name="close" size={17} color={colors.muted} />
    </Pressable> : null}
    {onSubmit ? <Pressable accessibilityRole="button" accessibilityLabel="Search" onPress={onSubmit}
      style={({ pressed }) => [s.searchButton, pressed && s.pressed]}>
      <Icon name="search" size={19} color={colors.white} />
      {wide ? <Text style={s.searchButtonLabel}>Search</Text> : null}
    </Pressable> : null}
  </View>;
}

function FilterPill({ label, active, onPress }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress}
    style={({ pressed }) => [s.filter, active && s.filterActive, pressed && s.pressed]}>
    <Text style={[s.filterText, active && s.filterTextActive]}>{label}</Text>
  </Pressable>;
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
  const [search, setSearch] = useState('');

  return <>
    <View style={s.discovery}>
      <SearchBar query={search} setQuery={setSearch} wide={wide} onSubmit={() => openDirectory('all', search)} />
      <View style={s.quickCategories}>
        {quickCategories.map(([key, label, icon]) => <Pressable key={key} accessibilityRole="button" onPress={() => openDirectory(key)}
          style={({ pressed }) => [s.quickCategory, wide ? s.quickCategoryWide : s.quickCategoryCompact, pressed && s.pressed]}>
          <Icon name={icon} size={19} color={colors.accent} />
          <Text style={s.quickLabel}>{label}</Text>
        </Pressable>)}
      </View>
    </View>

    <View style={[s.hero, wide && s.heroWide]}>
      <View style={[s.heroContent, wide && s.heroContentWide]}>
        <View style={s.location}>
          <Icon name="pin" size={14} color={colors.accent} />
          <Text style={s.locationLabel}>Mazatlán, Mexico</Text>
        </View>
        <Text accessibilityRole="header" style={[s.heroTitle, wide && s.heroTitleWide]}>Plan your medical trip.</Text>
        <Text style={s.heroCopy}>Find local care, choose a place to stay, and keep your plans together.</Text>
        <Button icon="chevron" style={s.heroButton} onPress={() => openDirectory('all')}>Browse services</Button>
      </View>
      <View style={[s.heroMedia, wide && s.heroMediaWide]}>
        <Image source={photos.coast} accessibilityLabel="Olas Altas promenade in Mazatlán" resizeMode="cover" style={s.heroPhoto} />
        <View style={s.photoBadge}><Text style={s.photoLabel}>Olas Altas, Mazatlán</Text></View>
      </View>
    </View>

    <View style={s.section}>
      <SectionHeader title="Explore Mazatlán" />
      <View style={[s.featureGrid, wide && s.featureGridWide]}>
        {featured.map(item => <Pressable key={item.key} accessibilityRole="button"
          onPress={item.key === 'community' ? () => go('community') : () => openDirectory(item.key)}
          style={({ pressed }) => [s.featureCard, wide && s.featureCardWide,
            !wide && item.key === 'community' && s.featureCardFull, pressed && s.pressed]}>
          <Image source={item.image} accessible={false} resizeMode="cover" style={[s.featurePhoto, wide && s.featurePhotoWide]} />
          <View style={s.featureInfo}>
            <View style={s.featureTitleRow}>
              <Text style={s.featureTitle}>{item.title}</Text>
              <View style={s.featureArrow}><Icon name="chevron" color={colors.accent} size={15} /></View>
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

function Directory({ query, setQuery, category, setCategory, district, setDistrict, saved, setPlace, togglePlace, ready, wide }) {
  const [limit, setLimit] = useState(16);
  const [showAreas, setShowAreas] = useState(false);
  const matches = useMemo(() => searchPlaces(query, category, district), [query, category, district]);
  useEffect(() => setLimit(16), [query, category, district]);
  const filtered = Boolean(query || district || category !== 'all');
  function reset() {
    setQuery('');
    setCategory('all');
    setDistrict('');
  }

  return <>
    <Heading title="Find services" subtitle="Mazatlán, Mexico" />
    <SearchBar query={query} setQuery={setQuery} wide={wide} />
    <View style={s.filters}>
      {filters.map(([key, label]) => <FilterPill key={key} label={label} active={category === key} onPress={() => setCategory(key)} />)}
    </View>
    <View style={s.resultsToolbar}>
      <Text accessibilityLiveRegion="polite" style={s.count}>{matches.length} {matches.length === 1 ? 'place' : 'places'}{district ? ` in ${district}` : ''}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showAreas }}
        onPress={() => setShowAreas(previous => !previous)} style={s.areaButton}>
        <Icon name="pin" size={16} color={colors.accent} />
        <Text style={s.linkText}>Neighborhoods</Text>
      </Pressable>
    </View>
    {showAreas ? <View style={s.areaPanel}>
      <View style={s.filters}>
        <FilterPill label="All areas" active={!district} onPress={() => setDistrict('')} />
        {neighborhoods.map(name => <FilterPill key={name} label={name} active={name === district} onPress={() => setDistrict(name)} />)}
      </View>
    </View> : null}
    {filtered && matches.length > 0 ? <Pressable accessibilityRole="button" style={s.resetAction} onPress={reset}>
      <Text style={s.linkText}>Clear filters</Text>
    </Pressable> : null}
    {matches.length ? <View style={wide ? s.resultGrid : s.rows}>
      {matches.slice(0, limit).map(place => <View key={place.id} style={wide ? s.resultCell : undefined}>
        <PlaceCard place={place} ready={ready} saved={saved.includes(place.id)} onOpen={() => setPlace(place)} onSave={() => togglePlace(place.id)} />
      </View>)}
    </View> : <View style={s.panel}>
      <Text style={s.rowTitle}>No matches found</Text>
      <Text style={s.muted}>Try a different name, area or category.</Text>
      <Button variant="secondary" onPress={reset}>Clear filters</Button>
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

function Community({ open, wide }) {
  return <>
    <Heading title="Mazatlán Community" subtitle="Local updates and conversations for your trip." />
    <Image source={photos.plaza} accessibilityLabel="Plazuela Machado, Mazatlán"
      style={[s.communityPhoto, wide && s.communityPhotoWide]} resizeMode="cover" />
    <View style={[s.communityLinks, wide && s.communityLinksWide]}>
      {[
        ['Local news', 'Read updates from the Growa community in Mazatlán.', 'external', '/marketplace/local?view=news'],
        ['Traveler forum', 'Ask questions and read about other travelers’ experiences.', 'community', '/marketplace/local'],
        ['Community hub', 'Explore the community and meet its members.', 'account', '/comunidad/mazatlan'],
      ].map(([title, detail, icon, route]) => <Pressable key={route} accessibilityRole="button" onPress={() => open(PORTAL + route)}
        style={({ pressed }) => [s.communityLink, wide && s.communityLinkWide, pressed && s.pressed]}>
        <IconTile name={icon} />
        <View style={s.placeText}><Text style={s.rowTitle}>{title}</Text><Text style={s.small}>{detail}</Text></View>
        <Icon name="chevron" color={colors.accent} size={17} />
      </Pressable>)}
    </View>
  </>;
}

function PlaceDetails({ place, close, saved, ready, save, open }) {
  if (!place) return null;
  const info = categories[place.category];
  return <Modal transparent visible animationType="fade" onRequestClose={close}>
    <View style={s.modalBackdrop}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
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
        <Button disabled={!ready} variant="secondary" icon={saved ? 'saved' : 'bookmark'}
          onPress={save}>{saved ? 'Remove from My Trip' : 'Save to My Trip'}</Button>
        <Button icon="pin" onPress={() => open(`https://www.google.com/maps/search/?api=1&query=${place.latitude}%2C${place.longitude}`)}>Open map</Button>
        <Button variant="secondary" icon="external" onPress={() => open(PORTAL + '/marketplace/local?business=' + encodeURIComponent(place.id))}>Full listing on Growa</Button>
      </View>
    </View>
  </Modal>;
}

function Navigation({ tab, go, wide }) {
  return <View accessibilityRole="tablist" style={wide ? s.desktopNav : s.tabInner}>
    {tabs.map(([key, label, icon]) => {
      const active = tab === key;
      return <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: active }}
        onPress={() => go(key)} style={({ pressed }) => [wide ? s.desktopTab : s.tab,
          wide && active && s.desktopTabActive, pressed && s.pressed]}>
        {!wide ? <View style={[s.tabIcon, active && s.tabActive]}>
          <Icon name={icon} size={21} color={active ? colors.accent : colors.muted} />
        </View> : null}
        <Text style={[wide ? s.desktopTabLabel : s.tabLabel, active && s.activeText]}>{label}</Text>
      </Pressable>;
    })}
  </View>;
}

function AppScreen() {
  const { width } = useWindowDimensions();
  const wide = width >= 720;
  const desktop = width >= 860;
  const scroll = useRef(null);
  const writes = useRef(Promise.resolve());
  const [tab, setTab] = useState('home');
  const [trip, setTrip] = useState({ saved: [], completed: [] });
  const [ready, setReady] = useState(false);
  const [persist, setPersist] = useState(false);
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [district, setDistrict] = useState('');
  const [place, setPlace] = useState(null);
  const closePlace = useCallback(() => setPlace(null), []);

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

  function openDirectory(nextCategory, terms = '') {
    setQuery(terms);
    setCategory(nextCategory);
    setDistrict('');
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
    directory: <Directory query={query} setQuery={setQuery} category={category} setCategory={setCategory} district={district} setDistrict={setDistrict}
      saved={trip.saved} setPlace={setPlace} togglePlace={togglePlace} ready={ready} wide={wide} />,
    trip: <Trip trip={trip} openDirectory={openDirectory} setPlace={setPlace}
      togglePlace={togglePlace} toggleTask={id => changeTrip('completed', id)} ready={ready} />,
    community: <Community open={open} wide={wide} />,
  };

  return <SafeAreaView style={s.safe} edges={['top', 'bottom', 'left', 'right']}>
    <StatusBar barStyle="dark-content" backgroundColor={colors.white} />
    <View style={s.header}>
      <View style={[s.headerInner, desktop && s.headerInnerWide]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Growa Medical Travel Home" onPress={() => go('home')} style={s.brand}>
          <Text style={s.logo}>growa<Text style={s.logoDot}>.</Text></Text>
          <Text style={s.brandName}>Medical Travel</Text>
        </Pressable>
        {desktop ? <Navigation tab={tab} go={go} wide /> : null}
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
        {tab === 'home' ? <Text style={s.credit}>Olas Altas photo by David Adame and Plazuela Machado photo by Gzzz · CC BY-SA 4.0</Text> : null}
        {tab === 'community' ? <Text style={s.credit}>Plazuela Machado photo by Gzzz · CC BY-SA 4.0</Text> : null}
      </View>
    </ScrollView>
    {!desktop ? <View style={s.tabBar}><Navigation tab={tab} go={go} /></View> : null}
    <PlaceDetails place={place} close={closePlace} saved={!!place && trip.saved.includes(place.id)}
      ready={ready} save={() => togglePlace(place.id)} open={open} />
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><AppScreen /></SafeAreaProvider>;
}
