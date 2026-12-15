import { lockedBy, usePlanAccess } from '../../services/planAccess';
import { ChargesSection } from '../../components/charges/ChargesSection';
import { FlatAreasSection } from '../../components/charges/FlatAreasSection';
import { BulkImportSection } from '../../components/charges/BulkImportSection';
import { TeamSection } from '../../components/office/TeamSection';
import { FlatCountSection } from '../../components/office/FlatCountSection';
import { ActivityLogSection } from '../../components/office/ActivityLogSection';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import axios from 'axios';
import { ListEmpty, ListError, ListLoading } from '../../components/dashboard/ListStates';
import { ChangePasswordFlow } from '../../components/ChangePasswordFlow';
import {
  addContractType,
  deleteContractType,
  fetchContractTypes,
  fetchMaintenanceSettings,
  fetchSocietyBankDetails,
  updateMaintenanceSettings,
  updateSocietyBankDetails,
} from '../../services/api';
import { BankDetailsCard, SocietyQrCard } from '../../components/payment/MaintenancePayment';
import { OnlinePaymentsCard } from '../../components/payment/OnlinePaymentsCard';
import { AuthenticatedImage } from '../../components/chat/AuthenticatedImage';
import { removeSocietyPaymentQr, societyPaymentQrPath, uploadSocietyPaymentQr } from '../../services/api';
import { pickPhotoFromCamera, pickPhotoFromLibrary, showPhotoSourcePicker, type PickedPhoto } from '../../utils/pickPhoto';
import { useAppAlert } from '../../context/AppAlertContext';
import { useAsyncLoad } from '../../hooks/useAsyncLoad';
import { useTheme } from '../../theme/ThemeContext';
import type { MaintenanceSettings } from '../../types/api';

type ServicesSectionKey = 'security' | 'maintenance' | 'payments' | 'contracts' | 'team' | 'activity' | 'charges' | 'areas' | 'imports' | 'flatCount';

function ServicesAccordionSection({
  title,
  expanded,
  onToggle,
  children,
}: {
  title: string;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <View style={[styles.accordion, { borderColor: theme.divider, backgroundColor: theme.cardBg }]}>
      <Pressable style={styles.accordionHead} onPress={onToggle}>
        <Text style={[styles.accordionTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.accordionChevron, { color: theme.textMuted }]}>{expanded ? '▾' : '▸'}</Text>
      </Pressable>
      {expanded ? <View style={styles.accordionBody}>{children}</View> : null}
    </View>
  );
}

export function SettingsModule() {
  const planAccess = usePlanAccess();
  const { theme } = useTheme();
  const { alert, confirm } = useAppAlert();
  const settingsLoad = useAsyncLoad(fetchMaintenanceSettings, []);
  const bankLoad = useAsyncLoad(fetchSocietyBankDetails, []);
  const [qrBusy, setQrBusy] = useState(false);

  /** Chairman: choose the society's UPI / bank QR (full quality so it stays scannable) and upload it. */
  function chooseQr() {
    const upload = async (photo: PickedPhoto | null) => {
      if (!photo) return;
      setQrBusy(true);
      try {
        await uploadSocietyPaymentQr(photo);
        alert('QR code saved', 'Members can now scan it to pay maintenance. All members were notified about the change.', { variant: 'success' });
        bankLoad.refresh();
      } catch (e: unknown) {
        const msg = axios.isAxiosError(e) ? (e.response?.data as { message?: string } | undefined)?.message : undefined;
        alert('Could not save QR code', msg || 'Please try again.', { variant: 'error' });
      } finally {
        setQrBusy(false);
      }
    };
    showPhotoSourcePicker(() => void pickPhotoFromCamera(1).then(upload), () => void pickPhotoFromLibrary(1).then(upload));
  }

  function removeQr() {
    confirm({
      title: 'Remove payment QR?',
      message: 'Members will no longer see the QR code on the payment screen.',
      confirmText: 'Remove',
      destructive: true,
      onConfirm: async () => {
        setQrBusy(true);
        try {
          await removeSocietyPaymentQr();
          bankLoad.refresh();
        } catch {
          alert('Could not remove QR code', 'Please try again.', { variant: 'error' });
        } finally {
          setQrBusy(false);
        }
      },
    });
  }
  const typesLoad = useAsyncLoad(fetchContractTypes, []);
  const pageLoading =
    (settingsLoad.loading && !settingsLoad.data) ||
    (bankLoad.loading && !bankLoad.data) ||
    (typesLoad.loading && !typesLoad.data);

  const [defaultMaintenance, setDefaultMaintenance] = useState('');
  const [shopMaintenance, setShopMaintenance] = useState('');
  const [sqftRate, setSqftRate] = useState('');
  const [billingEnabled, setBillingEnabled] = useState(false);
  const [discount6, setDiscount6] = useState('');
  const [discount12, setDiscount12] = useState('');
  const [penaltyGraceDay, setPenaltyGraceDay] = useState('');
  const [penaltyAmount, setPenaltyAmount] = useState('');
  const [allowCustomMaintenance, setAllowCustomMaintenance] = useState(false);
  const [lateFeeMode, setLateFeeMode] = useState<'FIXED' | 'INTEREST'>('FIXED');
  const [interestRate, setInterestRate] = useState('');
  const [gstEnabled, setGstEnabled] = useState(false);
  const [gstRate, setGstRate] = useState('18');
  const [gstThreshold, setGstThreshold] = useState('7500');
  const [savingSettings, setSavingSettings] = useState(false);

  const [bankHolder, setBankHolder] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [bankUpi, setBankUpi] = useState('');
  const [bankInstructions, setBankInstructions] = useState('');
  const [savingBank, setSavingBank] = useState(false);

  const [typeLabel, setTypeLabel] = useState('');
  const [typeCode, setTypeCode] = useState('');
  const [addingType, setAddingType] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Record<ServicesSectionKey, boolean>>({
    security: false,
    maintenance: false,
    payments: false,
    contracts: false,
    team: false,
    activity: false,
    charges: false,
    areas: false,
    imports: false,
    flatCount: false,
  });

  function toggleSection(section: ServicesSectionKey) {
    setExpandedSections((current) => ({ ...current, [section]: !current[section] }));
  }

  useEffect(() => {
    if (!settingsLoad.data) return;
    const s = settingsLoad.data;
    setDefaultMaintenance(String(s.defaultMaintenanceAmount));
    setShopMaintenance(s.shopMaintenanceAmount ? String(s.shopMaintenanceAmount) : '');
    setSqftRate(s.maintenanceSqftRate ? String(s.maintenanceSqftRate) : '');
    setBillingEnabled(s.billingEnabled === true);
    setDiscount6(s.advanceDiscount6 ? String(s.advanceDiscount6) : '');
    setDiscount12(s.advanceDiscount12 ? String(s.advanceDiscount12) : '');
    setPenaltyGraceDay(String(s.maintenancePenaltyGraceDay));
    setPenaltyAmount(String(s.maintenancePenaltyAmount));
    setAllowCustomMaintenance(s.allowCustomMemberMaintenance);
    setLateFeeMode(s.lateFeeMode === 'INTEREST' ? 'INTEREST' : 'FIXED');
    setInterestRate(s.lateInterestRate != null ? String(s.lateInterestRate) : '');
    setGstEnabled(s.gstEnabled === true);
    setGstRate(String(s.gstRate ?? 18));
    setGstThreshold(String(s.gstThreshold ?? 7500));
    if (s.configured === false) {
      setExpandedSections((current) => ({ ...current, maintenance: true }));
    }
  }, [settingsLoad.data]);

  useEffect(() => {
    const b = bankLoad.data;
    if (!b) return;
    setBankHolder(b.accountHolderName);
    setBankName(b.bankName);
    setBankBranch(b.bankBranch);
    setBankAccount(b.accountNumber);
    setBankIfsc(b.ifsc);
    setBankUpi(b.upiId);
    setBankInstructions(b.paymentInstructions);
    if (!b.configured && b.canEdit) {
      setExpandedSections((current) => ({ ...current, payments: true }));
    }
  }, [bankLoad.data]);

  const refreshing = settingsLoad.refreshing || bankLoad.refreshing || typesLoad.refreshing;

  function refreshAll() {
    settingsLoad.refresh();
    bankLoad.refresh();
    typesLoad.refresh();
  }

  async function saveSettings() {
    const defaultMaintenanceAmount = Number(defaultMaintenance);
    const maintenancePenaltyGraceDay = Number(penaltyGraceDay);
    const maintenancePenaltyAmount = Number(penaltyAmount);

    if (!Number.isFinite(defaultMaintenanceAmount) || defaultMaintenanceAmount < 1) {
      alert('Invalid value', 'Default monthly maintenance must be at least 1.', { variant: 'error' });
      return;
    }
    const shopMaintenanceAmount = shopMaintenance.trim() ? Number(shopMaintenance) : null;
    if (shopMaintenanceAmount !== null && (!Number.isFinite(shopMaintenanceAmount) || shopMaintenanceAmount < 0)) {
      alert('Invalid value', 'Shop maintenance must be a positive number, or leave it empty.', { variant: 'error' });
      return;
    }
    if (
      !Number.isFinite(maintenancePenaltyGraceDay) ||
      maintenancePenaltyGraceDay < 1 ||
      maintenancePenaltyGraceDay > 31
    ) {
      alert('Invalid value', 'No penalty till day must be between 1 and 31.', { variant: 'error' });
      return;
    }
    if (!Number.isFinite(maintenancePenaltyAmount) || maintenancePenaltyAmount < 0) {
      alert('Invalid value', 'Penalty amount cannot be negative.', { variant: 'error' });
      return;
    }

    const lateInterestRate = interestRate.trim() ? Number(interestRate) : null;
    if (lateFeeMode === 'INTEREST' && (lateInterestRate === null || !(lateInterestRate > 0) || lateInterestRate > 21)) {
      alert('Invalid value', 'Interest must be more than 0% and at most 21% a year. Check your bye-laws.', { variant: 'error' });
      return;
    }
    const gstRateValue = Number(gstRate);
    const gstThresholdValue = Number(gstThreshold);
    if (gstEnabled && (!(gstRateValue > 0) || gstRateValue > 28 || !Number.isFinite(gstThresholdValue) || gstThresholdValue < 0)) {
      alert('Invalid value', 'Enter a GST rate between 0 and 28%, and the monthly limit.', { variant: 'error' });
      return;
    }

    const payload: Omit<MaintenanceSettings, 'configured'> = {
      defaultMaintenanceAmount,
      shopMaintenanceAmount,
      maintenancePenaltyGraceDay: Math.round(maintenancePenaltyGraceDay),
      maintenancePenaltyAmount,
      allowCustomMemberMaintenance: allowCustomMaintenance,
      lateFeeMode,
      lateInterestRate,
      gstEnabled,
      gstRate: gstRateValue,
      gstThreshold: gstThresholdValue,
      // 0 clears it: flats then pay the standard amount.
      maintenanceSqftRate: sqftRate.trim() ? Number(sqftRate) : 0,
      billingEnabled,
      // Blank = no discount.
      advanceDiscount6: discount6.trim() ? Number(discount6) : 0,
      advanceDiscount12: discount12.trim() ? Number(discount12) : 0,
    };

    setSavingSettings(true);
    try {
      await updateMaintenanceSettings(payload);
      alert('Saved', 'Maintenance settings saved.', { variant: 'success' });
      settingsLoad.refresh();
    } catch (e: unknown) {
      const msg = axios.isAxiosError(e)
        ? (e.response?.data as { message?: string } | undefined)?.message
        : undefined;
      alert('Save failed', msg ?? (e instanceof Error ? e.message : 'Unable to save settings'), {
        variant: 'error',
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function saveBankDetails() {
    if (!bankHolder.trim() || !bankName.trim() || !bankIfsc.trim() || !bankAccount.trim()) {
      alert('Missing details', 'Enter the account holder name, bank name, account number and IFSC.', { variant: 'error' });
      return;
    }
    setSavingBank(true);
    try {
      await updateSocietyBankDetails({
        accountHolderName: bankHolder.trim(),
        bankName: bankName.trim(),
        bankBranch: bankBranch.trim(),
        accountNumber: bankAccount.trim(),
        ifsc: bankIfsc.trim(),
        upiId: bankUpi.trim(),
        paymentInstructions: bankInstructions.trim(),
      });
      alert('Saved', 'Members will now see these bank details when they pay maintenance.', { variant: 'success' });
      bankLoad.refresh();
    } catch (e: unknown) {
      const msg = axios.isAxiosError(e)
        ? (e.response?.data as { message?: string } | undefined)?.message
        : undefined;
      alert('Save failed', msg ?? (e instanceof Error ? e.message : 'Unable to save bank details'), { variant: 'error' });
    } finally {
      setSavingBank(false);
    }
  }

  async function onAddContractType() {
    const label = typeLabel.trim();
    if (label.length < 2) {
      alert('Display name required', 'Enter a display name (e.g. Fire fighting AMC).', { variant: 'error' });
      return;
    }
    setAddingType(true);
    try {
      await addContractType({
        label,
        code: typeCode.trim() ? typeCode.trim() : null,
      });
      alert('Added', 'Contract type added.', { variant: 'success' });
      setTypeLabel('');
      setTypeCode('');
      typesLoad.refresh();
    } catch (e: unknown) {
      const msg = axios.isAxiosError(e)
        ? (e.response?.data as { message?: string } | undefined)?.message
        : undefined;
      alert('Failed', msg ?? (e instanceof Error ? e.message : 'Unable to add contract type'), {
        variant: 'error',
      });
    } finally {
      setAddingType(false);
    }
  }

  function onRemoveContractType(id: string, label: string) {
    confirm({
      title: 'Remove contract type',
      message: `Remove "${label}"?`,
      confirmText: 'Remove',
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteContractType(id);
          typesLoad.refresh();
        } catch (e: unknown) {
          const msg = axios.isAxiosError(e)
            ? (e.response?.data as { message?: string } | undefined)?.message
            : undefined;
          alert('Failed', msg ?? 'Unable to remove contract type', { variant: 'error' });
        }
      },
    });
  }

  return (
    <ScrollView
      contentContainerStyle={[styles.scroll, { backgroundColor: theme.pageBg }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} />}
      keyboardShouldPersistTaps="handled"
    >
      {pageLoading ? <ListLoading /> : null}

      {!pageLoading ? (
      <ServicesAccordionSection
        title="Plan flat count"
        expanded={expandedSections.flatCount}
        onToggle={() => toggleSection('flatCount')}
      >
        {expandedSections.flatCount ? <FlatCountSection /> : null}
      </ServicesAccordionSection>
      ) : null}

      {!pageLoading && lockedBy(planAccess, 'charges') === null ? (
      <ServicesAccordionSection
        title="Charges (sinking fund, parking, water…)"
        expanded={expandedSections.charges}
        onToggle={() => toggleSection('charges')}
      >
        {expandedSections.charges ? <ChargesSection /> : null}
      </ServicesAccordionSection>
      ) : null}

      {!pageLoading ? (
      <ServicesAccordionSection
        title="Flat areas (sq ft)"
        expanded={expandedSections.areas}
        onToggle={() => toggleSection('areas')}
      >
        {expandedSections.areas ? <FlatAreasSection /> : null}
      </ServicesAccordionSection>
      ) : null}

      {!pageLoading && lockedBy(planAccess, 'bulk-import') === null ? (
      <ServicesAccordionSection
        title="Bulk import from Excel (vehicles, flat areas)"
        expanded={expandedSections.imports}
        onToggle={() => toggleSection('imports')}
      >
        {expandedSections.imports ? <BulkImportSection /> : null}
      </ServicesAccordionSection>
      ) : null}

      {!pageLoading ? (
      <ServicesAccordionSection
        title="Office team (treasurer, committee, auditors)"
        expanded={expandedSections.team}
        onToggle={() => toggleSection('team')}
      >
        {expandedSections.team ? <TeamSection /> : null}
      </ServicesAccordionSection>
      ) : null}

      {!pageLoading && lockedBy(planAccess, 'activity-log') === null ? (
      <ServicesAccordionSection
        title="Activity log"
        expanded={expandedSections.activity}
        onToggle={() => toggleSection('activity')}
      >
        {expandedSections.activity ? <ActivityLogSection /> : null}
      </ServicesAccordionSection>
      ) : null}

      {!pageLoading ? (
      <ServicesAccordionSection
        title="Account security"
        expanded={expandedSections.security}
        onToggle={() => toggleSection('security')}
      >
        <ChangePasswordFlow />
      </ServicesAccordionSection>
      ) : null}

      {!pageLoading ? (
      <ServicesAccordionSection
        title="Maintenance Rules & Penalty Settings"
        expanded={expandedSections.maintenance}
        onToggle={() => toggleSection('maintenance')}
      >
        {settingsLoad.error ? <ListError message={settingsLoad.error} /> : null}
        {settingsLoad.data ? (
          <View style={styles.form}>
            <FormField label="Default monthly maintenance (INR)" theme={theme}>
              <TextInput
                style={inputStyle(theme)}
                value={defaultMaintenance}
                onChangeText={setDefaultMaintenance}
                keyboardType="decimal-pad"
                placeholder="1000"
                placeholderTextColor={theme.placeholder}
              />
            </FormField>
            <FormField label="Shop monthly maintenance (INR, optional)" theme={theme}>
              <TextInput
                style={inputStyle(theme)}
                value={shopMaintenance}
                onChangeText={setShopMaintenance}
                keyboardType="decimal-pad"
                placeholder="Same as flats"
                placeholderTextColor={theme.placeholder}
              />
            </FormField>
            <FormField label="Maintenance per sq ft (₹, optional)" theme={theme}>
              <TextInput
                style={inputStyle(theme)}
                value={sqftRate}
                onChangeText={(t) => setSqftRate(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                placeholder="Not used"
                placeholderTextColor={theme.placeholder}
              />
            </FormField>
            <Text style={[styles.paymentHint, { color: theme.textMuted }]}>
              Per sq ft applies to flats whose area is set (Settings → Flat areas); others pay the default amount.
            </Text>
            <Text style={[styles.paymentHint, { color: theme.textMuted }]}>
              A new amount applies from this month. Earlier months keep the amount they had, except while a new society is
              still setting up (first 31 days, before any payment is recorded).
            </Text>
            <FormField label="No penalty till day" theme={theme}>
              <TextInput
                style={inputStyle(theme)}
                value={penaltyGraceDay}
                onChangeText={setPenaltyGraceDay}
                keyboardType="number-pad"
                placeholder="5"
                placeholderTextColor={theme.placeholder}
              />
            </FormField>
            <FormField label="Late fee type" theme={theme}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['FIXED', 'INTEREST'] as const).map((mode) => {
                  const on = lateFeeMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => setLateFeeMode(mode)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      style={{
                        flex: 1,
                        paddingVertical: 10,
                        borderRadius: 10,
                        borderWidth: 1.5,
                        alignItems: 'center',
                        borderColor: on ? theme.accent : theme.cardBorder,
                        backgroundColor: on ? theme.accent : 'transparent',
                      }}
                    >
                      <Text style={{ color: on ? '#fff' : theme.text, fontWeight: '700' }}>
                        {mode === 'FIXED' ? 'Fixed amount' : 'Interest % a year'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </FormField>
            {lateFeeMode === 'FIXED' ? (
              <FormField label="Late fee per late month (INR)" theme={theme}>
                <TextInput
                  style={inputStyle(theme)}
                  value={penaltyAmount}
                  onChangeText={setPenaltyAmount}
                  keyboardType="decimal-pad"
                  placeholder="100"
                  placeholderTextColor={theme.placeholder}
                />
              </FormField>
            ) : (
              <FormField label="Interest on late payment (% a year, max 21)" theme={theme}>
                <TextInput
                  style={inputStyle(theme)}
                  value={interestRate}
                  onChangeText={setInterestRate}
                  keyboardType="decimal-pad"
                  placeholder="18"
                  placeholderTextColor={theme.placeholder}
                />
              </FormField>
            )}
            <Text style={[styles.paymentHint, { color: theme.textMuted }]}>
              {lateFeeMode === 'FIXED'
                ? 'Charged once for each month paid after the no-penalty day.'
                : 'Counted for each day a month is paid after the no-penalty day. Use the rate in your bye-laws.'}
            </Text>
            <CheckboxField label="Add GST to maintenance" checked={gstEnabled} onChange={setGstEnabled} />
            {gstEnabled ? (
              <>
                <FormField label="GST rate (%)" theme={theme}>
                  <TextInput
                    style={inputStyle(theme)}
                    value={gstRate}
                    onChangeText={setGstRate}
                    keyboardType="decimal-pad"
                    placeholder="18"
                    placeholderTextColor={theme.placeholder}
                  />
                </FormField>
                <FormField label="GST only when monthly maintenance is above (INR)" theme={theme}>
                  <TextInput
                    style={inputStyle(theme)}
                    value={gstThreshold}
                    onChangeText={setGstThreshold}
                    keyboardType="decimal-pad"
                    placeholder="7500"
                    placeholderTextColor={theme.placeholder}
                  />
                </FormField>
              </>
            ) : null}
            <Text style={[styles.paymentHint, { color: theme.textMuted }]}>
              Check with your CA whether your society must charge GST. It is added only for flats paying more than the
              limit each month.
            </Text>
            <CheckboxField
              label="Allow different maintenance per member"
              checked={allowCustomMaintenance}
              onChange={setAllowCustomMaintenance}
            />
            <FormField label="Discount for paying 6 months ahead (%, optional)" theme={theme}>
              <TextInput
                style={inputStyle(theme)}
                value={discount6}
                onChangeText={(t) => setDiscount6(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                placeholder="No discount"
                placeholderTextColor={theme.placeholder}
              />
            </FormField>
            <FormField label="Discount for paying 12 months ahead (%, optional)" theme={theme}>
              <TextInput
                style={inputStyle(theme)}
                value={discount12}
                onChangeText={(t) => setDiscount12(t.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                placeholder="e.g. 8.33 = one month free"
                placeholderTextColor={theme.placeholder}
              />
            </FormField>
            <Text style={[styles.paymentHint, { color: theme.textMuted }]}>
              Members can pay 3, 6 or 12 months ahead. The discount applies to months from this month on, never to earlier
              unpaid months. Flats charged by meter reading cannot pay ahead.
            </Text>
            <CheckboxField label="Monthly bills (send a numbered bill to every flat on the 1st)" checked={billingEnabled} onChange={setBillingEnabled} />
            <Text style={[styles.paymentHint, { color: theme.textMuted }]}>
              Bills list maintenance, each charge, any earlier unpaid amount and GST, with your UPI details and QR. See them under Maintenance → Monthly bills.
            </Text>
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: theme.accent }, savingSettings ? styles.disabled : null]}
              onPress={saveSettings}
              disabled={savingSettings}
            >
              <Text style={styles.primaryBtnText}>{savingSettings ? 'Saving…' : 'Save Maintenance'}</Text>
            </Pressable>
          </View>
        ) : null}
      </ServicesAccordionSection>
      ) : null}

      {!pageLoading ? (
      <>
      <ServicesAccordionSection
        title="Bank details for maintenance"
        expanded={expandedSections.payments}
        onToggle={() => toggleSection('payments')}
      >
        {bankLoad.error ? <ListError message={bankLoad.error} /> : null}
        {bankLoad.data && !bankLoad.data.canEdit ? (
          bankLoad.data.configured ? (
            <View style={styles.form}>
              {bankLoad.data.hasQrCode ? <SocietyQrCard details={bankLoad.data} portal="society" /> : null}
              <BankDetailsCard details={bankLoad.data} />
              <Text style={[styles.paymentHint, { color: theme.textMuted }]}>Only the chairman can change these details.</Text>
            </View>
          ) : (
            <Text style={[styles.paymentHint, { color: theme.textMuted }]}>
              The chairman has not added the society's bank details yet.
            </Text>
          )
        ) : null}
        {bankLoad.data?.canEdit ? (
          <View style={styles.form}>
            <Text style={[styles.paymentHint, { color: theme.textMuted }]}>
              Members pay maintenance into this account from their own banking app, then upload a screenshot. You verify
              each payment under Member payments before it is recorded.
            </Text>
            <View style={[styles.qrBox, { borderColor: theme.cardBorder }]}>
              <Text style={[styles.qrTitle, { color: theme.text }]}>Society payment QR code</Text>
              <Text style={[styles.paymentHint, { color: theme.textMuted }]}>
                Upload the society's UPI / bank QR (from PhonePe, Google Pay, Paytm or your bank). Members scan it to pay.
                Every member is notified whenever it changes.
              </Text>
              {bankLoad.data.hasQrCode ? (
                <View style={styles.qrPreview}>
                  <AuthenticatedImage
                    path={societyPaymentQrPath('society', bankLoad.data.qrUpdatedAt)}
                    style={{ width: 180, height: 180 }}
                    resizeMode="contain"
                  />
                </View>
              ) : null}
              <Pressable
                disabled={qrBusy}
                onPress={chooseQr}
                style={({ pressed }) => [styles.primaryBtn, { backgroundColor: theme.accent, opacity: pressed || qrBusy ? 0.8 : 1 }]}
              >
                <Text style={styles.primaryBtnText}>
                  {qrBusy ? 'Saving…' : bankLoad.data.hasQrCode ? 'Replace QR code' : 'Upload QR code'}
                </Text>
              </Pressable>
              {bankLoad.data.hasQrCode ? (
                <Pressable disabled={qrBusy} onPress={removeQr} style={{ alignSelf: 'center', padding: 10 }}>
                  <Text style={{ color: '#b91c1c', fontWeight: '700' }}>Remove QR code</Text>
                </Pressable>
              ) : null}
            </View>
            <FormField label="Account holder name" theme={theme}>
              <TextInput style={inputStyle(theme)} value={bankHolder} onChangeText={setBankHolder} placeholder="As per bank records" placeholderTextColor={theme.placeholder} maxLength={128} />
            </FormField>
            <FormField label="Bank name" theme={theme}>
              <TextInput style={inputStyle(theme)} value={bankName} onChangeText={setBankName} placeholder="HDFC Bank" placeholderTextColor={theme.placeholder} maxLength={128} />
            </FormField>
            <FormField label="Branch (optional)" theme={theme}>
              <TextInput style={inputStyle(theme)} value={bankBranch} onChangeText={setBankBranch} placeholder="Andheri West" placeholderTextColor={theme.placeholder} maxLength={128} />
            </FormField>
            <FormField label="Account number" theme={theme}>
              <TextInput style={inputStyle(theme)} value={bankAccount} onChangeText={setBankAccount} placeholder="9 to 18 digits" placeholderTextColor={theme.placeholder} keyboardType="number-pad" maxLength={18} />
            </FormField>
            <FormField label="IFSC code" theme={theme}>
              <TextInput style={inputStyle(theme)} value={bankIfsc} onChangeText={(v) => setBankIfsc(v.toUpperCase())} placeholder="HDFC0001234" placeholderTextColor={theme.placeholder} autoCapitalize="characters" maxLength={11} />
            </FormField>
            <FormField label="UPI ID (optional)" theme={theme}>
              <TextInput style={inputStyle(theme)} value={bankUpi} onChangeText={setBankUpi} placeholder="society@okhdfcbank" placeholderTextColor={theme.placeholder} autoCapitalize="none" autoCorrect={false} maxLength={100} />
            </FormField>
            <FormField label="Instructions for members (optional)" theme={theme}>
              <TextInput
                style={[inputStyle(theme), { minHeight: 70, textAlignVertical: 'top' }]}
                value={bankInstructions}
                onChangeText={setBankInstructions}
                placeholder="e.g. Write your flat number in the payment remarks"
                placeholderTextColor={theme.placeholder}
                multiline
                maxLength={1000}
              />
            </FormField>
            <Pressable
              style={[styles.primaryBtn, { backgroundColor: theme.accent }, savingBank ? styles.disabled : null]}
              onPress={() => void saveBankDetails()}
              disabled={savingBank}
            >
              <Text style={styles.primaryBtnText}>{savingBank ? 'Saving…' : 'Save bank details'}</Text>
            </Pressable>
          </View>
        ) : null}
        {bankLoad.data ? <OnlinePaymentsCard reloadKey={bankLoad.data.updatedAt ?? null} /> : null}
      </ServicesAccordionSection>

      <ServicesAccordionSection
        title="Contract Types"
        expanded={expandedSections.contracts}
        onToggle={() => toggleSection('contracts')}
      >
        {typesLoad.error ? <ListError message={typesLoad.error} /> : null}
        {typesLoad.data?.length === 0 ? <ListEmpty message="No contract types defined." /> : null}
        {typesLoad.data?.map((t) => (
          <View key={t.id} style={[styles.typeRow, { borderTopColor: theme.divider }]}>
            <View style={styles.typeText}>
              <Text style={[styles.typeName, { color: theme.text }]}>{t.label}</Text>
              <Text style={[styles.typeCode, { color: theme.textMuted }]}>{t.code}</Text>
            </View>
            <Pressable onPress={() => onRemoveContractType(t.id, t.label)} hitSlop={8}>
              <Text style={styles.removeText}>Remove</Text>
            </Pressable>
          </View>
        ))}

        <View style={[styles.addTypeBlock, { borderTopColor: theme.divider }]}>
          <FormField label="Display name" theme={theme}>
            <TextInput
              style={inputStyle(theme)}
              value={typeLabel}
              onChangeText={setTypeLabel}
              placeholder="e.g. Fire fighting AMC"
              placeholderTextColor={theme.placeholder}
            />
          </FormField>
          <FormField label="Code (optional)" theme={theme}>
            <TextInput
              style={inputStyle(theme)}
              value={typeCode}
              onChangeText={setTypeCode}
              placeholder="AUTO if empty"
              placeholderTextColor={theme.placeholder}
              autoCapitalize="characters"
            />
          </FormField>
          <Pressable
            style={[styles.primaryBtn, { backgroundColor: theme.accent }, addingType ? styles.disabled : null]}
            onPress={onAddContractType}
            disabled={addingType}
          >
            <Text style={styles.primaryBtnText}>{addingType ? 'Adding…' : 'Add Contract Type'}</Text>
          </Pressable>
        </View>
      </ServicesAccordionSection>
      </>
      ) : null}
    </ScrollView>
  );
}

function FormField({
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
      <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>{label}</Text>
      {children}
    </View>
  );
}

function inputStyle(theme: ReturnType<typeof useTheme>['theme']) {
  return [
    styles.input,
    {
      borderColor: theme.inputBorder,
      backgroundColor: theme.cardBg,
      color: theme.inputText,
    },
  ];
}

function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      style={styles.checkboxRow}
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
    >
      <View
        style={[
          styles.checkboxBox,
          { borderColor: theme.inputBorder, backgroundColor: theme.cardBg },
          checked ? { backgroundColor: theme.accent, borderColor: theme.accent } : null,
        ]}
      >
        {checked ? <Text style={styles.checkboxTick}>✓</Text> : null}
      </View>
      <Text style={[styles.checkboxLabel, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  qrBox: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8, marginBottom: 14 },
  qrTitle: { fontSize: 15, fontWeight: '800' },
  qrPreview: { alignSelf: 'center', backgroundColor: '#fff', borderRadius: 10, padding: 6 },
  scroll: { padding: 12, paddingBottom: 32, gap: 12 },
  accordion: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  accordionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  accordionTitle: { fontSize: 16, fontWeight: '700', flex: 1 },
  accordionChevron: { fontSize: 16, fontWeight: '700' },
  accordionBody: { paddingHorizontal: 14, paddingBottom: 14 },
  form: { gap: 4 },
  field: { marginBottom: 12 },
  fieldLabel: {
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontWeight: '700',
    marginBottom: 6,
  },
  paymentHint: { fontSize: 12, lineHeight: 18, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
    marginBottom: 8,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxTick: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
  },
  checkboxLabel: { flex: 1, fontSize: 14, lineHeight: 20 },
  primaryBtn: {
    marginTop: 8,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  disabled: { opacity: 0.65 },
  linkBtn: { marginTop: 4, paddingVertical: 8, alignItems: 'center' },
  linkBtnText: { fontSize: 14, fontWeight: '600' },
  typeRow: {
    borderTopWidth: 1,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  typeText: { flex: 1, minWidth: 0 },
  typeName: { fontSize: 15, fontWeight: '600' },
  typeCode: { fontSize: 12, marginTop: 2 },
  removeText: { color: '#dc2626', fontWeight: '600', fontSize: 14 },
  addTypeBlock: {
    borderTopWidth: 1,
    marginTop: 12,
    paddingTop: 12,
  },
});
