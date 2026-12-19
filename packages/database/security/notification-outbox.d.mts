export type NotificationClaim =
  | { kind: "leased"; deliveryId: string; leaseToken: string; attempt: number }
  | { kind: "dead_letter"; deliveryId: string }
  | { kind: "deferred" };
export function planNotificationEvent(
  pool: unknown,
  tenant: string,
): Promise<{ kind: "planned"; deliveryCount: number } | null>;
export function claimNotificationDelivery(
  pool: unknown,
  tenant: string,
  options?: { leaseMs?: number },
): Promise<NotificationClaim | null>;
export function finishNotificationDelivery(
  pool: unknown,
  tenant: string,
  deliveryId: string,
  leaseToken: string,
  options?: { outcome?: "delivered" | "retry" },
): Promise<boolean>;
export function processNotificationDelivery(
  pool: unknown,
  tenant: string,
): Promise<boolean>;
