import type { CaseReport } from "./case-reports.js";

const osloDeclaration = {
  title:
    "Israel and the PLO · Declaration of Principles, Article V and Annex I (1993)",
  url: "https://www.un.org/unispal/en/document/auto-insert-180015",
};

export const israelCases: CaseReport[] = [
  {
    id: "camp-david-jerusalem",
    topics: ["Camp David Accords", "Jerusalem"],
    title: "Two meanings of an undivided Jerusalem",
    category: "Israeli politics",
    summary:
      "On the day Egypt and Israel signed the Camp David Accords, both leaders wrote to Jimmy Carter about keeping Jerusalem together. They disagreed on who should govern it.",
    theory:
      "Did a shared commitment to keeping Jerusalem whole amount to an agreement on sovereignty?",
    sections: [
      {
        heading: "What the leaders signed",
        text: "On 17 September 1978, Egyptian President Anwar Sadat and Israeli Prime Minister Menachem Begin signed a framework for peace after talks with US President Jimmy Carter. It called for Israeli forces to withdraw from Sinai and proposed up to five years of transitional government in the West Bank and Gaza. To find each leader’s position on Jerusalem, we have to turn to their separate letters.",
        sources: [1, 2],
      },
      {
        heading: "Sadat’s proposal for a joint council",
        text: "Sadat claimed Arab sovereignty over what he called “Arab Jerusalem.” He also proposed that equal numbers of Arab and Israeli members sit on a council overseeing essential services across the city. He wanted free access to holy sites and suggested that each faith could administer its own. In his account, people could share a city while living under different political authorities.",
        sources: [2],
      },
      {
        heading: "Begin’s argument from Israeli law",
        text: "Begin cited legislation passed by the Knesset in 1967 and a subsequent government decree. In his account, Jerusalem formed a single city under Israeli authority and served as Israel’s capital. Carter told Sadat he would forward the Egyptian letter to Begin and referred back to earlier US statements. His reply records no acceptance of either proposal.",
        sources: [2],
      },
      {
        heading: "The question that returned at Oslo",
        text: "The two leaders attached different meanings to unity. Sadat applied it to municipal services. Begin applied it to the capital of a state. Fifteen years later, Israel and the Palestine Liberation Organization explicitly placed Jerusalem on the agenda for future negotiations in Article V of the Oslo declaration.",
        sources: [2, 3],
      },
    ],
    sources: [
      {
        title:
          "Egypt and Israel · A Framework for Peace in the Middle East (1978)",
        url: "https://www.un.org/unispal/en/document/auto-insert-210245",
      },
      {
        title:
          "Sadat, Begin and Carter · Camp David correspondence on Jerusalem (1978)",
        url: "https://www.un.org/unispal/en/document/auto-insert-205343",
      },
      osloDeclaration,
    ],
    related: ["oslo-nobel"],
  },
  {
    id: "oslo-nobel",
    topics: ["Oslo Accords", "Nobel Peace Prize"],
    title: "Why the Nobel came before a final peace deal",
    category: "Israeli politics",
    summary:
      "The 1994 Peace Prize went to Yasser Arafat, Shimon Peres and Yitzhak Rabin while Jerusalem, borders and refugees were still open questions. The committee had a goal for the years ahead.",
    theory:
      "Was the Nobel Committee trying to influence what happened next in the Oslo negotiations?",
    sections: [
      {
        heading: "Two different promises of recognition",
        text: "On 9 September 1993, Yasser Arafat wrote to Israeli Prime Minister Yitzhak Rabin on behalf of the Palestine Liberation Organization (PLO). The PLO recognized Israel’s right to exist in peace and security and renounced terrorism and violence. Rabin’s reply recognized the PLO as the representative of the Palestinian people and agreed to negotiations. The letter left Palestinian statehood open.",
        sources: [1],
      },
      {
        heading: "A deadline to begin talks",
        text: "Four days later in Washington, Shimon Peres signed the Declaration of Principles for Israel and Mahmoud Abbas signed for the PLO. Under Article V, the five-year transition would begin when Israeli forces withdrew from Gaza and the Jericho area. Talks on permanent arrangements had to start by the beginning of year three. The two sides still had to negotiate borders, refugees, settlements, security and Jerusalem.",
        sources: [2],
      },
      {
        heading: "A vote in a city still in dispute",
        text: "Jerusalem shows how the negotiators separated practical decisions from sovereignty. Annex I gave Palestinian residents of Jerusalem the right to take part in the election process, with details to be agreed by both sides. The accompanying minutes excluded Jerusalem from the interim council’s jurisdiction. A resident could have a voice in electing that council even while the city remained outside its authority.",
        sources: [2],
      },
      {
        heading: "The committee’s stated ambition",
        text: "On 14 October 1994, the Norwegian Nobel Committee credited Arafat, Peres and Rabin with reaching the Oslo Accords and taking steps to implement them. It also explicitly hoped the award would encourage Israelis and Palestinians working toward lasting peace. That gives us evidence of the committee’s intent. Whether the prize changed anyone’s bargaining position is a separate question the announcement cannot answer.",
        sources: [3],
      },
    ],
    sources: [
      {
        title: "Arafat and Rabin · Letters of mutual recognition (1993)",
        url: "https://peacemaker.un.org/sites/default/files/document/files/2024/05/israel-plo20mutual20recognition.pdf",
      },
      osloDeclaration,
      {
        title: "Norwegian Nobel Committee · Peace Prize announcement (1994)",
        url: "https://www.nobelprize.org/prizes/peace/1994/press-release/",
      },
    ],
    related: ["camp-david-jerusalem"],
  },
];
