import type { CaseReport } from "./case-reports.js";

export const politicsCases: CaseReport[] = [
  {
    id: "watergate-tapes-nixon",
    topics: ["Watergate tapes", "Richard Nixon"],
    title: "The Watergate Tapes",
    category: "World leaders",
    summary:
      "Secret White House recordings became evidence in the investigation of the Watergate cover-up. A Supreme Court order and a revealing conversation preceded Richard Nixon’s resignation.",
    theory:
      "How did Nixon’s own recordings expose the limits of presidential secrecy?",
    sections: [
      {
        heading: "A break-in and a recording system",
        text: "The June 1972 burglary at Democratic National Committee headquarters led investigators toward the White House. In July 1973, Alexander Butterfield disclosed Nixon’s secret recording system to the Senate Watergate Committee, giving investigators a potential record of private presidential conversations.",
        sources: [1, 2],
      },
      {
        heading: "The fight for evidence",
        text: "Nixon asserted executive privilege against a subpoena for recordings needed in a criminal trial. In July 1974, the Supreme Court rejected an absolute privilege and ordered the materials produced for judicial review.",
        sources: [3],
      },
      {
        heading: "The conversation that changed the case",
        text: "A recording of June 23, 1972 showed Nixon discussing use of the CIA to limit the FBI investigation. The record supports an inference of involvement in the cover-up; it does not itself establish that he ordered the original burglary.",
        sources: [2],
      },
      {
        heading: "Resignation and aftermath",
        text: "After the House Judiciary Committee approved articles of impeachment, Nixon resigned effective August 9, 1974. His successor Gerald Ford pardoned him the following month, ending the prospect of federal prosecution without a trial.",
        sources: [1, 4],
      },
    ],
    sources: [
      {
        title: "Watergate chronology, National Archives",
        url: "https://www.archives.gov/education/lessons/watergate-constitution/chronology.html",
      },
      {
        title: "Listening to Nixon, National Archives",
        url: "https://www.archives.gov/publications/prologue/2007/fall/tapes.html",
      },
      {
        title: "United States v. Nixon, Supreme Court opinion",
        url: "https://www.law.cornell.edu/supremecourt/text/418/683",
      },
      {
        title:
          "Articles of Impeachment adopted by the House Judiciary Committee, National Archives",
        url: "https://www.archives.gov/milestone-documents/articles-of-impeachment-against-richard-nixon",
      },
    ],
    related: ["pentagon-papers-nixon"],
  },
  {
    id: "pentagon-papers-nixon",
    topics: ["Pentagon Papers", "Richard Nixon"],
    title: "The Pentagon Papers",
    category: "World leaders",
    summary:
      "The publication of a secret history of US policy in Vietnam prompted Nixon’s administration to seek court orders against newspapers. The Supreme Court refused to sustain the restraints, making the dispute a landmark in press freedom.",
    theory:
      "Why did a history of earlier Vietnam decisions become a test of Nixon’s power to restrain the press?",
    sections: [
      {
        heading: "A secret history surfaces",
        text: "The Pentagon study traced US decision-making in Vietnam through 1968, before Nixon took office. Daniel Ellsberg provided it to The New York Times, which began publishing excerpts on June 13, 1971.",
        sources: [1, 2],
      },
      {
        heading: "The White House response",
        text: "A contemporaneous record captures Nixon being briefed on the disclosures and discussing the handling of his own administration’s papers. The exchange shows concern about confidentiality, though it cannot by itself establish every motive behind the government’s legal strategy.",
        sources: [1],
      },
      {
        heading: "A confrontation in court",
        text: "The government sought to stop publication, arguing that disclosure threatened national security. On June 30, 1971, the Supreme Court allowed publication to continue, holding that the government had not met the heavy burden required for a prior restraint.",
        sources: [3],
      },
      {
        heading: "The record opened",
        text: "The National Archives released the full study in 2011. Its contents illuminate earlier administrations’ choices; the legal fight over publication remains a distinct question about the Nixon administration’s response.",
        sources: [2, 3],
      },
    ],
    sources: [
      {
        title:
          "Contemporaneous Nixon briefing, State Department historical documents",
        url: "https://history.state.gov/historicaldocuments/frus1969-76v02/d154",
      },
      {
        title: "Pentagon Papers, National Archives",
        url: "https://www.archives.gov/research/pentagon-papers",
      },
      {
        title: "New York Times Co. v. United States, Supreme Court opinion",
        url: "https://www.law.cornell.edu/supremecourt/text/403/713",
      },
    ],
    related: ["watergate-tapes-nixon"],
  },
];
