import { SHIFT_LABELS } from "@/lib/roster/duties";
import type { DailyDutyGroups, MockBatch, ShiftCode } from "@/types/roster";

type DailyDutyBoardProps = {
  batch: MockBatch;
  dateLabel: string;
  groups: DailyDutyGroups;
};

const SHIFTS: ShiftCode[] = ["M", "E", "N"];

export function DailyDutyBoard({
  batch,
  dateLabel,
  groups,
}: DailyDutyBoardProps) {
  return (
    <div
      className="duty-board"
      role="region"
      aria-label={`Duty display for ${batch.label} on ${dateLabel}`}
    >
      <div className="duty-board-grid">
        {SHIFTS.map((shift) => {
          const officials = groups[shift];
          const headingId = `duty-column-${shift}`;

          return (
            <section
              className={`duty-column duty-column--${shift.toLowerCase()}`}
              key={shift}
              aria-labelledby={headingId}
            >
              <header className="duty-column-header">
                <span className="duty-column-code" id={headingId}>
                  {batch.number}-{shift}
                </span>
                <span className="duty-column-label">{SHIFT_LABELS[shift]}</span>
              </header>

              <ol className="duty-list">
                {officials.map((official) => (
                  <li className="duty-official" key={official.id}>
                    <span className="duty-official-name">{official.name}</span>
                    <span className="duty-official-designation">
                      {official.designation}
                    </span>
                  </li>
                ))}
              </ol>

              {officials.length === 0 ? (
                <p className="duty-empty">No officials assigned.</p>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}
