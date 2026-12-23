import React from 'react';
import { Image, View } from 'react-native';

const sprite = require('./assets/travel-icons.png');
const names = ['home', 'services', 'trip', 'community', 'account', 'pin', 'search', 'bookmark',
  'saved', 'medical', 'hotel', 'external', 'back', 'check', 'close', 'chevron'];

export default function Icon({ name, color = '#29212b', size = 20 }) {
  const index = names.indexOf(name);
  if (index < 0) return null;
  const extent = size * 4;
  return <View accessible={false} importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size, overflow: 'hidden', flexShrink: 0 }}>
    <Image accessible={false} source={sprite} resizeMode="stretch" style={{
      width: extent, height: extent, position: 'absolute', left: -(index % 4) * size,
      top: -Math.floor(index / 4) * size, tintColor: color,
    }} />
  </View>;
}
