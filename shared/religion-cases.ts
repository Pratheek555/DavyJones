import type { CaseReport } from "./case-reports.js";

export const religionCases: CaseReport[] = [
  {
    id: "vatican-cuba",
    topics: ["Pope Francis", "Cuban thaw"],
    title: "The papal letters behind the U.S.–Cuba thaw",
    category: "Religion & power",
    summary:
      "U.S. and Cuban negotiators had already met in Canada when Francis wrote to Barack Obama and Raúl Castro. His letters urged both presidents to act on prisoners held in each country.",
    theory:
      "Did Francis bring Washington and Havana to the table, or did he help two governments already in talks find a way past the prisoner dispute?",
    sections: [
      {
        heading: "The first meeting was in Canada",
        text: "On December 17, 2014, Obama publicly thanked Francis for helping the United States and Cuba turn a corner. A White House briefing that day put the tribute in perspective. U.S. officials dated the first face-to-face talks in this round of negotiations to June 2013 in Canada. The two governments had a private channel more than a year before their delegations met at the Vatican.",
        sources: [1, 2, 3],
      },
      {
        heading: "What Francis asked of each president",
        text: "The Vatican confirmed that Francis wrote to both presidents about prisoners and hosted their delegations in October 2014. Its public statement left the prisoners unnamed. Obama supplied the details. Washington wanted Cuba to release Alan Gross, an American development contractor held for five years. Havana wanted three Cuban agents who had spent more than fifteen years in U.S. custody to come home.",
        sources: [2, 3],
      },
      {
        heading: "Two releases on the same day",
        text: "The terms mattered. Cuba released Gross on humanitarian grounds. In a separate exchange, the United States freed the three Cuban agents and Cuba released a person who had supplied intelligence to Washington. That distinction disappears in a simple story of a three-for-one swap for Gross. Obama said he and Castro had spoken the day before the announcement to finalize the arrangements.",
        sources: [2],
      },
      {
        heading: "Where the paper trail ends",
        text: "The letters and the October meeting put Francis inside the negotiations. The public accounts leave open who proposed the two separate arrangements and whether either president would have accepted them without him. The governments set July 20, 2015, for restoring diplomatic relations and permanent missions. The U.S. trade embargo remained a separate question for Congress.",
        sources: [1, 2, 3, 4],
      },
    ],
    sources: [
      {
        title:
          "White House · Briefing on the negotiations and Alan Gross’s release, December 17, 2014",
        url: "https://obamawhitehouse.archives.gov/the-press-office/2014/12/17/background-conference-call-policy-changes-cuba-and-release-alan-gross",
      },
      {
        title:
          "Barack Obama · Statement on Cuba policy changes, December 17, 2014",
        url: "https://obamawhitehouse.archives.gov/the-press-office/2014/12/17/statement-president-cuba-policy-changes",
      },
      {
        title: "Holy See · Secretariat of State communiqué, December 17, 2014",
        url: "https://press.vatican.va/content/salastampa/it/bollettino/pubblico/2014/12/17/0968/02096.html",
      },
      {
        title:
          "White House · Presidential letter on restoring diplomatic relations, July 1, 2015",
        url: "https://obamawhitehouse.archives.gov/the-press-office/2015/07/01/presidential-letter-re-establishing-diplomatic-relations-and-permanent-0",
      },
    ],
    related: ["poland-solidarity"],
  },
  {
    id: "poland-solidarity",
    topics: ["Pope John Paul II", "Solidarity (Polish trade union)"],
    title: "From a Warsaw Mass to the Gdańsk shipyard",
    category: "Religion & power",
    summary:
      "Millions turned out for John Paul II’s visit to Poland in 1979. A year later, shipyard workers kept striking even after the government offered higher pay. What connected those crowds?",
    theory:
      "Did the pope’s visit give workers the confidence to challenge one-party rule, and how much of Solidarity’s strategy can we trace to the Vatican?",
    sections: [
      {
        heading: "A crowd could see its own size",
        text: "In Warsaw’s Victory Square on June 2, 1979, John Paul II spoke about the destruction of the city in 1944 and prayed for the renewal of his homeland. Poland’s Institute of National Remembrance sees political significance in the turnout across the visit. Millions of people had a chance to see how many others shared their convictions. The homily itself gave no instructions for organizing a strike.",
        sources: [1, 2],
      },
      {
        heading: "Why a pay rise could no longer end the strike",
        text: "A rise in food prices on July 1, 1980, set off strikes across Poland. Opposition groups were already circulating uncensored publications that helped workers organize. By August, a committee representing multiple workplaces in Gdańsk had drawn up 21 demands. The government offered higher wages, but the strikers held out for independent unions, freedom from censorship and the release of political prisoners. Those demands reveal who set the agenda.",
        sources: [2, 3],
      },
      {
        heading: "The pope welcomed a union that already existed",
        text: "On January 15, 1981, John Paul II greeted Lech Wałęsa and a Solidarity delegation. Representatives of Poland’s communist government were in the room too. The pope praised the workers and welcomed the approval of the union’s statutes the previous November. The speech documents a public endorsement. The earlier strike committee records put the work of building the union in Polish hands.",
        sources: [3, 4],
      },
      {
        heading: "From underground organizing to the 1989 elections",
        text: "Martial law drove Solidarity underground in 1981. Polish émigrés and Western labor organizations helped it survive. In 1989, the union negotiated with the government and won a decisive victory in partially free elections. The 1979 pilgrimage helps explain a moment of shared confidence. To explain how that confidence became political power, the record leads back to the workers who built an organization capable of surviving repression.",
        sources: [2, 3, 5],
      },
    ],
    sources: [
      {
        title: "John Paul II · Homily in Victory Square, Warsaw, June 2, 1979",
        url: "https://www.vatican.va/content/john-paul-ii/en/homilies/1979/documents/hf_jp-ii_hom_19790602_polonia-varsavia.html",
      },
      {
        title:
          "Polish Institute of National Remembrance · The birth of Solidarity",
        url: "https://eng.ipn.gov.pl/en/news/4490,31-August-1980-the-birth-of-quotSolidarityquot.html",
      },
      {
        title:
          "UNESCO Memory of the World · The 21 demands of Gdańsk, August 1980",
        url: "https://www.unesco.org/en/memory-world/twenty-one-demands-gdansk-august-1980-birth-solidarity-trades-union-massive-social-movement",
      },
      {
        title:
          "John Paul II · Address to the Solidarity delegation, January 15, 1981 (Italian)",
        url: "https://www.vatican.va/content/john-paul-ii/it/speeches/1981/january/documents/hf_jp-ii_spe_19810115_solidarnosc.html",
      },
      {
        title:
          "U.S. State Department, Office of the Historian · The fall of communism in Eastern Europe",
        url: "https://history.state.gov/milestones/1989-1992/fall-of-communism",
      },
    ],
    related: ["vatican-cuba"],
  },
];
