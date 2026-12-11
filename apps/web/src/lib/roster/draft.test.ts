import { describe, expect, it } from "vitest";
import type { DraftAction } from "./draft";
import {
  draftDelete,
  removeDraftAction,
  validateDraft,
} from "./draft";
import type { RosterEntryView } from "./adapter";

const createOne: DraftAction = {
  type: "create",
  id: "draft-one",
  staffId: "staff-one",
  date: "2026-12-17",
  location: "MWO",
  duty: "M",
};

const createTwo: DraftAction = {
  type: "create",
  id: "draft-two",
  staffId: "staff-one",
  date: "2026-12-17",
  location: "Juhu",
  duty: "MJ",
};

const updateOne: DraftAction = {
  type: "update",
  entryId: "entry-one",
  duty: "E",
};

const updateTwo: DraftAction = {
  type: "update",
  entryId: "entry-two",
  duty: "N",
};

const entryOne: RosterEntryView = {
  entryId: "entry-one",
  staffId: "staff-one",
  name: "Staff One",
  designation: "Meteorologist-A",
  duty: "M",
  source: "override",
  location: "MWO",
  date: "2026-12-17",
};

describe("roster draft actions", () => {
  it("removes only the selected new entry", () => {
    const state = { actions: [createOne, createTwo, updateOne] };

    expect(removeDraftAction(state, "draft-one").actions).toEqual([
      createTwo,
      updateOne,
    ]);
  });

  it("removes one pending create without creating a delete action", () => {
    const state = { actions: [createOne, createTwo, updateOne] };

    expect(draftDelete(state, "draft-one").actions).toEqual([
      createTwo,
      updateOne,
    ]);
  });

  it("deletes one existing entry and keeps unrelated staged changes", () => {
    const state = {
      actions: [createOne, updateOne, updateTwo] as DraftAction[],
    };

    expect(draftDelete(state, "entry-one").actions).toEqual([
      createOne,
      updateTwo,
      { type: "delete", entryId: "entry-one" },
    ]);
  });

  it("does not apply a one-duty-per-day assumption", () => {
    const state = {
      actions: [
        createOne,
        { ...createTwo, location: "MWO", duty: "N" },
      ] as DraftAction[],
    };

    expect(validateDraft(state, [], [])).toEqual([]);
  });

  it("rejects an exact duplicate draft entry", () => {
    const state = {
      actions: [
        createOne,
        { ...createOne, id: "draft-duplicate" },
      ] as DraftAction[],
    };

    expect(validateDraft(state, [], [])).toHaveLength(1);
  });

  it("rejects a create that duplicates an existing roster entry", () => {
    expect(
      validateDraft({ actions: [createOne] }, [], [entryOne]),
    ).toHaveLength(1);
  });
});
