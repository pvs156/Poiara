/**
 * The text with each run of blanks as one space, and at most one empty line between lines. Nothing in it changes meaning,
 * and the patterns that read a sentence take seconds on thousands of blanks in a row. Pure.
 */
export const fewBlanks = (text: string): string => text.replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n\n");
