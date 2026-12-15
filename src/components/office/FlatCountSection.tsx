import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  cancelFlatCountChange,
  confirmFlatCountChange,
  disputeFlatCountChange,
  fetchFlatCount,
  startFlatCountChange,
} from '../../services/api';
import type { FlatCountChange, FlatCountStart, FlatCountStatus } from '../../types/api';
import { useTheme } from '../../theme/ThemeContext';
import { useAppAlert } from '../../context/AppAlertContext';
import { ListError } from '../dashboard/ListStates';
import { apiErrorMessage } from '../../utils/apiError';

const MIN_REASON = 20;

function when(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function statusText(c: FlatCountChange): string {
  switch (c.status) {
    case 'PENDING':
      return c.kind === 'DECREASE' ? 'Waiting for Society Assets to approve' : 'Waiting for Society Assets (large increase)';
    case 'APPLIED':
      return c.source === 'LIST' ? 'Added automatically (flats or shops added to the list)' : 'Applied';
    case 'APPROVED':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    case 'CANCELLED':
      return 'Cancelled';
    default:
      return c.status;
  }
}

/**
 * v25: the flat count the plan is billed for. The chairman asks for a change and confirms it with a code sent to
 * their email; decreases wait 48 hours and need Society Assets' approval. Committee members can report a request
 * they did not know about.
 */
export function FlatCountSection() {
  const { theme } = useTheme();
  const { toast, confirm } = useAppAlert();
  const [status, setStatus] = useState<FlatCountStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [count, setCount] = useState('');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState<FlatCountStart | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetchFlatCount()
      .then((s) => (setStatus(s), setError(null)))
      .catch((e) => setError(apiErrorMessage(e, 'Could not load the flat count')));
  }, []);

  useEffect(load, [load]);

  async function send() {
    if (!status) return;
    const n = Number(count.trim());
    if (!Number.isInteger(n) || n < 1) {
      toast('Enter the new number of flats and shops', 'error');
      return;
    }
    if (n === status.billedFlats) {
      toast(`Your plan is already for ${n} flats and shops`, 'error');
      return;
    }
    if (reason.trim().length < MIN_REASON) {
      toast(`Write the reason in at least ${MIN_REASON} characters`, 'error');
      return;
    }
    const lower = n < status.billedFlats;
    confirm({
      title: lower ? `Lower to ${n} flats?` : `Raise to ${n} flats?`,
      message: lower
        ? `Your plan stays at ${status.billedFlats} flats until Society Assets approves. They may call you on your registered phone. Approval is possible 48 hours after you send this. No refund for the current month.`
        : `From the next 1st your plan is charged for ${n} flats. The extra flats for the rest of this month are added to that charge.`,
      confirmText: 'Send code to my email',
      onConfirm: async () => {
        setBusy(true);
        try {
          const started = await startFlatCountChange(n, reason.trim());
          setPending(started);
          setCode(started.sandboxCode ?? '');
          toast(`Code sent to ${started.sentTo ?? 'your email'}`, 'success');
        } catch (e) {
          toast(apiErrorMessage(e, 'Could not send the code'), 'error');
        } finally {
          setBusy(false);
        }
      },
    });
  }

  async function confirmCode() {
    if (!pending) return;
    if (!/^\d{6}$/.test(code.trim())) {
      toast('Enter the 6-digit code from your email', 'error');
      return;
    }
    setBusy(true);
    try {
      const result = await confirmFlatCountChange(pending.requestId, code.trim());
      setPending(null);
      setCode('');
      setCount('');
      setReason('');
      if (result.status === 'APPLIED') {
        const extra = result.prorataAmount != null ? ` ₹${result.prorataAmount.toFixed(2)} for the rest of this month is added to the next charge.` : '';
        toast(`Plan is now for ${result.newCount} flats and shops.${extra}`, 'success');
      } else {
        toast('Request sent. Your committee has been told, and Society Assets will review it.', 'success');
      }
      load();
    } catch (e) {
      const message = apiErrorMessage(e, 'Could not confirm the code');
      toast(message, 'error');
      if (/start again/i.test(message)) {
        setPending(null);
        setCode('');
      }
    } finally {
      setBusy(false);
    }
  }

  function cancelRequest(c: FlatCountChange) {
    confirm({
      title: 'Cancel this request?',
      message: `${c.oldCount} → ${c.newCount} flats and shops. Your plan stays at ${c.oldCount}.`,
      confirmText: 'Cancel request',
      destructive: true,
      onConfirm: async () => {
        try {
          await cancelFlatCountChange(c.id);
          toast('Request cancelled', 'success');
          load();
        } catch (e) {
          toast(apiErrorMessage(e, 'Could not cancel'), 'error');
        }
      },
    });
  }

  function report(c: FlatCountChange) {
    confirm({
      title: "You didn't know about this?",
      message: `The chairman asked to change the plan from ${c.oldCount} to ${c.newCount} flats and shops. Society Assets will be told before deciding.`,
      confirmText: "I didn't know about this",
      destructive: true,
      onConfirm: async () => {
        try {
          await disputeFlatCountChange(c.id, 'Did not know about this request');
          toast('Reported to Society Assets', 'success');
          load();
        } catch (e) {
          toast(apiErrorMessage(e, 'Could not report'), 'error');
        }
      },
    });
  }

  if (error) return <ListError message={error} />;
  if (!status) return <ActivityIndicator color={theme.accent} />;

  const input = [styles.input, { borderColor: theme.inputBorder, color: theme.inputText, backgroundColor: theme.inputBg }];
  const open = status.openRequest;
  return (
    <View style={styles.gap}>
      <View style={[styles.box, { borderColor: theme.cardBorder }]}>
        <Text style={{ color: theme.textMuted, fontSize: 13 }}>Your plan is charged for</Text>
        <Text style={{ color: theme.text, fontSize: 22, fontWeight: '800' }}>{status.billedFlats} flats and shops</Text>
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>
          In your flat list: {status.listedFlats} · Members added: {status.members}
        </Text>
        <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }}>
          Flats or shops you add to the list are added to the plan automatically. The "Total flats" on About Society does not change the charge.
        </Text>
      </View>

      {open ? (
        <View style={[styles.box, { borderColor: '#f5c26b', backgroundColor: '#fff8eb' }]}>
          <Text style={{ color: '#7a4a00', fontWeight: '800' }}>
            Request: {open.oldCount} → {open.newCount} flats and shops
          </Text>
          <Text style={{ color: '#7a4a00', fontSize: 13 }}>{statusText(open)}</Text>
          {open.reason ? <Text style={{ color: '#7a4a00', fontSize: 13 }}>Reason: {open.reason}</Text> : null}
          <Text style={{ color: '#7a4a00', fontSize: 12 }}>
            Sent by {open.requestedBy ?? 'chairman'} on {when(open.requestedAt)}
            {open.kind === 'DECREASE' && open.approvableAt ? ` · can be approved after ${when(open.approvableAt)}` : ''}
          </Text>
          {open.disputed ? <Text style={{ color: '#b91c1c', fontWeight: '700', fontSize: 12 }}>A committee member reported this request.</Text> : null}
          <View style={styles.actionsRow}>
            {open.canCancel ? (
              <Pressable onPress={() => cancelRequest(open)}>
                <Text style={{ color: '#b91c1c', fontWeight: '700' }}>Cancel request</Text>
              </Pressable>
            ) : null}
            {open.canDispute ? (
              <Pressable onPress={() => report(open)}>
                <Text style={{ color: '#b91c1c', fontWeight: '700' }}>I didn't know about this</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {status.canRequest && !open && !pending ? (
        <View style={styles.gap}>
          <Text style={{ color: theme.text, fontWeight: '800', marginTop: 4 }}>Change flat count</Text>
          <TextInput
            value={count}
            onChangeText={(t) => setCount(t.replace(/[^0-9]/g, ''))}
            placeholder={`New number of flats and shops (now ${status.billedFlats})`}
            placeholderTextColor={theme.placeholder}
            keyboardType="number-pad"
            maxLength={4}
            style={input}
          />
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Reason (for example: 10 flats were counted twice at setup)"
            placeholderTextColor={theme.placeholder}
            multiline
            maxLength={500}
            style={[input, { minHeight: 70, textAlignVertical: 'top' }]}
          />
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>
            For safety, a code is sent to {status.chairmanEmail ?? 'your email'} and your committee is told. A lower count needs approval from Society Assets, at least 48 hours after you ask.
          </Text>
          <Pressable onPress={() => void send()} disabled={busy} style={[styles.btn, { backgroundColor: theme.accent }]}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Continue</Text>}
          </Pressable>
        </View>
      ) : null}

      {pending ? (
        <View style={styles.gap}>
          <Text style={{ color: theme.text, fontWeight: '800', marginTop: 4 }}>
            Enter the code sent to {pending.sentTo ?? 'your email'}
          </Text>
          <Text style={{ color: theme.textMuted, fontSize: 12 }}>
            {pending.oldCount} → {pending.newCount} flats and shops. The code works for {pending.expiresInMinutes} minutes.
          </Text>
          <TextInput
            value={code}
            onChangeText={(t) => setCode(t.replace(/[^0-9]/g, ''))}
            placeholder="6-digit code"
            placeholderTextColor={theme.placeholder}
            keyboardType="number-pad"
            maxLength={6}
            style={input}
          />
          <Pressable onPress={() => void confirmCode()} disabled={busy} style={[styles.btn, { backgroundColor: theme.accent }]}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Confirm</Text>}
          </Pressable>
          <Pressable onPress={() => (setPending(null), setCode(''))} style={{ alignSelf: 'center', padding: 8 }}>
            <Text style={{ color: theme.textMuted, fontWeight: '700' }}>Back</Text>
          </Pressable>
        </View>
      ) : null}

      {!status.canRequest && !open ? (
        <Text style={{ color: theme.textMuted, fontSize: 12 }}>Only the chairman can ask to change the flat count.</Text>
      ) : null}

      {status.history.filter((c) => c.id !== open?.id).length ? (
        <View style={styles.gap}>
          <Text style={{ color: theme.text, fontWeight: '800', marginTop: 8 }}>History</Text>
          {status.history
            .filter((c) => c.id !== open?.id)
            .map((c) => (
              <View key={c.id} style={[styles.row, { borderColor: theme.divider }]}>
                <Text style={{ color: theme.text, fontWeight: '700' }}>
                  {c.oldCount} → {c.newCount} · {statusText(c)}
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                  {when(c.decidedAt ?? c.requestedAt)}
                  {c.prorataAmount != null && c.prorataStatus === 'ADDED' ? ` · ₹${c.prorataAmount.toFixed(2)} added to the next charge` : ''}
                </Text>
                {c.adminNote ? <Text style={{ color: theme.textMuted, fontSize: 12 }}>Note: {c.adminNote}</Text> : null}
              </View>
            ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: 8 },
  box: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  row: { borderTopWidth: 1, paddingVertical: 8, gap: 2 },
  actionsRow: { flexDirection: 'row', gap: 16, marginTop: 6 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15 },
  btn: { borderRadius: 12, paddingVertical: 12, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '800' },
});
