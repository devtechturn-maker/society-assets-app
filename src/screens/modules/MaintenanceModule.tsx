import { OfficeBillsView } from '../../components/bills/BillsViews';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { AddMaintenanceModal } from '../../components/maintenance/AddMaintenanceModal';
import { Badge, paymentBadgeTone } from '../../components/dashboard/Badge';
import { ExpenseRowCard } from '../../components/dashboard/ExpenseRowCard';
import { ReverseEntryButton } from '../../components/dashboard/ReverseEntryButton';
import { WaiveLateFeeButton } from '../../components/dashboard/WaiveLateFeeButton';
import { ListEmpty, ListError, ListLoading } from '../../components/dashboard/ListStates';
import { LoadMoreButton } from '../../components/dashboard/LoadMoreButton';
import { SectionCard } from '../../components/dashboard/SectionCard';
import {
  fetchMaintenanceHistory,
  fetchMaintenancePending,
  fetchPayLink,
  resetPayLink,
  sendPendingReminder,
} from '../../services/api';
import { apiErrorMessage } from '../../utils/apiError';
import { useAppAlert } from '../../context/AppAlertContext';
import { useAsyncLoad } from '../../hooks/useAsyncLoad';
import { usePagedLoad } from '../../hooks/usePagedLoad';
import { useTheme } from '../../theme/ThemeContext';
import { formatDate, formatInr } from '../../utils/format';
import { unitName } from '../../utils/unitName';

export function MaintenanceModule() {
  const { alert, confirm } = useAppAlert();
  const { theme } = useTheme();
  const [modalOpen, setModalOpen] = useState(false);
  const pending = useAsyncLoad(fetchMaintenancePending, []);
  const history = usePagedLoad(fetchMaintenanceHistory, (row) => String(row.expenseId));
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [linkId, setLinkId] = useState<string | null>(null);

  async function onReminder(memberId: string) {
    setSendingId(memberId);
    try {
      await sendPendingReminder(memberId);
      alert('Reminder sent', 'Pending maintenance reminder email was sent.', { variant: 'success' });
    } catch (e: unknown) {
      alert('Failed', e instanceof Error ? e.message : 'Could not send reminder', { variant: 'error' });
    } finally {
      setSendingId(null);
    }
  }

  /** v26: the flat's private pay link (UPI QR + UTR, no app), shared on WhatsApp or any app. */
  async function onSharePayLink(memberId: string) {
    setLinkId(memberId);
    try {
      const link = await fetchPayLink(memberId);
      await Share.share({ message: link.shareText });
    } catch (e: unknown) {
      alert('Pay link', apiErrorMessage(e, 'Could not get the pay link'), { variant: 'error' });
    } finally {
      setLinkId(null);
    }
  }

  function onResetPayLink(memberId: string, flat: string) {
    confirm({
      title: `New pay link for ${unitName(flat)}?`,
      message: 'The old link stops working at once. Use this if the link was sent to the wrong person.',
      confirmText: 'Make new link',
      onConfirm: async () => {
        try {
          const link = await resetPayLink(memberId);
          await Share.share({ message: link.shareText });
        } catch (e: unknown) {
          alert('Pay link', apiErrorMessage(e, 'Could not make a new link'), { variant: 'error' });
        }
      },
    });
  }

  function refreshAll() {
    pending.refresh();
    history.refresh();
  }

  const refreshing = pending.refreshing || history.refreshing;
  const pageLoading =
    (pending.loading && !pending.data) || (history.loading && !history.data);

  return (
    <>
      <ScrollView
        contentContainerStyle={[styles.scroll, { backgroundColor: theme.pageBg }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} />}
      >
        {pageLoading ? <ListLoading /> : null}

        {!pageLoading ? (
          <>
            <SectionCard title="Monthly bills" subtitle="Numbered bills per flat, paid or unpaid">
              <OfficeBillsView />
            </SectionCard>
            <SectionCard
              title="Member Pending Summary (Audit View)"
              subtitle="Latest pending status by member for year-end audit"
            >
              {pending.error ? <ListError message={pending.error} /> : null}
              {pending.data?.length === 0 ? <ListEmpty message="No pending maintenance." /> : null}
              {pending.data?.map((row) => (
                <View key={row.memberId} style={[styles.pendingCard, { borderTopColor: theme.divider }]}>
                  <Text style={[styles.name, { color: theme.text }]}>{row.memberName}</Text>
                  <Text style={[styles.email, { color: theme.textMuted }]}>{row.memberEmail}</Text>
                  <Text style={[styles.meta, { color: theme.textSoft }]}>{unitName(row.flatNumber)}</Text>
                  <Text style={[styles.meta, { color: theme.textSoft }]}>
                    Pending {formatInr(row.remainingDueAmount)}
                  </Text>
                  <View style={styles.row}>
                    <Badge label={row.lastPaymentType || '—'} tone={paymentBadgeTone(row.lastPaymentType)} />
                    <Text style={[styles.meta, { color: theme.textSoft }]}>{formatDate(row.lastPaymentDate)}</Text>
                  </View>
                  <Pressable
                    style={[
                      styles.reminderBtn,
                      { backgroundColor: theme.accent },
                      (row.remainingDueAmount ?? 0) <= 0 ? styles.disabled : null,
                    ]}
                    disabled={(row.remainingDueAmount ?? 0) <= 0 || sendingId === row.memberId}
                    onPress={() => onReminder(row.memberId)}
                  >
                    <Text style={styles.reminderText}>
                      {sendingId === row.memberId ? 'Sending…' : 'Send Reminder'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.linkBtn, { borderColor: theme.accent }]}
                    disabled={linkId === row.memberId}
                    onPress={() => void onSharePayLink(row.memberId)}
                    onLongPress={() => onResetPayLink(row.memberId, row.flatNumber)}
                    accessibilityHint="Long-press to make a new link"
                  >
                    <Text style={[styles.linkText, { color: theme.accent }]}>
                      {linkId === row.memberId ? 'Opening…' : 'Share pay link (no app needed)'}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </SectionCard>

            <SectionCard
              title="Maintenance History"
              subtitle="Maintenance entries for this society, newest first"
              headerRight={
                <Pressable
                  style={[styles.addBtn, { backgroundColor: theme.accent }]}
                  onPress={() => setModalOpen(true)}
                >
                  <Text style={styles.addBtnText}>+ Add</Text>
                </Pressable>
              }
            >
              {history.error ? <ListError message={history.error} /> : null}
              {history.data?.length === 0 ? <ListEmpty message="No maintenance entries yet." /> : null}
              {history.data?.map((row) => (
                <ExpenseRowCard key={row.expenseId} row={row} showMember={true}>
                  <ReverseEntryButton
                    row={row}
                    maintenance
                    onReversed={() => {
                      history.refresh();
                      pending.refresh();
                    }}
                  />
                  <WaiveLateFeeButton
                    row={row}
                    onWaived={() => {
                      history.refresh();
                      pending.refresh();
                    }}
                  />
                </ExpenseRowCard>
              ))}
              <LoadMoreButton visible={history.hasMore} loading={history.loadingMore} onPress={() => void history.loadMore()} />
            </SectionCard>
          </>
        ) : null}
      </ScrollView>

      <AddMaintenanceModal
        visible={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={refreshAll}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 12, paddingBottom: 32 },
  pendingCard: {
    borderTopWidth: 1,
    paddingVertical: 12,
    gap: 4,
  },
  name: { fontSize: 16, fontWeight: '600' },
  email: { fontSize: 12 },
  meta: { fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  reminderBtn: {
    marginTop: 8,
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
  },
  reminderText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  linkBtn: { marginTop: 6, borderRadius: 6, paddingVertical: 9, alignItems: 'center', borderWidth: 1 },
  linkText: { fontWeight: '700', fontSize: 13 },
  disabled: { opacity: 0.45 },
  addBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
});
