/**
 * Rows of the report-style orders table, built either from stored orders or
 * from the rows of one imported file. Client-safe (no server imports).
 */
import type { OrderRecord } from "./report";

export interface OrderReportRow {
  orderNumber: string;
  orderUrl: string | null;
  icc: string | null;
  lineNumber: string | null;
  customerName: string | null;
  customerUrl: string | null;
  orderType: string | null;
  withPortability: boolean | null;
  /** Agency page in the app, when the agency is known. */
  agencyId: number | null;
  /** Partner label as printed in the report. */
  agencyLabel: string | null;
  offer: string | null;
  subscriptionOffer: string | null;
  offerFamily: string | null;
  offerType: string | null;
  status: string | null;
  startDate: string;
  paymentMode: string | null;
  transactionCode: string | null;
  amountCents: number | null;
  createdBy: string | null;
  migrationType: string | null;
  /** No longer listed in the latest export of its day. */
  removed: boolean;
}

/** URL of another Salesforce record, built from a record URL of the same site. */
export function salesforceRecordUrl(sampleUrl: string | null | undefined, recordId: string | null | undefined): string | null {
  if (!sampleUrl || !recordId) return null;
  return sampleUrl.replace(/[^/]+$/, recordId);
}

export interface StoredOrderRow {
  orderNumber: string;
  url: string | null;
  icc: string | null;
  lineNumber: string | null;
  customerName: string | null;
  customerSfId: string | null;
  orderType: string | null;
  withPortability: boolean | null;
  agencyId: number | null;
  agencyLabel: string | null;
  agencyName: string | null;
  offer: string | null;
  subscriptionOffer: string | null;
  offerFamily: string | null;
  offerType: string | null;
  status: string | null;
  startDate: string;
  paymentMode: string | null;
  transactionCode: string | null;
  amountCents: number | null;
  sellerName: string | null;
  migrationType: string | null;
  removed: boolean;
}

export function rowsFromOrders(orders: StoredOrderRow[]): OrderReportRow[] {
  return orders.map((o) => ({
    orderNumber: o.orderNumber,
    orderUrl: o.url,
    icc: o.icc,
    lineNumber: o.lineNumber,
    customerName: o.customerName,
    customerUrl: salesforceRecordUrl(o.url, o.customerSfId),
    orderType: o.orderType,
    withPortability: o.withPortability,
    agencyId: o.agencyId,
    agencyLabel: o.agencyLabel ?? o.agencyName,
    offer: o.offer,
    subscriptionOffer: o.subscriptionOffer,
    offerFamily: o.offerFamily,
    offerType: o.offerType,
    status: o.status,
    startDate: o.startDate,
    paymentMode: o.paymentMode,
    transactionCode: o.transactionCode,
    amountCents: o.amountCents,
    createdBy: o.sellerName,
    migrationType: o.migrationType,
    removed: o.removed,
  }));
}

/** Rows of an imported file; `agencyIdOf` links partners to their agency page. */
export function rowsFromRecords(
  records: OrderRecord[],
  agencyIdOf: (record: OrderRecord) => number | null = () => null,
): OrderReportRow[] {
  return records.map((r) => ({
    orderNumber: r.orderNumber,
    orderUrl: r.url,
    icc: r.icc,
    lineNumber: r.lineNumber,
    customerName: r.customerName,
    customerUrl: salesforceRecordUrl(r.url, r.customerSfId),
    orderType: r.orderType,
    withPortability: r.withPortability,
    agencyId: agencyIdOf(r),
    agencyLabel: r.agencyLabel,
    offer: r.offer,
    subscriptionOffer: r.subscriptionOffer,
    offerFamily: r.offerFamily,
    offerType: r.offerType,
    status: r.status,
    startDate: r.startDate,
    paymentMode: r.paymentMode,
    transactionCode: r.transactionCode,
    amountCents: r.amountCents,
    createdBy: r.createdBy,
    migrationType: r.migrationType,
    removed: false,
  }));
}
