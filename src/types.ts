export type Lang = 'en' | 'hi' | 'hinglish' | 'ta';
export type Slot = 'morning' | 'afternoon' | 'evening';
export type Reason = 'CUSTOMER_NOT_REACHABLE' | 'ADDRESS_ISSUE' | 'FUTURE_DELIVERY_REQUESTED' | 'CUSTOMER_REFUSED' | 'COD_NOT_READY';
export type Action = 'address' | 'payment-mode' | 'reattempt' | 'rto' | 'opt-out';

/** Where a conversation is in its life. `outcome` says what was achieved; `status` says who acts next. */
export type Status =
  | 'waiting'        // agent spoke last, customer has never replied
  | 'active'         // customer is talking to the agent
  | 'confirming'     // agent read the outcome back and waits for a yes
  | 'awaiting_slot'  // address or payment is saved, only the delivery slot is open
  | 'syncing'        // customer confirmed, TMS write still being retried
  | 'needs_human'    // queued for the NDR desk
  | 'human'          // a desk member has taken over; the agent is silent
  | 'resolved' | 'closed' | 'opted_out';

export type Outcome = 'reattempt' | 'address_update' | 'prepaid' | 'rto' | 'opt_out' | 'close_politely' | 'no_reply';

export interface AddressParts { line1?: string; landmark?: string; pincode?: string }
export interface Address { line1: string; landmark?: string; city: string; pincode: string }
export interface Booking { date: string; slot: Slot }

/** What the customer has told us so far, before it is complete enough to read back. */
export interface Draft extends AddressParts { date?: string; slot?: Slot; prepaid?: boolean; landmarkAsked?: boolean; houseAsked?: boolean; addressOk?: boolean }

/** A complete outcome the agent has read back. Nothing reaches the TMS until the customer says yes to it. */
export interface Pending { rto?: { reason: string }; address?: Address; prepaid?: boolean; booking?: Booking }

export interface Message { id: string; at: string; from: 'agent' | 'customer' | 'human'; text: string; via?: 'voice' }

export interface TimelineEvent { at: string; type: string; detail: string; actor: 'tms' | 'agent' | 'customer' | 'ops' | 'system' }

export interface Shipment {
  key: string; tenant: string; awb: string; ndrId: string; brand: string; reason: Reason; remark: string;
  attemptNo: number; attemptedAt: string; paymentMode: string; codAmount: number; item: string;
  customer: { name: string; phoneLast4: string; phoneHash: string; lang: Lang | null };
  address: Address; open: boolean;
  /** What we know the TMS already holds: the local half of double-booking protection. */
  applied: { address?: Address; prepaid?: string; booking?: Booking; rto?: boolean; optOut?: boolean };
  seq: number; conversationId?: string; timeline: TimelineEvent[];
}

export interface Conversation {
  id: string; token: string; source: 'live' | 'demo' | 'simulated' | 'eval'; shipmentKey: string;
  brand: string; reason: Reason; lang: Lang; status: Status; outcome: Outcome | null;
  draft: Draft; pending: Pending | null; confused: number; reschedules: number; pinRejects: number;
  messages: Message[]; reminderSent: boolean; voice: 'none' | 'ringing' | 'answered' | 'missed';
  createdAt: string; lastAgentAt: string; lastCustomerAt: string | null; resolvedAt: string | null;
  handoffReason: string | null; takenBy: string | null;
  cost: { outbound: number; llmCalls: number; llmUsd: number };
}

export interface OutboxItem {
  id: string; shipmentKey: string; conversationId: string | null; action: Action; payload: Record<string, unknown>;
  state: 'pending' | 'done' | 'rejected'; attempts: number; createdAt: string; actor: 'agent' | 'ops'; error?: string;
}
