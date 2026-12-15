import { useEffect, useState, type ReactNode } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ModalKeyboardAvoidingView } from '../KeyboardSafeView';
import axios from 'axios';
import { addMaintenance, fetchMembers, recordBankLine, type PaymentType } from '../../services/api';
import { useAppAlert } from '../../context/AppAlertContext';
import { useTheme } from '../../theme/ThemeContext';
import type { SocietyMember } from '../../types/api';
import {
  pickPhotoFromCamera,
  pickPhotoFromLibrary,
  showPhotoSourcePicker,
  type PickedPhoto,
} from '../../utils/pickPhoto';
import {
  compareYearMonth,
  currentYearMonth,
  isValidIsoDate,
  isValidYearMonth,
  todayIsoDate,
} from '../../utils/dates';
import { DateField } from '../form/DateField';

type Props = {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** v21: a bank credit to record (amount, date, UTR); the office then picks the flat and months. */
  prefill?: {
    amount: number;
    date: string;
    referenceNo?: string | null;
    note?: string;
    /** v26: the flat suggested from the UPI note in the bank narration. */
    memberId?: string | null;
    /** v26: save through the statement line so it shows as recorded (also when the bank gave no UTR). */
    bankLine?: { statementId: string; lineId: string } | null;
  } | null;
};

export function AddMaintenanceModal({ visible, onClose, onSaved, prefill }: Props) {
  const { alert } = useAppAlert();
  const { theme } = useTheme();
  const [members, setMembers] = useState<SocietyMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showMemberList, setShowMemberList] = useState(false);

  const [memberId, setMemberId] = useState('');
  const [collectBalance, setCollectBalance] = useState(false);
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayIsoDate());
  const [fromMonth, setFromMonth] = useState(currentYearMonth());
  const [toMonth, setToMonth] = useState('');
  const [paymentType, setPaymentType] = useState<PaymentType>('CASH');
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState<PickedPhoto | null>(null);
  const [referenceNo, setReferenceNo] = useState('');

  useEffect(() => {
    if (!visible || !prefill) return;
    setAmount(String(prefill.amount));
    setExpenseDate(prefill.date);
    setPaymentType('ONLINE');
    setReferenceNo(prefill.referenceNo ?? '');
    setDescription(prefill.note ?? 'From bank statement');
    if (prefill.memberId) setMemberId(prefill.memberId);
    if (prefill.date && /^\d{4}-\d{2}/.test(prefill.date)) setFromMonth(prefill.date.slice(0, 7));
  }, [visible, prefill]);
  const fromBankLine = !!prefill?.bankLine;

  const selectedMember = members.find((m) => m.id === memberId);

  useEffect(() => {
    if (!visible) return;
    setLoadingMembers(true);
    fetchMembers()
      .then(setMembers)
      .catch(() => setMembers([]))
      .finally(() => setLoadingMembers(false));
  }, [visible]);

  function resetForm() {
    setReferenceNo('');
    setMemberId('');
    setCollectBalance(false);
    setAmount('');
    setExpenseDate(todayIsoDate());
    setFromMonth(currentYearMonth());
    setToMonth('');
    setPaymentType('CASH');
    setDescription('');
    setScreenshot(null);
    setShowMemberList(false);
  }

  function handleClose() {
    resetForm();
    onClose();
  }

  async function handleSave() {
    if (!memberId) {
      alert('Member required', 'Please select a member.', { variant: 'error' });
      return;
    }
    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum < 1) {
      alert('Amount required', 'Enter an amount of at least ₹1.', { variant: 'error' });
      return;
    }
    if (!collectBalance && !isValidYearMonth(fromMonth)) {
      alert('From month', 'Use format YYYY-MM (e.g. 2026-04).', { variant: 'error' });
      return;
    }
    if (!collectBalance && toMonth.trim() && !isValidYearMonth(toMonth)) {
      alert('To month', 'Use format YYYY-MM (e.g. 2026-05) or leave empty.', { variant: 'error' });
      return;
    }
    if (!collectBalance && toMonth.trim() && compareYearMonth(toMonth.trim(), fromMonth.trim()) < 0) {
      alert('Invalid period', 'To month cannot be before from month.', { variant: 'error' });
      return;
    }
    if (expenseDate.trim() && !isValidIsoDate(expenseDate)) {
      alert('Maintenance date', 'Use format YYYY-MM-DD or leave empty.', { variant: 'error' });
      return;
    }

    if (!fromBankLine && paymentType === 'ONLINE' && !screenshot && !referenceNo.trim()) {
      alert('Payment proof', 'Attach a screenshot or enter the UTR / reference number of the online payment.', { variant: 'error' });
      return;
    }

    setSaving(true);
    try {
      if (prefill?.bankLine) {
        // Amount, date and bank reference come from the statement line itself.
        await recordBankLine(prefill.bankLine.statementId, prefill.bankLine.lineId, {
          memberId,
          collectBalance,
          fromMonth: fromMonth.trim(),
          toMonth: toMonth.trim() ? toMonth.trim() : null,
        });
      } else await addMaintenance({
        memberId,
        amount: amountNum,
        description: description.trim(),
        expenseDate: expenseDate.trim() ? expenseDate.trim() : null,
        paymentType,
        collectBalance,
        maintenanceFromMonth: fromMonth.trim(),
        maintenanceToMonth: toMonth.trim() ? toMonth.trim() : null,
        referenceNo: paymentType === 'ONLINE' ? referenceNo.trim() : undefined,
      }, paymentType === 'ONLINE' ? screenshot : null);
      alert('Success', 'Maintenance added successfully.', { variant: 'success' });
      resetForm();
      onSaved();
      onClose();
    } catch (e: unknown) {
      const msg = axios.isAxiosError(e)
        ? (e.response?.data as { message?: string } | undefined)?.message
        : undefined;
      alert('Could not save', msg ?? (e instanceof Error ? e.message : 'Unable to add maintenance'), {
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <ModalKeyboardAvoidingView
        style={styles.overlay}
      >
        <Pressable style={styles.backdrop} onPress={handleClose} />
        <View style={[styles.sheet, { backgroundColor: theme.cardBg }]}>
          <View style={styles.sheetHead}>
            <Text style={[styles.sheetTitle, { color: theme.text }]}>Add Flat Maintenance</Text>
            <Pressable onPress={handleClose} hitSlop={12}>
              <Text style={[styles.close, { color: theme.textMuted }]}>✕</Text>
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.form}
            nestedScrollEnabled={true}
            scrollEnabled={showMemberList !== true}
          >
            <Field label="Member" theme={theme}>
              <Pressable
                style={[styles.select, { borderColor: theme.inputBorder, backgroundColor: theme.inputBg }]}
                onPress={() => setShowMemberList((v) => !v)}
              >
                <Text style={{ color: selectedMember ? theme.inputText : theme.placeholder }}>
                  {selectedMember
                    ? `${selectedMember.name} (${selectedMember.flatNumber})`
                    : 'Select member'}
                </Text>
              </Pressable>
              {showMemberList ? (
                <View style={[styles.memberListWrap, { borderColor: theme.inputBorder }]}>
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    nestedScrollEnabled
                    showsVerticalScrollIndicator
                    style={styles.memberListScroll}
                  >
                    {members.length === 0 ? (
                      <Text style={[styles.memberEmpty, { color: theme.textMuted }]}>
                        {loadingMembers ? 'Loading members…' : 'No members found.'}
                      </Text>
                    ) : (
                      members.map((m) => (
                        <Pressable
                          key={m.id}
                          style={[
                            styles.memberItem,
                            { borderBottomColor: theme.divider },
                            memberId === m.id ? { backgroundColor: theme.accentSoft } : null,
                          ]}
                          onPress={() => {
                            setMemberId(m.id);
                            setShowMemberList(false);
                          }}
                        >
                          <Text style={{ color: theme.text, fontWeight: '600' }}>{m.name}</Text>
                          <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                            {m.flatNumber} · {m.email}
                          </Text>
                        </Pressable>
                      ))
                    )}
                  </ScrollView>
                </View>
              ) : null}
            </Field>

            {fromBankLine ? (
              <Field label="From the bank statement" theme={theme}>
                <Text style={{ color: theme.text, fontWeight: '700' }}>
                  ₹{amount} received on {expenseDate}
                  {referenceNo ? ` · ref ${referenceNo}` : ''}
                </Text>
              </Field>
            ) : (
            <>
            <Field label="Amount (INR)" theme={theme}>
              <TextInput
                style={inputStyle(theme)}
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
                placeholder="1000"
                placeholderTextColor={theme.placeholder}
              />
            </Field>

            <Field label="Maintenance Date" theme={theme}>
              <DateField
                style={inputStyle(theme)}
                value={expenseDate}
                onChangeText={setExpenseDate}
                placeholder="Select date"
                placeholderTextColor={theme.placeholder}
              />
            </Field>
            </>
            )}

            <Field label="Recording" theme={theme}>
              <View style={styles.payRow}>
                <PayChip label="Monthly maintenance" active={!collectBalance} onPress={() => setCollectBalance(false)} theme={theme} />
                <PayChip label="Balance due" active={collectBalance} onPress={() => setCollectBalance(true)} theme={theme} />
              </View>
              {collectBalance ? (
                <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 6 }}>
                  For the rest of a part-paid month or an opening due. The months are filled in automatically.
                </Text>
              ) : null}
            </Field>

            {collectBalance ? null : (
            <>
            <Field label="From Month" theme={theme}>
              <DateField month
                style={inputStyle(theme)}
                value={fromMonth}
                onChangeText={setFromMonth}
                placeholder="Select month"
                placeholderTextColor={theme.placeholder}
              />
            </Field>

            <Field label="To Month (Optional)" theme={theme}>
              <DateField month
                style={inputStyle(theme)}
                value={toMonth}
                onChangeText={setToMonth}
                placeholder="Select month"
                placeholderTextColor={theme.placeholder}
              />
            </Field>
            </>
            )}

            {fromBankLine ? null : (
            <Field label="Payment Type" theme={theme}>
              <View style={styles.payRow}>
                <PayChip label="Cash" active={paymentType === 'CASH'} onPress={() => setPaymentType('CASH')} theme={theme} />
                <PayChip
                  label="Online"
                  active={paymentType === 'ONLINE'}
                  onPress={() => setPaymentType('ONLINE')}
                  theme={theme}
                />
              </View>
            </Field>
            )}

            {paymentType === 'ONLINE' && !fromBankLine ? (
              <Field label="UTR / reference no. (or attach a screenshot)" theme={theme}>
                <TextInput
                  style={inputStyle(theme)}
                  value={referenceNo}
                  onChangeText={setReferenceNo}
                  placeholder="12-digit UTR from the bank"
                  placeholderTextColor={theme.placeholder}
                  maxLength={80}
                />
              </Field>
            ) : null}
            {paymentType === 'ONLINE' && !fromBankLine ? (
              <Field label="Payment Screenshot (optional with UTR)" theme={theme}>
                <Pressable
                  style={[inputStyle(theme), styles.screenshotBtn]}
                  onPress={() =>
                    showPhotoSourcePicker(
                      () => void pickPhotoFromCamera().then((photo) => photo && setScreenshot(photo)),
                      () => void pickPhotoFromLibrary().then((photo) => photo && setScreenshot(photo))
                    )
                  }
                >
                  <Text style={{ color: screenshot ? theme.text : theme.placeholder }} numberOfLines={1}>
                    {screenshot ? `Attached: ${screenshot.fileName}` : 'Attach payment screenshot'}
                  </Text>
                </Pressable>
              </Field>
            ) : null}

            <Field label="Description" theme={theme}>
              <TextInput
                style={inputStyle(theme)}
                value={description}
                onChangeText={setDescription}
                placeholder="April maintenance"
                placeholderTextColor={theme.placeholder}
              />
            </Field>
          </ScrollView>

          <View style={styles.actions}>
            <Pressable
              style={[styles.btn, styles.btnCancel, { borderColor: theme.inputBorder }]}
              onPress={handleClose}
              disabled={saving}
            >
              <Text style={[styles.btnCancelText, { color: theme.text }]}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, styles.btnSave, { backgroundColor: theme.accent }, saving ? styles.disabled : null]}
              onPress={handleSave}
              disabled={saving}
            >
              <Text style={styles.btnSaveText}>{saving ? 'Saving…' : 'Save Maintenance'}</Text>
            </Pressable>
          </View>
        </View>
      </ModalKeyboardAvoidingView>
    </Modal>
  );
}

function Field({
  label,
  theme,
  children,
}: {
  label: string;
  theme: ReturnType<typeof useTheme>['theme'];
  children: ReactNode;
}) {
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textMuted }]}>{label}</Text>
      {children}
    </View>
  );
}

function inputStyle(theme: ReturnType<typeof useTheme>['theme']) {
  return [
    styles.input,
    {
      borderColor: theme.inputBorder,
      backgroundColor: theme.inputBg,
      color: theme.inputText,
    },
  ];
}

function PayChip({
  label,
  active,
  onPress,
  theme,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  theme: ReturnType<typeof useTheme>['theme'];
}) {
  return (
    <Pressable
      style={[
        styles.payChip,
        { borderColor: theme.inputBorder },
        active ? { backgroundColor: theme.accent, borderColor: theme.accent } : { backgroundColor: theme.inputBg },
      ]}
      onPress={onPress}
    >
      <Text style={{ color: active ? '#fff' : theme.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  sheetTitle: { fontSize: 18, fontWeight: '700' },
  close: { fontSize: 22, padding: 4 },
  form: { paddingHorizontal: 16, paddingBottom: 12 },
  field: { marginBottom: 14 },
  label: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: '700',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  select: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  memberListWrap: {
    marginTop: 6,
    borderWidth: 1,
    borderRadius: 8,
    height: 220,
  },
  memberListScroll: {
    flexGrow: 0,
  },
  memberEmpty: {
    padding: 12,
    fontSize: 14,
  },
  memberItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  payRow: { flexDirection: 'row', gap: 10 },
  screenshotBtn: { justifyContent: 'center' },
  payChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  btn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnCancel: { borderWidth: 1 },
  btnCancelText: { fontWeight: '700', fontSize: 14 },
  btnSave: {},
  btnSaveText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  disabled: { opacity: 0.65 },
});
