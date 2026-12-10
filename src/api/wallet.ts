// CARE Wallet data layer (D-032). Staff helpers talk to the wallet/charge/refund/poll routes;
// portal helpers talk to the self-scoped /me/* wallet + notification routes. Both go through the
// shared `api` client (bearer token attached). Responses are snake_case; we map to camelCase here.
import { api } from "./client";

// --------------------------------------------------------------------------- //
// Types (camelCase view models)
// --------------------------------------------------------------------------- //
export type TxnType = "TOPUP" | "CHARGE" | "REFUND";
export type RequestStatus = "PENDING" | "APPROVED" | "DECLINED" | "CANCELLED";

export interface WalletTxn {
  txnId: number; txnType: TxnType; amountUsd: number; balanceAfterUsd: number;
  relatedPaymentId: number | null; note: string | null; createdAt: string;
}
export interface WalletView {
  passengerId: number; passengerName?: string; balanceUsd: number; transactions: WalletTxn[];
}
export interface PaymentRequest {
  requestId: number; groupId: number; groupName?: string; passengerId: number; passengerName?: string;
  amountUsd: number; paymentType: "PAYMENT" | "REFUND"; status: RequestStatus;
  createdAt: string; resolvedAt: string | null; resultPaymentId?: number | null;
}
export interface Notification {
  notificationId: number; kind: string; title: string; body: string | null;
  relatedRequestId: number | null; isRead: boolean; createdAt: string;
}

type Raw = Record<string, any>;
const toTxn = (t: Raw): WalletTxn => ({
  txnId: t.txn_id, txnType: t.txn_type, amountUsd: t.amount_usd, balanceAfterUsd: t.balance_after_usd,
  relatedPaymentId: t.related_payment_id ?? null, note: t.note ?? null, createdAt: t.created_at,
});
const toWallet = (d: Raw): WalletView => ({
  passengerId: d.passenger_id, passengerName: d.passenger_name, balanceUsd: d.balance_usd,
  transactions: (d.transactions ?? []).map(toTxn),
});
const toRequest = (r: Raw): PaymentRequest => ({
  requestId: r.request_id, groupId: r.group_id, groupName: r.group_name, passengerId: r.passenger_id,
  passengerName: r.passenger_name, amountUsd: r.amount_usd, paymentType: r.payment_type, status: r.status,
  createdAt: r.created_at, resolvedAt: r.resolved_at ?? null, resultPaymentId: r.result_payment_id ?? null,
});
const toNotification = (n: Raw): Notification => ({
  notificationId: n.notification_id, kind: n.kind, title: n.title, body: n.body ?? null,
  relatedRequestId: n.related_request_id ?? null, isRead: n.is_read, createdAt: n.created_at,
});

// --------------------------------------------------------------------------- //
// Staff
// --------------------------------------------------------------------------- //
export async function getWallet(passengerId: number): Promise<WalletView> {
  const r = await api.get<{ data: Raw }>(`/wallets/${passengerId}`);
  return toWallet(r.data);
}
export const staffTopUp = (passengerId: number, amountUsd: number, note?: string) =>
  api.post(`/wallets/${passengerId}/topup`, { amount_usd: amountUsd, note });

export const createWalletCharge = (groupId: number, passengerId: number, amountUsd: number) =>
  api.post<{ request_id: number; status: RequestStatus }>(`/groups/${groupId}/wallet-charge`, { passenger_id: passengerId, amount_usd: amountUsd });

export const walletRefund = (groupId: number, passengerId: number, amountUsd: number) =>
  api.post(`/groups/${groupId}/wallet-refund`, { passenger_id: passengerId, amount_usd: amountUsd });

export async function getPaymentRequest(requestId: number): Promise<PaymentRequest> {
  const r = await api.get<{ data: Raw }>(`/payment-requests/${requestId}`);
  return toRequest(r.data);
}
export const cancelPaymentRequest = (requestId: number) =>
  api.post(`/payment-requests/${requestId}/cancel`);

// --------------------------------------------------------------------------- //
// Portal (self-scoped)
// --------------------------------------------------------------------------- //
export async function getMyWallet(): Promise<WalletView> {
  const r = await api.get<{ data: Raw }>("/me/wallet");
  return toWallet(r.data);
}
export const topUpMyWallet = (amountUsd: number) =>
  api.post<{ balance_usd: number }>("/me/wallet/topup", { amount_usd: amountUsd });

export async function getMyPaymentRequests(): Promise<PaymentRequest[]> {
  const r = await api.get<{ data: Raw[] }>("/me/payment-requests");
  return r.data.map(toRequest);
}
export const approveRequest = (requestId: number) =>
  api.post<{ balance_usd: number }>(`/me/payment-requests/${requestId}/approve`);
export const declineRequest = (requestId: number) =>
  api.post(`/me/payment-requests/${requestId}/decline`);

export async function getMyNotifications(): Promise<{ unread: number; items: Notification[] }> {
  const r = await api.get<{ unread: number; data: Raw[] }>("/me/notifications");
  return { unread: r.unread, items: r.data.map(toNotification) };
}
export const markNotificationRead = (id: number) => api.post(`/me/notifications/${id}/read`);
export const markAllNotificationsRead = () => api.post("/me/notifications/read-all");
