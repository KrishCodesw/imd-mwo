import type { MockBatch } from "@/types/roster";

/**
 * Illustrative batches for the frontend preview only.
 * These are not confirmed MWO batches or staff-batch assignments.
 */
export const MOCK_BATCHES: MockBatch[] = [
  { id: "batch-1", number: "1", label: "Batch 1" },
  { id: "batch-2", number: "2", label: "Batch 2" },
  { id: "batch-3", number: "3", label: "Batch 3" },
];

export const DEFAULT_BATCH_ID = MOCK_BATCHES[0].id;
