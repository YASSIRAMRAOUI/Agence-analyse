/**
 * Columns of the "Commandes Distributeur" report, in the report's order,
 * by the label Salesforce prints in the header. Shared by the parser and by
 * the report-style table (client-safe: no imports).
 */
export const ORDER_COLUMNS = {
  orderNumber: "Numéro de commande",
  icc: "Souscription: ICC",
  lineNumber: "Souscription: Numéro de la ligne",
  customer: "Compte Client: Compte Client",
  orderType: "Type de la commande",
  withPortability: "Avec portabilité",
  agency: "Partenaire: Compte Client",
  offer: "Offre",
  subscriptionOffer: "Offre Souscription",
  offerFamily: "InwiB2C_Type_Offer",
  offerType: "Souscription: Type de l'offre",
  status: "Statut",
  startDate: "Date de début de la commande",
  paymentMode: "Mode de paiement",
  transactionCode: "Code de transaction",
  amount: "Total Montant",
  createdBy: "Créé par",
  migrationType: "Type de migration",
} as const;

export type OrderColumnKey = keyof typeof ORDER_COLUMNS;
