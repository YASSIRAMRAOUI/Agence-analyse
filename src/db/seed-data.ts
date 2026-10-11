/**
 * Reference data of a new database (see ./seed.ts): the agencies the user
 * follows and the forfaits list, as the user gave them. Edited afterwards in
 * the app, never from here.
 */

export const SEED_AGENCIES: readonly { code: string; name: string }[] = [
  { code: "CPD06B0868", name: "ATLAS" },
  { code: "CPD06B1349", name: "BENINSAR" },
  { code: "CPD06B1398", name: "ERRACHIDIA" },
  { code: "CPD06B1425", name: "GUERCIF" },
  { code: "CPD06B1793", name: "MONT FLEURI" },
  { code: "CPD06I1833", name: "NADOR" },
  { code: "CPD06B0441", name: "ROUAMEZINE" },
];

/** Offer, then its lines: [désignation as the daily report prints it, forfait]. */
const FORFAITS: Record<string, readonly (readonly [string, string | null])[]> = {
  PSP: [
    ["Forfait 11h + 11Go", "99"],
    ["Forfait 1H + 11Go", "49"],
    ["Forfait 1H + 25Go + WhatsApp Illimité", "99"],
    ["Forfait 1H + 2Go + Illimité RS + inwi", "49"],
    ["Forfait 20H + 12Go", "149"],
    ["Forfait 2h + 15 Go + Illimité RS", "99"],
    ["Forfait 30j 49dhs 1h+11GO+WA", "49"],
    ["Forfait 30j 49dhs RS", "49"],
    ["Forfait 30j 99dhs 11h+11GO+inwi", "99"],
    ["Forfait 3H + 33Go", "149"],
    ["Forfait 4H + 44Go", "199"],
    ["Forfait 4H+2GO Appels illimités", "49"],
    ["Forfait 5H + 18Go + WhatsApp Illimité", "99"],
    ["Forfait illimite Appels + 100Go", "499"],
    ["Forfait Illimité inwi 11h+11Go", "99"],
    ["Forfait Illimite national + 25 Go", "199"],
    ["Forfait Illimite national +50Go", "249"],
    ["Forfait 149dhs appels", "149"],
    ["FFT SL 119dhs", "119"],
    ["Forfait 30j 49dhs 4h+2GO+inwi", "49"],
    ["Forfait 17H + 17Go + WhatsApp Illimité", "149"],
    ["Forfait 17h + 17GO + illimité vers inwi", "149"],
    ["Forfait 30j 99dhs 1H+25Go+WA", "99"],
    ["Forfait 30j 99dhs RS", "99"],
    ["Forfait 30j 99dhs 11h+11GO+WA", "99"],
    ["Forfait 30j 99dhs 5H+18Go+WA", "99"],
    ["Forfait FLEXI 49dh 11GO+1H", "49"],
    ["Forfait FLEXI 49dh RS", "49"],
    ["Forfait FLEXI 49dh 4h+2GO", "49"],
    ["Forfait illimité inwi 549dhs", "549"],
    ["Forfait illimité inwi 349dhs", "349"],
    ["Forfait Illimite national +60Go", "249"],
    ["Forfait Illimite national + 35Go", "199"],
    ["Forfait 99dh 30Go 1H", "99"],
    ["Forfait 4H + 40Go", "149"],
    ["Forfait 99Dhs 12H+12Go+inwi", "99"],
    ["Forfait 149Dhs 18h + 18Go+WA+inwi", "149"],
    ["Forfait 199Dhs 55Go+5H+WA", "199"],
    ["Forfait 249Dhs + TOD", "249"],
    ["Forfait 69 dh Réseaux sociaux", "69"],
  ],
  IDAR: [
    ["Idar Duo 199 dhs", "IDAR 199"],
    ["Idar Duo 249 dhs", "IDAR 249"],
    ["Idar Duo 349 dhs", "IDAR 349"],
  ],
  "5G": [
    ["5G iDAR 50 Mbps", "299"],
    ["5G iDAR 100 Mbps", "349"],
    ["5G i-DAR 50 Mbps", "299"],
    ["5G i-DAR 100 Mbps", "349"],
  ],
  FTTH: [
    ["20 Mega - 50 Mega pendant 3 mois", "20 Mega"],
    ["50 Mega - 100 Mega pendant 3 mois", "50 Mega"],
    ["Offre FTTH 20 Mbps", "20 Mega"],
    ["Offre FTTH 100 Mbps", "100 Mega"],
    ["Offre FTTH 50 Mbps", "50 Mega"],
    ["100 Mega - 200 Mega pendant 3 mois", "100 Mega"],
    ["Offre FTTH 200 Mbps", "200 Mega"],
    ["20 Mega 50 Mega pendant 3 mois", "20 Mega"],
    ["50 Mega 100 Mega pendant 3 mois", "50 Mega"],
    ["100 Mega 200 Mega pendant 3 mois", "100 Mega"],
    ["Offre FTTH 1 Gbps", "949"],
  ],
  ADSL: [
    ["ADSL XTRA by inwi Jusqu'à 20 Mega", "ADSL"],
    ["Offre ADSL essentiel", "149"],
    ["Offre ADSL confort", "199"],
  ],
  "Prépayé": [
    ["Offre TicTac Sim Seule", "Tic Tac"],
    ["SIM 4G + 5 Go", "SIM 4G + 5 Go"],
    ["Offre Dealer Sim Seule", "SIM Dealer"],
    ["Vacay-wifi by inwi", "Vacay-wifi by inwi"],
    ["Vacay-wifi by inwi +terminal", "Vacay-wifi by inwi"],
    ["Offre TicTac Sim+Terminal", "Terminal"],
    ["Vacaywifi by inwi", "Vacay-wifi by inwi"],
    ["Vacaywifi by inwi +terminal", "Vacay-wifi by inwi"],
  ],
  Service: [
    ["Pack Internet Direct", null],
    ["Pack de dépannage", null],
  ],
};

export const SEED_FORFAITS: readonly { designation: string; type: string; plan: string | null }[] = Object.entries(FORFAITS).flatMap(
  ([type, lines]) => lines.map(([designation, plan]) => ({ designation, type, plan })),
);
