import type { CaseReport } from "./case-reports.js";

export const diplomacyCases: CaseReport[] = [
  {
    id: "iran-contra-israel-hostages",
    topics: ["Iran-Contra", "U.S. hostages in Lebanon"],
    title: "Arms through Israel, hostages in Lebanon",
    category: "Covert diplomacy",
    summary:
      "The Reagan administration used Israeli intermediaries in early arms transfers to Iran while seeking influence over groups holding Americans in Lebanon. The records show a policy that shifted over time, with officials disputing whether the exchanges amounted to trading arms for hostages.",
    theory:
      "How did an Israeli-facilitated channel intended to open relations with Iran become tied to the release of U.S. hostages in Lebanon?",
    sections: [
      {
        heading: "An intermediary channel",
        text: "In 1985, Israeli officials and private intermediaries helped move U.S.-origin weapons to Iran. The congressional investigation records an August shipment of 508 TOW missiles, an October shipment of 500 TOWs with U.S. acquiescence, and an unauthorized November shipment of 18 Israeli HAWK missiles. Reagan signed a finding on December 5, after the August transfer and before the November shipment; Congress criticized the administration’s authorization and notification practices.",
        sources: [1, 2],
      },
      {
        heading: "Hostages became part of the exchange",
        text: "The administration publicly framed the initiative as an effort to improve relations with Iran and encourage it to stop supporting terrorism. The congressional investigation found that arms shipments and hostage releases were linked in practice, while noting that the identity and influence of the captors varied. The record does not establish that Tehran controlled every captor or could guarantee all releases.",
        sources: [1, 2],
      },
      {
        heading: "Disputed purpose and limits",
        text: "Reagan denied that his policy was “arms for hostages,” though his 1987 statement acknowledged that the sequence could be interpreted that way. The congressional committees concluded that the arms sales and hostage releases had been linked in practice. These sources document the administration’s policy claims and the congressional finding; they do not establish a single, consistently followed bargain with all hostage-takers.",
        sources: [2, 3],
      },
    ],
    sources: [
      {
        title: "Congressional Iran-Contra committees · Report (1987)",
        url: "https://www.govinfo.gov/app/details/SERIALSET-13810_00_00-002-0433-0000",
      },
      {
        title:
          "Ronald Reagan Library · Address to the Nation on the Iran Arms and Contra Aid Controversy (March 4, 1987)",
        url: "https://www.reaganlibrary.gov/archives/speech/address-nation-iran-arms-and-contra-aid-controversy-0",
      },
      {
        title:
          "National Security Archive · Independent Counsel memorandum on Reagan criminal liability (1991)",
        url: "https://nsarchive.gwu.edu/document/34620-document-11-office-independent-counsel-cj-mixter-judge-walsh-criminal-liability",
      },
    ],
    related: ["iran-contra-reagan-diversion"],
  },
  {
    id: "iran-contra-reagan-diversion",
    topics: ["Iran-Contra", "Ronald Reagan"],
    title: "Reagan, the Contras and diverted proceeds",
    category: "Covert diplomacy",
    summary:
      "After Congress restricted U.S. military aid to the Contras, National Security Council staff organized continued support through private and foreign channels. Congressional investigators found that at least $3.8 million from Iran arms sales went to Contra assistance, while independent counsel could not prove Reagan knew of or authorized that diversion.",
    theory:
      "What did Reagan authorize about Iran and Contra policy, and what evidence establishes whether he knew arms-sale proceeds were diverted?",
    sections: [
      {
        heading: "A policy push during the funding ban",
        text: "The independent counsel found that Reagan encouraged and, in general terms, ordered support for the Contras during the period when the Boland Amendment barred specified U.S. assistance. Reagan also authorized arms sales to Iran despite the U.S. embargo. The counsel distinguished these established policy decisions from proof that Reagan knew the details of North’s covert resupply network.",
        sources: [1, 2],
      },
      {
        heading: "Money moved between covert efforts",
        text: "The congressional committees concluded that at least $3.8 million of $16.1 million in Iran arms-sale proceeds was used for Contra assistance. Those sales had been authorized for the Iranian initiative, not Contra support. The committees described the diversion as unauthorized and contrary to the restrictions governing Contra aid; witnesses disagreed about how much was intended for the Contras and who controlled the remaining funds.",
        sources: [2],
      },
      {
        heading: "What investigators could not establish",
        text: "Independent Counsel Lawrence Walsh reported no credible evidence that Reagan violated a criminal statute and could not prove that he authorized or knew of the diversion. Reagan publicly denied authorizing or knowing of it. The record therefore supports findings about his broad Contra policy and Iran arms authorization, but leaves his knowledge of the proceeds transfer unproven.",
        sources: [1, 3],
      },
    ],
    sources: [
      {
        title:
          "Lawrence Walsh · Independent Counsel final report, executive summary",
        url: "https://irp.fas.org/offdocs/walsh/execsum.htm",
      },
      {
        title:
          "Congressional Iran-Contra committees · Report (1987), mirror at Covert Council",
        url: "https://www.govinfo.gov/app/details/SERIALSET-13810_00_00-002-0433-0000",
      },
      {
        title:
          "Ronald Reagan Library · Address to the Nation on the Iran Arms and Contra Aid Controversy (March 4, 1987)",
        url: "https://www.reaganlibrary.gov/archives/speech/address-nation-iran-arms-and-contra-aid-controversy-0",
      },
    ],
    related: ["iran-contra-israel-hostages"],
  },
];
