import React from 'react';
import { Pressable, Text } from 'react-native';
import Icon from './Icon';
import { colors, s } from './styles';

export function Button({ children, onPress, icon, variant = 'primary', style, disabled = false }) {
  const lightText = variant === 'primary';
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, s[`${variant}Button`], style, (pressed || disabled) && s.pressed]}>
    {icon ? <Icon name={icon} size={17} color={lightText ? colors.white : colors.accent} /> : null}
    <Text style={[s.buttonText, lightText && s.lightText]}>{children}</Text>
  </Pressable>;
}
