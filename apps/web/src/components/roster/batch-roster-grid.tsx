import { DUTY_LEGEND, dutyClass } from "@/lib/roster/duties";
import type { CalendarDay } from "@/lib/roster/calendar";
import type { MockBatch, MockOfficial, MonthRoster } from "@/types/roster";

type BatchRosterGridProps = {
  batch: MockBatch;
  monthLabel: string;
  officials: MockOfficial[];
  days: CalendarDay[];
  roster: MonthRoster;
};

export function BatchRosterGrid({
  batch,
  monthLabel,
  officials,
  days,
  roster,
}: BatchRosterGridProps) {
  if (officials.length === 0) {
    return (
      <p className="empty-state">
        No officials are available for {batch.label} in {monthLabel}.
      </p>
    );
  }

  return (
    <div className="roster-grid-wrap">
      <div
        className="roster-scroll"
        role="region"
        aria-label={`Monthly duty roster for ${batch.label}, ${monthLabel}`}
        tabIndex={0}
      >
        <table className="roster-table">
          <caption className="sr-only">
            Monthly duty roster for {batch.label}, {monthLabel}
          </caption>
          <thead>
            <tr>
              <th className="official-column" scope="col">
                Official
              </th>
              {days.map((day) => (
                <th
                  className={day.isWeekend ? "date-column is-weekend" : "date-column"}
                  key={day.date}
                  scope="col"
                  title={`${day.weekday}, ${day.day} ${monthLabel}`}
                >
                  <span className="date-number">{day.day}</span>
                  <span className="date-weekday">{day.weekday}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {officials.map((official) => (
              <tr key={official.id}>
                <th className="official-column" scope="row">
                  <span className="official-name">{official.name}</span>
                  <span className="official-designation">
                    {official.designation}
                  </span>
                </th>
                {days.map((day) => {
                  const duty = roster[official.id]?.[day.date];

                  return (
                    <td
                      className={day.isWeekend ? "duty-cell is-weekend" : "duty-cell"}
                      key={`${official.id}-${day.date}`}
                      title={
                        duty
                          ? `${official.name}, ${day.weekday} ${day.day}: ${duty}`
                          : undefined
                      }
                    >
                      {duty ? (
                        <span className={`duty-code ${dutyClass(duty)}`}>
                          {duty}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="duty-legend" aria-label="Duty code key">
        {DUTY_LEGEND.map((item) => (
          <li key={item.code}>
            <span className={`duty-code ${dutyClass(item.code)}`}>
              {item.code}
            </span>
            <span>{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
