"use client";

import type { RosterEntryView } from "@/lib/roster/adapter";

type DailyDutyBoardProps = {
  dateLabel: string;
  locations: Array<{
    location: string;
    entries: RosterEntryView[];
  }>;
};

export function DailyDutyBoard({
  dateLabel,
  locations,
}: DailyDutyBoardProps) {
  return (
    <div
      className="duty-board"
      role="region"
      aria-label={`Duty display on ${dateLabel}`}
    >
      <div className="duty-board-grid">
        {locations.length === 0 ? (
          <p className="duty-empty">No duty entries for {dateLabel}.</p>
        ) : (
          locations.map((locationGroup) => {
            const headingId = `duty-column-${locationGroup.location}`;
            return (
              <section
                className={`duty-column duty-column--${locationGroup.location
                  .toLowerCase()}`}
                key={locationGroup.location}
                aria-labelledby={headingId}
              >
                <header className="duty-column-header">
                  <span className="duty-column-code" id={headingId}>
                    {locationGroup.location}
                  </span>
                  <span className="duty-column-label">Duty</span>
                </header>

                <ol className="duty-list">
                  {locationGroup.entries.map((entry) => (
                    <li className="duty-official" key={entry.entryId}>
                      <span className="duty-official-name">{entry.name}</span>
                      <span className="duty-official-designation">
                        {entry.designation}
                      </span>
                      <span className="duty-official-duty">{entry.duty}</span>
                      <span className="duty-official-source">
                        [{entry.source}]
                      </span>
                    </li>
                  ))}
                </ol>

                {locationGroup.entries.length === 0 ? (
                  <p className="duty-empty">No officials assigned.</p>
                ) : null}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
