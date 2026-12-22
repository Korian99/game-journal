import { z } from "zod";

const text = z.string().max(100000);

export const notebookSchema = z.strictObject({ content: text });

/**
 * `previous` is the saved text the draft started from. The save is refused with
 * a 409, and the text saved elsewhere in `details`, when it is no longer that.
 * Only app pages opened before this existed leave it out; those are not checked.
 */
export const notebookSaveSchema = notebookSchema.extend({
  previous: text.optional(),
});

export type NotebookState = z.infer<typeof notebookSchema>;
