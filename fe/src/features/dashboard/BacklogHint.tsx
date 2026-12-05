import type { DeckSummary, SessionSize } from "@voca/contract";
import { backlogDecks } from "./backlog";

const LISTED_DECKS = 5;

const deckLink = (deck: DeckSummary) => <a href={`/app/decks/${deck.slug}`}>{deck.title}</a>;

const deckCount = (count: number) => (count === 1 ? "deck" : "decks");

// One hint above Today that names every deck with a big backlog; nothing when no deck has one.
export function BacklogHint({ decks, sessionSize }: { decks: readonly DeckSummary[]; sessionSize: SessionSize }) {
  const behind = [...backlogDecks(decks, sessionSize)].sort((a, b) => b.dueCount - a.dueCount);

  if (behind.length === 0) return null;

  const [only] = behind;
  const single = behind.length === 1 ? only : undefined;
  const listed = behind.slice(0, LISTED_DECKS);
  const hidden = behind.length - listed.length;

  return (
    <div role="note" className="alert alert-info backlog">
      {single !== undefined ? (
        <p>
          {deckLink(single)}
          {` has ${single.dueCount} words due.`}
        </p>
      ) : (
        <>
          <p>{`${behind.length} ${deckCount(behind.length)} have a lot of words due:`}</p>

          <ul>
            {listed.map((deck) => (
              <li key={deck.slug}>
                {deckLink(deck)}
                {` · ${deck.dueCount} words due`}
              </li>
            ))}

            {hidden > 0 && (
              <li>
                <a href="/app/decks">{`and ${hidden} more ${deckCount(hidden)}`}</a>
              </li>
            )}
          </ul>
        </>
      )}

      <p>You can snooze a deck from its page.</p>
    </div>
  );
}
