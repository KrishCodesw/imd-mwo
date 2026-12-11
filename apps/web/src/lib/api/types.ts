/**
 * API contract types for the MWO Duty Roster Fastify API.
 *
 * These types describe the live API response shape only. They are intentionally
 * separate from presentation types so API data is never mistaken for UI state.
 */

/** Locations confirmed by the API contract. */
export type RosterLocation = "MWO" | "Juhu";

/** A single roster entry as returned by the API. */
export type RosterEntry = {
  id: string;
  staff_id: string;
  name: string;
  designation: string;
  group: string;
  duty: string;
  source: string;
};

/** A day within a monthly roster, grouped by date and location. */
export type RosterDay = {
  date: string;
  location: RosterLocation;
  entries: RosterEntry[];
};

/** The monthly roster response from GET /api/rosters/:month. */
export type MonthlyRoster = {
  month: string;
  days: RosterDay[];
};

/** The API error envelope used for non-2xx responses. */
export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: Array<{
      path: string;
      message: string;
    }>;
  };
};

/** Request body for POST /api/rosters/:month/entries. */
export type CreateRosterEntryRequest = {
  staff_id: string;
  date: string;
  location: RosterLocation;
  duty: string;
};

/** Request body for PATCH /api/rosters/:month/entries/:entryId. */
export type UpdateRosterEntryRequest = {
  duty: string;
  location?: RosterLocation;
};
