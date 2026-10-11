/**
 * Rows of the report-style orders table, built from the rows of one imported
 * file. Client-safe (no server imports).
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

/** Rows of an imported file. */
export function rowsFromRecords(records: OrderRecord[]): OrderReportRow[] {
  return records.map((r) => ({
    orderNumber: r.orderNumber,
    orderUrl: r.url,
    icc: r.icc,
    lineNumber: r.lineNumber,
    customerName: r.customerName,
    customerUrl: salesforceRecordUrl(r.url, r.customerSfId),
    orderType: r.orderType,
    withPortability: r.withPortability,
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
