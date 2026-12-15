import axios from 'axios';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { isRunningInExpoGo } from 'expo';
import { AppState, Platform } from 'react-native';
import { registerDevicePushToken, unregisterDevicePushToken } from './api';
import {
  playVisitorNotificationSound,
  visitorAndroidChannelId,
} from './visitorNotificationSounds';
import { registerBackgroundVisitorNotificationTask } from './backgroundVisitorNotificationTask';

export type RecordModule = 'meetings' | 'tharav' | 'maintenance' | 'member-payments';

export type AppPushNotification = {
  kind: 'chat';
  notificationId?: string;
  groupId: string;
  groupName: string;
  preview: string;
  type: 'GROUP_CHAT' | 'GROUP_ADDED';
} | {
  kind: 'poll';
  notificationId?: string;
  pollId: string;
  groupId?: string;
  question: string;
  preview: string;
  type: 'POLL_CREATED' | 'POLL_RESULTS' | 'POLL_VOTED';
} | {
  kind: 'complaint';
  notificationId?: string;
  complaintId: string;
  subject: string;
  preview: string;
  type: 'COMPLAINT_CREATED' | 'COMPLAINT_UPDATED' | 'COMPLAINT_ASSIGNED';
} | {
  kind: 'amenity';
  notificationId?: string;
  bookingId: string;
  amenityLabel: string;
  preview: string;
  type: 'AMENITY_BOOKED';
} | {
  kind: 'rule';
  notificationId?: string;
  ruleId: string;
  subject: string;
  preview: string;
  type: 'RULE_PUBLISHED';
} | {
  kind: 'notice';
  notificationId?: string;
  noticeId: string;
  subject: string;
  preview: string;
  type: 'NOTICE_PUBLISHED';
} | {
  /** Meeting, Tharav or maintenance payment notification; opens its module (and the exact meeting / Tharav). */
  kind: 'record';
  notificationId?: string;
  module: RecordModule;
  recordId: string;
  subject: string;
  preview: string;
  type: string;
} | {
  kind: 'visitor';
  notificationId?: string;
  visitorId: string;
  visitorName: string;
  flatNumber?: string;
  preview: string;
  type: 'VISITOR_ARRIVED' | 'VISITOR_APPROVED' | 'VISITOR_REJECTED';
};

/** @deprecated Use AppPushNotification */
export type ChatPushNotification = Extract<AppPushNotification, { kind: 'chat' }>;

let cachedExpoPushToken: string | null = null;
let initialized = false;
let expoGoWarningLogged = false;

export function configurePushNotifications(): void {
  if (initialized) return;
  initialized = true;

  void registerBackgroundVisitorNotificationTask();

  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      const type = typeof data?.type === 'string' ? data.type : '';
      const isVisitor = type.startsWith('VISITOR_');
      const isForeground = AppState.currentState === 'active';

      // Foreground: play bundled WAV here.
      // Background: backgroundVisitorNotificationTask plays it (OS tray sound needs native rebuild).
      if (isVisitor && isForeground) {
        void playVisitorNotificationSound(type);
      }

      return {
        shouldShowAlert: !isForeground,
        // Prefer our spoken WAV; avoid default OS beep on top in foreground.
        // Background/killed: OS uses channelId + sound from the push (after native rebuild).
        shouldPlaySound: isVisitor ? !isForeground : true,
        shouldSetBadge: true,
        shouldShowBanner: !isForeground,
        shouldShowList: true,
      };
    },
  });
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;

  const base = {
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250] as number[],
    lightColor: '#0f172a',
    sound: 'default' as string | null,
    enableVibrate: true,
  };

  await Notifications.setNotificationChannelAsync('chat', {
    ...base,
    name: 'Society Assets · Group Chat',
    description: 'Chat messages and group updates',
  });
  await Notifications.setNotificationChannelAsync('polls', {
    ...base,
    name: 'Society Assets · Polls',
    description: 'New polls and poll result updates',
  });
  await Notifications.setNotificationChannelAsync('complaints', {
    ...base,
    name: 'Society Assets · Complaints',
    description: 'Member complaints and status updates',
  });
  await Notifications.setNotificationChannelAsync('amenities', {
    ...base,
    name: 'Society Assets · Amenities',
    description: 'Amenity booking updates',
  });
  await Notifications.setNotificationChannelAsync('rules', {
    ...base,
    name: 'Society Assets · Rules',
    description: 'Society rules published by the chairman',
  });
  await Notifications.setNotificationChannelAsync('notices', {
    ...base,
    name: 'Society Assets · Notices',
    description: 'Society notices published by the chairman',
  });

  // v2 channel ids force fresh Android channels (sound is immutable after first create).
  await Notifications.setNotificationChannelAsync(visitorAndroidChannelId('VISITOR_ARRIVED'), {
    name: 'Visitors · Arrival',
    description: 'Spoken alert when a new visitor is waiting at the gate',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 300, 200, 300],
    lightColor: '#0f172a',
    sound: 'visitor_arrived.wav',
    enableVibrate: true,
  });
  await Notifications.setNotificationChannelAsync(visitorAndroidChannelId('VISITOR_APPROVED'), {
    name: 'Visitors · Approved',
    description: 'Spoken alert when a resident approves a visitor',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 200, 100, 200],
    lightColor: '#0f172a',
    sound: 'visitor_approved.wav',
    enableVibrate: true,
  });
  await Notifications.setNotificationChannelAsync(visitorAndroidChannelId('VISITOR_REJECTED'), {
    name: 'Visitors · Rejected',
    description: 'Spoken alert when a resident rejects a visitor',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
    lightColor: '#0f172a',
    sound: 'visitor_rejected.wav',
    enableVibrate: true,
  });
  await Notifications.setNotificationChannelAsync(visitorAndroidChannelId(), {
    name: 'Society Assets · Visitors',
    description: 'Visitor arrivals and approval updates at the gate',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 300, 200, 300],
    lightColor: '#0f172a',
    sound: 'visitor_arrived.wav',
    enableVibrate: true,
  });
}

function resolveProjectId(): string | undefined {
  const fromEnv = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

function logPushSkip(reason: string): void {
  if (__DEV__) {
    console.warn(`[push] ${reason}`);
  }
}

function formatApiError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string; error?: string } | undefined;
    const detail = data?.message ?? data?.error;
    if (detail) {
      return `${detail} (HTTP ${error.response?.status ?? 'unknown'})`;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

function logExpoGoLimitationOnce(): void {
  if (expoGoWarningLogged || !__DEV__ || !isRunningInExpoGo()) return;
  expoGoWarningLogged = true;
  logPushSkip(
    'Expo Go always shows Expo notification UI when the app is in background. Install the Society Assets dev build for your logo and branded system notifications: npm run build:ios:dev (or npx expo run:ios on a Mac).'
  );
}

/** System notifications use the installed app icon only in a dev/production build, not Expo Go. */
export function usesBrandedSystemNotifications(): boolean {
  return isRemotePushAvailable() && !isRunningInExpoGo();
}

/** Physical device required. Expo Go can obtain a token but delivery needs a dev/production build. */
export function isRemotePushAvailable(): boolean {
  return Device.isDevice;
}

export function isExpoGoPushLimited(): boolean {
  return isRunningInExpoGo();
}

export async function obtainExpoPushToken(): Promise<string | null> {
  logExpoGoLimitationOnce();

  if (!isRemotePushAvailable()) {
    logPushSkip('Push tokens need a physical phone — emulators are not supported.');
    return null;
  }

  await ensureAndroidChannel();

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    logPushSkip('Notification permission was denied — allow notifications in phone settings.');
    return null;
  }

  const projectId = resolveProjectId();
  if (!projectId) {
    logPushSkip(
      'Missing EAS project ID. Add EXPO_PUBLIC_EAS_PROJECT_ID to .env or set extra.eas.projectId in app.json, then restart with npx expo start -c.'
    );
    return null;
  }

  try {
    const tokenResponse = await Notifications.getExpoPushTokenAsync({ projectId });
    cachedExpoPushToken = tokenResponse.data;
    if (__DEV__) {
      console.log('[push] Expo token obtained:', cachedExpoPushToken);
    }
    return cachedExpoPushToken;
  } catch (error) {
    logPushSkip(`Failed to get Expo push token: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

export async function registerPushNotificationsWithBackend(): Promise<void> {
  configurePushNotifications();
  const token = await obtainExpoPushToken();
  if (!token) return;
  try {
    await registerDevicePushToken(token, Platform.OS);
    if (__DEV__) {
      console.log('[push] Token registered with backend');
      if (isExpoGoPushLimited()) {
        logPushSkip('Token saved on server. Use a development build to receive notifications on this device.');
      }
    }
  } catch (error) {
    logPushSkip(`Backend registration failed: ${formatApiError(error)}`);
  }
}

export async function unregisterPushNotificationsFromBackend(): Promise<void> {
  const token = cachedExpoPushToken;
  try {
    await unregisterDevicePushToken(token ?? undefined);
  } catch {
    /* best effort on logout */
  }
  cachedExpoPushToken = null;
}

type PushData = {
  type?: string;
  meetingId?: string;
  tharavId?: string;
  memberPaymentId?: string;
  groupId?: string;
  groupName?: string;
  senderName?: string;
  pollId?: string;
  question?: string;
  complaintId?: string;
  subject?: string;
  amenityBookingId?: string;
  amenityType?: string;
  ruleId?: string;
  noticeId?: string;
  visitorId?: string;
  visitorName?: string;
  flatNumber?: string;
  notificationId?: string;
};

function readNotificationId(data: PushData | undefined): string | undefined {
  if (!data?.notificationId) {
    return undefined;
  }
  const value = String(data.notificationId).trim();
  return value || undefined;
}

function parseAppPushNotification(
  content: Notifications.NotificationContent | null | undefined
): AppPushNotification | null {
  if (!content) return null;
  const data = content.data as PushData;
  if (data?.type === 'POLL_CREATED' || data?.type === 'POLL_RESULTS') {
    const pollId = data.pollId ? String(data.pollId) : '';
    if (!pollId) return null;
    const question =
      (data.question && String(data.question).trim()) ||
      (content.subtitle && String(content.subtitle).trim()) ||
      'Society Poll';
    const preview =
      (content.body && String(content.body).trim()) ||
      (data.type === 'POLL_RESULTS' ? 'Poll results shared' : 'New poll');
    return {
      kind: 'poll',
      notificationId: readNotificationId(data),
      pollId,
      groupId: data.groupId ? String(data.groupId) : undefined,
      question,
      preview,
      type: data.type,
    };
  }
  if (data?.type === 'COMPLAINT_CREATED' || data?.type === 'COMPLAINT_UPDATED' || data?.type === 'COMPLAINT_ASSIGNED') {
    const complaintId = data.complaintId ? String(data.complaintId) : '';
    if (!complaintId) return null;
    const subject =
      (data.subject && String(data.subject).trim()) ||
      (content.subtitle && String(content.subtitle).trim()) ||
      'Complaint';
    const preview =
      (content.body && String(content.body).trim()) ||
      (data.type === 'COMPLAINT_UPDATED'
        ? 'Complaint updated'
        : data.type === 'COMPLAINT_ASSIGNED'
          ? 'Complaint assigned to you'
          : 'New complaint');
    return {
      kind: 'complaint',
      notificationId: readNotificationId(data),
      complaintId,
      subject,
      preview,
      type: data.type,
    };
  }
  if (data?.type === 'AMENITY_BOOKED') {
    const bookingId = data.amenityBookingId ? String(data.amenityBookingId) : '';
    if (!bookingId) return null;
    const amenityLabel =
      (data.amenityType && String(data.amenityType).replace(/_/g, ' ')) ||
      (content.subtitle && String(content.subtitle).trim()) ||
      'Amenity';
    const preview = (content.body && String(content.body).trim()) || 'New amenity booking';
    return {
      kind: 'amenity',
      notificationId: readNotificationId(data),
      bookingId,
      amenityLabel,
      preview,
      type: data.type,
    };
  }
  if (data?.type === 'RULE_PUBLISHED') {
    const ruleId = data.ruleId ? String(data.ruleId) : '';
    if (!ruleId) return null;
    const subject =
      (data.subject && String(data.subject).trim()) ||
      (content.title && String(content.title).trim()) ||
      'Society rule';
    const preview = (content.body && String(content.body).trim()) || subject;
    return {
      kind: 'rule',
      notificationId: readNotificationId(data),
      ruleId,
      subject,
      preview,
      type: data.type,
    };
  }
  // Payment updates and the scheduled due / late-fee / pending reminders.
  if (typeof data?.type === 'string' && data.type.startsWith('MAINTENANCE_')) {
    return {
      kind: 'record',
      notificationId: readNotificationId(data),
      // The office reviews submissions; members see the result on their maintenance screen.
      module: data.type === 'MAINTENANCE_PAYMENT_SUBMITTED' || data.type === 'MAINTENANCE_PAYMENTS_WAITING' ? 'member-payments' : 'maintenance',
      recordId: String(data.memberPaymentId ?? ''),
      subject: (content.title && String(content.title).trim()) || 'Maintenance',
      preview: (content.body && String(content.body).trim()) || '',
      type: data.type,
    };
  }
  if (typeof data?.type === 'string' && (data.type.startsWith('MEETING_') || data.type.startsWith('THARAV_'))) {
    const meeting = data.type.startsWith('MEETING_');
    const recordId = String((meeting ? data.meetingId : data.tharavId) ?? '');
    if (!recordId) return null;
    return {
      kind: 'record',
      notificationId: readNotificationId(data),
      module: meeting ? 'meetings' : 'tharav',
      recordId,
      subject: (content.subtitle && String(content.subtitle).trim()) || (content.title && String(content.title).trim()) || 'Society update',
      preview: (content.body && String(content.body).trim()) || '',
      type: data.type,
    };
  }
  if (data?.type === 'NOTICE_PUBLISHED') {
    const noticeId = data.noticeId ? String(data.noticeId) : '';
    if (!noticeId) return null;
    const subject =
      (data.subject && String(data.subject).trim()) ||
      (content.title && String(content.title).trim()) ||
      'Society notice';
    const preview = (content.body && String(content.body).trim()) || subject;
    return {
      kind: 'notice',
      notificationId: readNotificationId(data),
      noticeId,
      subject,
      preview,
      type: data.type,
    };
  }
  if (
    data?.type === 'VISITOR_ARRIVED' ||
    data?.type === 'VISITOR_APPROVED' ||
    data?.type === 'VISITOR_REJECTED'
  ) {
    const visitorId = data.visitorId ? String(data.visitorId) : '';
    if (!visitorId) return null;
    const visitorName =
      (data.visitorName && String(data.visitorName).trim()) ||
      (content.subtitle && String(content.subtitle).trim()) ||
      'Visitor';
    const preview =
      (content.body && String(content.body).trim()) ||
      (data.type === 'VISITOR_ARRIVED'
        ? 'Tap to approve or reject this visitor'
        : data.type === 'VISITOR_APPROVED'
          ? 'Resident approved this visitor'
          : 'Resident rejected this visitor');
    return {
      kind: 'visitor',
      notificationId: readNotificationId(data),
      visitorId,
      visitorName,
      flatNumber: data.flatNumber ? String(data.flatNumber) : undefined,
      preview,
      type: data.type,
    };
  }
  return parseChatPushNotification(content);
}

function parseChatPushNotification(
  content: Notifications.NotificationContent | null | undefined
): ChatPushNotification | null {
  if (!content) return null;
  const data = content.data as PushData;
  if (data?.type !== 'GROUP_CHAT' && data?.type !== 'GROUP_ADDED') {
    return null;
  }
  const groupId = data.groupId ? String(data.groupId) : '';
  if (!groupId) return null;

  const groupName =
    (data.groupName && String(data.groupName).trim()) ||
    (content.subtitle && String(content.subtitle).trim()) ||
    (content.title && String(content.title).trim()) ||
    'Group Chat';

  const preview =
    (content.body && String(content.body).trim()) ||
    (data.type === 'GROUP_ADDED' ? 'You were added to this group' : 'New message');

  return {
    kind: 'chat',
    notificationId: readNotificationId(data),
    groupId,
    groupName,
    preview,
    type: data.type,
  };
}

function extractNotificationContent(
  notification: Notifications.Notification | null | undefined
): Notifications.NotificationContent | null {
  return notification?.request?.content ?? null;
}

function extractPollId(
  response: Notifications.NotificationResponse | null | undefined
): string | undefined {
  const parsed = parseAppPushNotification(extractNotificationContent(response?.notification));
  return parsed?.kind === 'poll' ? parsed.pollId : undefined;
}

function extractChatGroupId(
  response: Notifications.NotificationResponse | null | undefined
): string | undefined {
  const parsed = parseAppPushNotification(extractNotificationContent(response?.notification));
  return parsed?.kind === 'chat' ? parsed.groupId : undefined;
}

export function parseAppPushFromResponse(
  response: Notifications.NotificationResponse | null | undefined
): AppPushNotification | null {
  return parseAppPushNotification(extractNotificationContent(response?.notification));
}

export function openNotificationResponse(
  response: Notifications.NotificationResponse | null | undefined,
  handlers: {
    onOpen?: (notification: AppPushNotification) => void;
    onOpenChat?: (groupId?: string) => void;
    onOpenPoll?: (pollId?: string, groupId?: string) => void;
    onOpenComplaint?: (complaintId?: string) => void;
    onOpenAmenity?: (bookingId?: string) => void;
    onOpenRule?: (ruleId?: string) => void;
    onOpenNotice?: (noticeId?: string) => void;
    onOpenVisitor?: (visitorId?: string, type?: AppPushNotification['type']) => void;
    onOpenRecord?: (module: RecordModule, recordId: string) => void;
  }
): boolean {
  const parsed = parseAppPushFromResponse(response);
  if (!parsed) {
    return false;
  }
  handlers.onOpen?.(parsed);
  if (parsed.kind === 'poll') {
    handlers.onOpenPoll?.(parsed.pollId, parsed.groupId);
    return true;
  }
  if (parsed.kind === 'complaint') {
    handlers.onOpenComplaint?.(parsed.complaintId);
    return true;
  }
  if (parsed.kind === 'amenity') {
    handlers.onOpenAmenity?.(parsed.bookingId);
    return true;
  }
  if (parsed.kind === 'rule') {
    handlers.onOpenRule?.(parsed.ruleId);
    return true;
  }
  if (parsed.kind === 'notice') {
    handlers.onOpenNotice?.(parsed.noticeId);
    return true;
  }
  if (parsed.kind === 'visitor') {
    handlers.onOpenVisitor?.(parsed.visitorId, parsed.type);
    return true;
  }
  if (parsed.kind === 'record') {
    handlers.onOpenRecord?.(parsed.module, parsed.recordId);
    return true;
  }
  handlers.onOpenChat?.(parsed.groupId);
  return true;
}

export function openChatFromNotificationResponse(
  response: Notifications.NotificationResponse | null | undefined,
  onOpenChat: (groupId?: string) => void
): boolean {
  return openNotificationResponse(response, { onOpenChat });
}

export async function resolveInitialNotificationTargets(): Promise<{
  groupId?: string;
  pollId?: string;
  complaintId?: string;
  bookingId?: string;
  ruleId?: string;
  noticeId?: string;
  visitorId?: string;
  meetingId?: string;
  tharavId?: string;
}> {
  if (!isRemotePushAvailable()) return {};
  const response = await Notifications.getLastNotificationResponseAsync();
  const parsed = parseAppPushFromResponse(response);
  if (!parsed) return {};
  if (parsed.kind === 'poll') return { pollId: parsed.pollId };
  if (parsed.kind === 'complaint') return { complaintId: parsed.complaintId };
  if (parsed.kind === 'amenity') return { bookingId: parsed.bookingId };
  if (parsed.kind === 'rule') return { ruleId: parsed.ruleId };
  if (parsed.kind === 'notice') return { noticeId: parsed.noticeId };
  if (parsed.kind === 'visitor') return { visitorId: parsed.visitorId };
  if (parsed.kind === 'record') {
    if (parsed.module === 'meetings') return { meetingId: parsed.recordId };
    if (parsed.module === 'tharav') return { tharavId: parsed.recordId };
    return {};
  }
  return { groupId: parsed.groupId };
}

export async function resolveInitialNotificationGroupId(): Promise<string | undefined> {
  const targets = await resolveInitialNotificationTargets();
  return targets.groupId;
}

export function addNotificationResponseListener(handlers: {
  onOpen?: (notification: AppPushNotification) => void;
  onOpenChat?: (groupId?: string) => void;
  onOpenPoll?: (pollId?: string, groupId?: string) => void;
  onOpenComplaint?: (complaintId?: string) => void;
  onOpenAmenity?: (bookingId?: string) => void;
  onOpenRule?: (ruleId?: string) => void;
  onOpenNotice?: (noticeId?: string) => void;
  onOpenVisitor?: (visitorId?: string, type?: AppPushNotification['type']) => void;
  onOpenRecord?: (module: RecordModule, recordId: string) => void;
}): Notifications.Subscription {
  if (!isRemotePushAvailable()) {
    return { remove: () => undefined };
  }
  return Notifications.addNotificationResponseReceivedListener((response) => {
    openNotificationResponse(response, handlers);
  });
}

export function addNotificationReceivedListener(
  onReceived: (notification: AppPushNotification) => void
): Notifications.Subscription {
  if (!isRemotePushAvailable()) {
    return { remove: () => undefined };
  }
  return Notifications.addNotificationReceivedListener((notification) => {
    const parsed = parseAppPushNotification(extractNotificationContent(notification));
    if (parsed) {
      if (parsed.kind === 'visitor' && AppState.currentState === 'active') {
        void playVisitorNotificationSound(parsed.type);
      }
      onReceived(parsed);
    }
  });
}
