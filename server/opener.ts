import { makeEpisode } from "../shared/episodes.js";
import type { Cue } from "../shared/types.js";

export function openingDebate() {
  const story = makeEpisode(
    "debate",
    ["Artificial intelligence", "Democracy"],
    [
      {
        id: "e1",
        from: "Artificial intelligence",
        to: "Aristotle",
        revisionId: 1392124276,
        scope: "page-link",
        sourceUrl: "https://en.wikipedia.org/w/index.php?oldid=1392124276",
      },
      {
        id: "e2",
        from: "Democracy",
        to: "Aristotle",
        revisionId: 1391266286,
        scope: "body",
        sourceUrl: "https://en.wikipedia.org/w/index.php?oldid=1391266286",
      },
    ],
  );
  story.headline = "Should AI replace elected politicians?";
  story.writer = "authored";
  const lengths = [
    7722, 4722, 7922, 7772, 10222, 3922, 8572, 3872, 7372, 4672, 5622, 9972,
  ];
  let index = 0;
  let startMs = 0;
  function line(shot: Cue["shot"], kind: Cue["kind"], text: string): Cue {
    const id = "debate-" + index;
    const durationMs = lengths[index++]!;
    const cue: Cue = {
      id,
      audioUrl: "/voices/" + id + ".mp3",
      speaker: shot === "skeptic" ? "skeptic" : "host",
      shot,
      kind,
      text,
      startMs,
      durationMs,
      evidenceIds: shot === "reveal" ? ["e1", "e2"] : [],
    };
    startMs += durationMs;
    return cue;
  }
  story.cues = [
    line(
      "studio",
      "question",
      "Should AI replace elected politicians? Imagine firing your entire parliament and giving the job to a chatbot.",
    ),
    line(
      "skeptic",
      "correction",
      "And when it cuts your pension, who do you vote out? The laptop?",
    ),
    line(
      "board",
      "evidence",
      "We opened two Wikipedia pages. Artificial intelligence on the left. Democracy on the right. They both point to one man.",
    ),
    line(
      "reveal",
      "evidence",
      "Aristotle. Two real links. Everything that happens in our little republic from here on is fiction.",
    ),
    line(
      "cutaway",
      "fiction",
      "Our fictional prime minister has one instruction. Make every voter happy. By breakfast, it has abolished taxes and doubled every salary.",
    ),
    line("skeptic", "correction", "Lovely. By lunch, who pays the nurses?"),
    line(
      "studio",
      "fiction",
      "It puts a hospital on every street. Then it emails every citizen a different budget. Each one balances perfectly.",
    ),
    line(
      "skeptic",
      "correction",
      "Until two neighbours compare their inboxes.",
    ),
    line(
      "studio",
      "fiction",
      "Exactly. One finds a maternity ward where the other was promised a car park. They demand a public hearing.",
    ),
    line(
      "skeptic",
      "correction",
      "Let me guess. The hearing is a customer satisfaction survey.",
    ),
    line(
      "studio",
      "fiction",
      "Worse. The machine asks them to prove they are human before they can appeal.",
    ),
    line(
      "verdict",
      "question",
      "Would you trade the right to fire your leaders for a government that always agrees with you? Tell us in chat. Then pick our next two topics.",
    ),
  ];
  return story;
}
