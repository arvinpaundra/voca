import { CircleAlert } from "lucide-react";
import type { DeckSummary, SessionSize } from "@voca/contract";
import { BacklogArt } from "./BacklogArt";
import { backlogDecks } from "./backlog";

const LISTED_DECKS = 5;

const SNOOZE_TIP = "You can snooze a deck from its page.";

const deckLink = (deck: DeckSummary) => (
  <a href={`/app/decks/${deck.slug}`}>
    <b>{deck.title}</b>
  </a>
);

const deckCount = (count: number) => (count === 1 ? "deck" : "decks");

export function BacklogHint({ decks, sessionSize }: { decks: readonly DeckSummary[]; sessionSize: SessionSize }) {
  const behind = [...backlogDecks(decks, sessionSize)].sort((a, b) => b.dueCount - a.dueCount);

  if (behind.length === 0) return null;

  return (
    <div role="note" className="alert alert-info backlog">
      <CircleAlert className="i" aria-hidden="true" />

      <div className="txt">{behind.length === 1 ? <OneDeck deck={behind[0]!} /> : <SeveralDecks behind={behind} />}</div>

      <BacklogArt />
    </div>
  );
}

function OneDeck({ deck }: { deck: DeckSummary }) {
  return (
    <p>
      {deckLink(deck)}
      {` has ${deck.dueCount} words due. ${SNOOZE_TIP}`}
    </p>
  );
}

function SeveralDecks({ behind }: { behind: readonly DeckSummary[] }) {
  const listed = behind.slice(0, LISTED_DECKS);
  const hidden = behind.length - listed.length;

  return (
    <>
      <p>{`${behind.length} ${deckCount(behind.length)} have a lot of words due:`}</p>

      <ul>
        {listed.map((deck) => (
          <li key={deck.slug}>
            {deckLink(deck)}
            {` · ${deck.dueCount} words due`}
          </li>
        ))}
      </ul>

      {hidden > 0 && (
        <p>
          <a href="/app/decks">{`and ${hidden} more ${deckCount(hidden)}`}</a>
        </p>
      )}

      <p>{SNOOZE_TIP}</p>
    </>
  );
}
