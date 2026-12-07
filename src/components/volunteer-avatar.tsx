/** Avatar choices and reusable avatar rendering and selection components. */
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { OutdoorPalette } from '../constants/theme';

// Pre-bundled avatar portraits grouped by character with accessory labels
export const AVATAR_OPTIONS = [
  { id: 'sparkles', group: 'Boy', label: 'Boy with cap', accessory: 'Cap', source: require('../../assets/avatars/BOY CAP.png') },
  { id: 'bolt', group: 'Boy', label: 'Boy with glasses and cap', accessory: 'Glasses + cap', source: require('../../assets/avatars/BOY GLASSESS CAP.png') },
  { id: 'sun', group: 'Boy', label: 'Boy with glasses', accessory: 'Glasses', source: require('../../assets/avatars/BOY GLASSESS.png') },
  { id: 'flower', group: 'Boy', label: 'Boy with headphones', accessory: 'Headphones', source: require('../../assets/avatars/BOY HEADPHONE.png') },
  { id: 'rocket', group: 'Girl', label: 'Girl with glasses', accessory: 'Glasses', source: require('../../assets/avatars/GIRL GLASSESS.png') },
  { id: 'heart', group: 'Girl', label: 'Girl with headphones', accessory: 'Headphones', source: require('../../assets/avatars/GIRL HEADPHONE.png') },
  { id: 'lightbulb', group: 'Girl', label: 'Girl with hijab and glasses', accessory: 'Hijab + glasses', source: require('../../assets/avatars/GIRL HIJAB GLASSESS.png') },
  { id: 'leaf', group: 'Girl', label: 'Girl with hijab', accessory: 'Hijab', source: require('../../assets/avatars/GIRL HIJAB.png') },
] as const;

export type AvatarId = (typeof AVATAR_OPTIONS)[number]['id'];

// Accessories are baked into the avatar artwork, so separate accessory selection is always 'none'
export type AccessoryId = 'none';

/** Resolves an avatar ID (including legacy IDs) to a valid option, defaulting to the first entry. */
export function getAvatarOption(id?: string) {
  // Map older avatar IDs to current equivalents for backwards compatibility
  const legacyIds: Record<string, AvatarId> = { palette: 'sparkles', star: 'bolt', helping: 'lightbulb', music: 'leaf' };
  const supportedId = id && legacyIds[id] ? legacyIds[id] : id;
  return AVATAR_OPTIONS.find((option) => option.id === supportedId) ?? AVATAR_OPTIONS[0];
}

/** Normalizes accessory IDs to `'none'` since accessory variants are embedded in the avatar images. */
export function getAccessoryOption(id?: string): AccessoryId {
  void id;
  return 'none';
}

/** Renders a rounded squircle portrait for a volunteer avatar ID. */
export function VolunteerAvatar({ avatarId, size = 44 }: { avatarId?: string; size?: number }) {
  const avatar = getAvatarOption(avatarId);
  return <View style={[styles.avatar, { width: size, height: size, borderRadius: size * 0.34 }]}><Image source={avatar.source} resizeMode="cover" style={{ width: size, height: size, borderRadius: size * 0.34 }} accessibilityLabel={avatar.label} /></View>;
}

/** Two-step avatar selector: first picks a character group ('Boy' or 'Girl'), then an accessory style. */
export function AvatarPicker({ selected, onSelect }: { selected: AvatarId; onSelect: (avatarId: AvatarId) => void }) {
  const selectedGroup = getAvatarOption(selected).group;
  const groupOptions = AVATAR_OPTIONS.filter((avatar) => avatar.group === selectedGroup);

  return <View>
    <Text style={styles.pickerHeading}>Choose a character</Text>
    {/* Switching character groups jumps to the first avatar option in that group */}
    <View style={styles.groupOptions}>{(['Boy', 'Girl'] as const).map((group) => {
      const isSelected = group === selectedGroup;
      return <Pressable key={group} accessibilityRole="button" accessibilityState={{ selected: isSelected }} onPress={() => onSelect(AVATAR_OPTIONS.find((avatar) => avatar.group === group)!.id)} style={({ pressed }) => [styles.groupOption, isSelected && styles.groupSelected, pressed && styles.pressed]}>
        <Text style={[styles.groupText, isSelected && styles.groupSelectedText]}>{group}</Text>
      </Pressable>;
    })}</View>

    <Text style={styles.accessoryHeading}>Choose an accessory style</Text>
    <View style={styles.options}>{groupOptions.map((avatar) => {
      const isSelected = avatar.id === selected;
      return <Pressable key={avatar.id} accessibilityRole="button" accessibilityLabel={`Choose ${avatar.label}${isSelected ? ', selected' : ''}`} accessibilityState={{ selected: isSelected }} onPress={() => onSelect(avatar.id)} style={({ pressed }) => [styles.option, isSelected && styles.selectedOption, pressed && styles.pressed]}>
        <View style={styles.optionIcon}><Image source={avatar.source} resizeMode="cover" style={styles.optionImage} /></View>
        <Text style={styles.optionLabel}>{avatar.accessory}</Text>
        {isSelected ? <View style={styles.checkmark}><Text style={styles.checkText}>+</Text></View> : null}
      </Pressable>;
    })}</View>
  </View>;
}

// Styles for avatar badges, character group pills, and accessory selection cards
const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  pickerHeading: { color: OutdoorPalette.text, fontSize: 12, fontWeight: '800', marginBottom: 9 },
  groupOptions: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  groupOption: { flex: 1, alignItems: 'center', paddingVertical: 9, backgroundColor: OutdoorPalette.raised, borderWidth: 1, borderColor: OutdoorPalette.border, borderRadius: 14 },
  groupSelected: { backgroundColor: OutdoorPalette.neon, borderColor: OutdoorPalette.neon },
  groupText: { color: OutdoorPalette.secondaryText, fontSize: 11, fontWeight: '700' },
  groupSelectedText: { color: OutdoorPalette.asphalt },
  accessoryHeading: { color: OutdoorPalette.text, fontSize: 12, fontWeight: '800', marginBottom: 9 },
  option: { width: '48%', minHeight: 110, alignItems: 'center', justifyContent: 'center', gap: 5, borderWidth: 1.5, borderColor: OutdoorPalette.border, borderRadius: 17, backgroundColor: OutdoorPalette.raised, position: 'relative', paddingVertical: 8 },
  selectedOption: { borderColor: OutdoorPalette.neon, backgroundColor: '#333D16' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  optionIcon: { height: 72, width: 72, borderRadius: 19, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#FFB98F' },
  optionImage: { height: 72, width: 72 },
  optionLabel: { color: OutdoorPalette.secondaryText, fontSize: 10, fontWeight: '700', textAlign: 'center', paddingHorizontal: 2 },
  checkmark: { position: 'absolute', top: 5, right: 5, width: 15, height: 15, borderRadius: 8, backgroundColor: OutdoorPalette.neon, alignItems: 'center', justifyContent: 'center' },
  checkText: { color: OutdoorPalette.asphalt, fontSize: 9, fontWeight: '800' },
});