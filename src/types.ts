import type { Meaning } from './learn.ts';
import type { Request } from './situations.ts';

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
export interface Draft extends AddressParts { date?: string; slot?: Slot; prepaid?: boolean; landmarkAsked?: boolean; houseAsked?: boolean; addressOk?: boolean; newAddress?: boolean; landmarkNamed?: boolean }

/** A complete outcome the agent has read back. Nothing reaches the TMS until the customer says yes to it. */
export interface Pending { rto?: { reason: string }; address?: Address; prepaid?: boolean; booking?: Booking }

/** What the customer says happened at the failed visit, set against the courier's reason. */
export type Claim = 'no_visit' | 'no_call' | 'was_home' | 'not_refused' | 'had_cash' | 'not_rescheduled' | 'not_what_happened';
export interface Account { verdict: 'disputes' | 'agrees' | 'unclear'; claims: Claim[]; admits: boolean }

export interface Message { id: string; at: string; from: 'agent' | 'customer' | 'human'; text: string; via?: Via }
/** How it reached us, when not on the chat page: spoken there, by SMS, or by keys pressed in a phone call. */
export type Via = 'voice' | 'sms' | 'call';

export interface TimelineEvent { at: string; type: string; detail: string; actor: 'tms' | 'agent' | 'customer' | 'ops' | 'system' }

export interface Shipment {
  key: string; tenant: string; awb: string; ndrId: string; brand: string; reason: Reason; remark: string;
  attemptNo: number; attemptedAt: string; paymentMode: string; codAmount: number; item: string;
  customer: { name: string; phoneLast4: string; phoneHash: string; lang: Lang | null };
  address: Address; open: boolean;
  /** Where the failed visit was: city and sorting district. A corrected address may move the parcel elsewhere. */
  visitArea?: string;
  /** What we know the TMS already holds: the local half of double-booking protection. */
  applied: { address?: Address; prepaid?: string; booking?: Booking; rto?: boolean; optOut?: boolean };
  seq: number; conversationId?: string; timeline: TimelineEvent[];
}

export interface Conversation {
  /** The question before a booked visit (check.ts): for which slot, when it was asked, and what they said. */
  check?: { date: string; slot: Slot; at: string; answer: 'ready' | 'change' | 'no_cash' | null };
  id: string; token: string; source: 'live' | 'demo' | 'simulated' | 'eval'; shipmentKey: string;
  brand: string; reason: Reason; lang: Lang; status: Status; outcome: Outcome | null;
  draft: Draft; pending: Pending | null; confused: number; reschedules: number; pinRejects: number;
  messages: Message[]; reminderSent: boolean; voice: 'none' | 'ringing' | 'answered' | 'missed';
  createdAt: string; lastAgentAt: string; lastCustomerAt: string | null; resolvedAt: string | null;
  account?: Account;
  /** Answer to "did our delivery partner call you or come to your door?", asked once the outcome is safely saved. */
  visit?: { answer: 'yes' | 'no' | 'unsure' | null; asked: boolean };
  /** A standing request for the courier. It travels in the TMS note of the booking. */
  request?: Request;
  /** What a cash customer will hand over, so the courier can bring the change. */
  tender?: number;
  /** Small wishes for the courier (ids from words/courier.ts), and the exact spot of the door. Both travel in the same note. */
  notes?: string[]; pin?: { lat: number; lon: number; code: string };
  /** They were told how to ask for a day beyond the booking window; `wanted` is the day they named. */
  laterOffered?: boolean; wanted?: string;
  noCalls?: boolean; complaint?: boolean;
  /** Ids of the last SMS messages, because a provider may deliver one twice. */
  heard?: string[];
  /** Someone is at the door and could not say the door word. */
  atDoor?: boolean;
  /** Something the hub must hear by phone, because the courier's note no longer fits. */
  hub?: string;
  /** The time offered first, chosen by learn.ts. Only a button: it is read and confirmed like anything else. */
  hint?: Booking & { notes: string[]; habit: boolean };
  /** Words we did not know, and what the customer turned out to mean. */
  puzzle?: { phrase: string; means?: Meaning; used?: boolean };
  /** The secret part of the link for whoever is at home. Made when somebody asks for it. */
  home?: string;
  handoffReason: string | null; takenBy: string | null;
  cost: { outbound: number; llmCalls: number; llmUsd: number };
}

export interface OutboxItem {
  id: string; shipmentKey: string; conversationId: string | null; action: Action; payload: Record<string, unknown>;
  state: 'pending' | 'done' | 'rejected'; attempts: number; createdAt: string; actor: 'agent' | 'ops'; error?: string;
  /** Replaced by a newer choice after it had been sent at least once, so it may still land. The TMS is read back this many more times, next at `at`. */
  recheck?: { left: number; at: string };
  /** Sent again because an older write landed last. The customer already heard the right thing. */
  repair?: boolean;
}
