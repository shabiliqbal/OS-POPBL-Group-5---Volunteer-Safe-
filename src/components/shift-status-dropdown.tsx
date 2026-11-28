/** Shift state selector with an elapsed-time display and selectable shift actions. */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { OutdoorPalette } from '../constants/theme';
import { getNowTimestamp, type ShiftStatus } from '../lib/volunteer-profile';

const SHIFT_OPTIONS: { value: ShiftStatus; label: string; detail: string; color: string; background: string; dot: string }[] = [
  { value: 'ON_SHIFT', label: 'ON SHIFT', detail: 'Available and working', color: OutdoorPalette.asphalt, background: OutdoorPalette.emerald, dot: '#087A46' },
  { value: 'ON_BREAK', label: 'ON BREAK', detail: 'Taking a short break', color: OutdoorPalette.asphalt, background: OutdoorPalette.amber, dot: OutdoorPalette.orange },
  { value: 'OFF_SHIFT', label: 'OFF SHIFT', detail: 'Shift ended', color: '#E2E8F0', background: OutdoorPalette.shiftOffSurface, dot: OutdoorPalette.slate },
];

function formatElapsed(milliseconds: number) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(totalSeconds / 3600).toString().padStart(2, '0');
  const minutes = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

export function ShiftStatusDropdown({
  status,
  startedAt,
  onChange,
  editable = true,
  disabled = false,
}: {
  status: ShiftStatus;
  startedAt: number | null;
  onChange?: (status: ShiftStatus) => void;
  editable?: boolean;
  disabled?: boolean;
}) {
  const triggerRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const [anchor, setAnchor] = useState({ top: 120, right: 16 });
  const selected = SHIFT_OPTIONS.find((option) => option.value === status) ?? SHIFT_OPTIONS[2];
  const canEdit = editable && !!onChange && !disabled;
  const elapsed = status === 'ON_SHIFT' && startedAt !== null
    ? formatElapsed(Math.max(0, (now || startedAt) - startedAt))
    : null;

  useEffect(() => {
    if (status !== 'ON_SHIFT') return;
    const interval = setInterval(() => setNow(getNowTimestamp()), 1000);
    return () => clearInterval(interval);
  }, [status]);

  function openMenu() {
    if (!canEdit) return;
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      const window = Dimensions.get('window');
      const menuWidth = Math.min(228, window.width - 32);
      const right = Math.max(16, Math.min(window.width - menuWidth - 16, window.width - x - width));
      const top = Math.max(16, Math.min(y + height + 6, window.height - 210));
      setAnchor({ top, right });
      setOpen(true);
    });
  }

  return (
    <>
      <View ref={triggerRef} collapsable={false}>
        <Pressable
          accessibilityRole={canEdit ? 'button' : 'text'}
          accessibilityLabel={`Shift status: ${selected.label}${elapsed ? `, elapsed ${elapsed}` : ''}`}
          accessibilityHint={canEdit ? 'Opens shift status options.' : undefined}
          accessibilityState={{ disabled: !canEdit }}
          disabled={!canEdit}
          onPress={openMenu}
          style={({ pressed }) => [styles.pill, { backgroundColor: selected.background, opacity: pressed && canEdit ? 0.82 : 1 }]}
        >
          <View style={[styles.dot, { backgroundColor: selected.dot }]} />
          <Text style={[styles.pillText, { color: selected.color }]}>{selected.label}</Text>
          {elapsed ? <Text style={[styles.timer, { color: selected.color }]}>{elapsed}</Text> : null}
          {canEdit ? <Text style={[styles.chevron, { color: selected.color }]}>⌄</Text> : null}
        </Pressable>
      </View>
      <Modal transparent visible={open} animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close shift status menu" style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={[styles.menu, anchor]}>
            <Text style={styles.menuHeading}>SHIFT STATUS</Text>
            {SHIFT_OPTIONS.map((option) => {
              const active = option.value === status;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    setOpen(false);
                    if (option.value !== status) onChange?.(option.value);
                  }}
                  style={({ pressed }) => [styles.menuOption, active && styles.menuOptionActive, pressed && styles.menuOptionPressed]}
                >
                  <View style={[styles.menuDot, { backgroundColor: option.value === 'ON_SHIFT' ? OutdoorPalette.emerald : option.value === 'ON_BREAK' ? OutdoorPalette.amber : OutdoorPalette.slate }]} />
                  <View style={styles.menuCopy}>
                    <Text style={styles.menuLabel}>{option.label}</Text>
                    <Text style={styles.menuDetail}>{option.detail}</Text>
                  </View>
                  {active ? <Text style={styles.check}>✓</Text> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  timer: { fontSize: 10, fontWeight: '800', fontVariant: ['tabular-nums'] },
  chevron: { fontSize: 14, fontWeight: '900', marginTop: -2 },
  modalRoot: { flex: 1, backgroundColor: '#0009' },
  menu: { position: 'absolute', backgroundColor: OutdoorPalette.charcoal, borderColor: OutdoorPalette.border, borderWidth: 1, borderRadius: 16, padding: 9, shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
  menuHeading: { color: OutdoorPalette.mutedText, fontSize: 10, fontWeight: '900', letterSpacing: 1.3, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 8 },
  menuOption: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 11, paddingHorizontal: 10 },
  menuOptionActive: { backgroundColor: OutdoorPalette.raised },
  menuOptionPressed: { opacity: 0.75 },
  menuDot: { width: 9, height: 9, borderRadius: 5 },
  menuCopy: { flex: 1 },
  menuLabel: { color: OutdoorPalette.text, fontSize: 12, fontWeight: '900', letterSpacing: 0.5 },
  menuDetail: { color: OutdoorPalette.secondaryText, fontSize: 10, marginTop: 3 },
  check: { color: OutdoorPalette.neon, fontSize: 15, fontWeight: '900' },
});
