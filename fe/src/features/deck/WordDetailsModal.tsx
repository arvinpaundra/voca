import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import type { Word, WordDrillStats } from "@voca/contract";
import { Badge } from "../../components/Badge";
import { Button } from "../../components/Button";
import { Meter } from "../../components/Meter";
import { Modal } from "../../components/Modal";
import { Skeleton } from "../../components/Skeleton";
import { StatStrip } from "../../components/StatStrip";
import { wordStatsQuery } from "../../lib/queries";
import { queryClient } from "../../lib/queryClient";
import { WordText } from "../../components/WordText";
import { wordHref } from "../word/wordHref";
import { MATURITY_LABEL, percent, stability } from "../word/wordFormat";

export interface WordDetailsModalProps {
  // The word shown; null keeps the modal closed.
  word: Word | null;
  termLang: string;
  meaningLang: string;
  // Only on the Learner's own deck: the word's metrics and Full details.
  // A Community preview leaves it out and shows the word's content only.
  own?: {
    deckSlug: string;
  };
  onClose: () => void;
}

type Metrics = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; drills: readonly WordDrillStats[] };

// Everything about one word, over the list it was opened from, so closing it leaves the page where it was.
export function WordDetailsModal({ word, termLang, meaningLang, own, onClose }: WordDetailsModalProps) {
  // Mounts only while a word is open, so every opening starts with its own metrics request.
  if (word === null) return null;

  return (
    <WordDetailsDialog
      key={word.slug}
      word={word}
      termLang={termLang}
      meaningLang={meaningLang}
      own={own}
      onClose={onClose}
    />
  );
}

type WordDetailsDialogProps = Omit<WordDetailsModalProps, "word" | "own"> & {
  word: Word;
  own?: WordDetailsModalProps["own"] | undefined;
};

function WordDetailsDialog({ word, termLang, meaningLang, own, onClose }: WordDetailsDialogProps) {
  const owned = own !== undefined;

  // A preview has no Learner's card for the word, so it makes no request.
  const stats = useQuery({ ...wordStatsQuery(word.slug), enabled: owned }, queryClient);

  let metrics: Metrics = { kind: "loading" };
  if (stats.isError) metrics = { kind: "failed" };
  else if (stats.data !== undefined) metrics = { kind: "ready", drills: stats.data.drills };

  const example = word.example !== null && word.example !== "" ? word.example : null;
  const notes = word.notes !== null && word.notes !== "" ? word.notes : null;

  // The modal is view only: its one action is the word page.
  const footer =
    own === undefined ? undefined : (
      <Button variant="ghost" href={wordHref(own.deckSlug, word.slug)}>
        Full details
      </Button>
    );

  return (
    <Modal
      open
      title={<WordText text={word.term} faceLang={termLang} />}
      titleLang={termLang}
      onClose={onClose}
      footer={footer}
    >
      <div className="grid gap-3">
        {word.reading !== null && (
          <p className="wd-reading" lang={termLang} dir="auto">
            <WordText text={word.reading} faceLang={termLang} />
          </p>
        )}

        <p lang={meaningLang} dir="auto">
          <WordText text={word.meaning} faceLang={termLang} />
        </p>

        {example !== null && (
          <dl className="wd-field">
            <dt className="eyebrow">Example</dt>
            <dd lang={termLang} dir="auto">
              <WordText text={example} faceLang={termLang} />
            </dd>
          </dl>
        )}

        {notes !== null && (
          <dl className="wd-field">
            <dt className="eyebrow">Notes</dt>
            <dd dir="auto">
              <WordText text={notes} faceLang={termLang} />
            </dd>
          </dl>
        )}

        {own !== undefined && (
          <>
            <hr className="stat-rule" />

            <h3 className="h2">Word stats</h3>

            <MetricsPanel metrics={metrics} />
          </>
        )}
      </div>
    </Modal>
  );
}

function MetricsPanel({ metrics }: { metrics: Metrics }) {
  if (metrics.kind === "loading") return <Skeleton label="Loading the word’s metrics" rows={3} className="wstats wstats-load" />;

  if (metrics.kind === "failed") {
    return (
      <p role="alert" className="alert alert-bad">
        The word’s metrics could not be loaded.
      </p>
    );
  }

  return (
    <ul className="wstats">
      {metrics.drills.map((drill) => (
        <DirectionRow key={drill.drill} drill={drill} />
      ))}
    </ul>
  );
}

// One direction's metrics, folded to its label, stage, bar and recall now until opened.
function DirectionRow({ drill }: { drill: WordDrillStats }) {
  const [open, setOpen] = useState(false);
  const studied = drill.reps > 0;
  const mature = drill.maturity === "mature";

  return (
    <li>
      <button type="button" className="wstat" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span className="wstat-name">
          <span>{drill.label}</span>

          <Badge variant={mature ? "navy" : "default"} dot={mature}>
            {MATURITY_LABEL[drill.maturity]}
          </Badge>
        </span>

        <Meter ratio={drill.recallNow} />

        <span className="wstat-pct">{percent(drill.recallNow)}</span>

        <ChevronDown className="i" aria-hidden="true" />
      </button>

      {open && (studied ? <StatStrip stats={directionStats(drill)} className="wstat-kpis" /> : <p className="muted">Not studied yet. It shows here after its first review.</p>)}
    </li>
  );
}

// The five metrics an unfolded direction shows.
const directionStats = (drill: WordDrillStats) => [
  { key: "recall", label: "recall now", value: percent(drill.recallNow) },
  { key: "stability", label: "stability", value: stability(drill.stabilityDays) },
  { key: "lapses", label: "lapses", value: String(drill.lapses) },
  { key: "reviews", label: "reviews", value: String(drill.reps) },
  { key: "accuracy", label: "accuracy", value: percent(drill.accuracy.overall) },
];
