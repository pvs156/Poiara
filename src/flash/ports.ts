/**
 * Which USB port to use, in plain words. A board leads to the computer in two ways: through a USB-serial chip (CH343 or
 * CP210x) and through the ESP32-S3's own USB. Some boards have a socket for each; others lead both to one socket, and
 * the browser then lists two ports for one board. The firmware answers on both. No React.
 */
export const PICK_PORT = "If the browser lists two ports for the board, pick the one called USB Single Serial, CH343 or CP210x. The one called USB JTAG/serial debug unit is the same board.";

/** The bot stayed silent. `again` ends the sentence: what to do once it has had a moment. */
export const silentBot = (again: string): string =>
  `Your bot isn't answering yet. Give it a few seconds after plugging it in, then ${again}. If it stays silent, pick the board's other port in the browser's list, or plug the cable into its other USB socket if it has two (try the one marked UART or COM).`;
