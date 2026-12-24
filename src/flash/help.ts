/** What to try when the software doesn't go on, in the page and in the build pack. */
export const BOOT_HINT = "Hold BOOT, tap RESET, release BOOT, then retry.";
export const CABLE_HINT = "Try another USB cable — some only charge — and close any other app using the port.";
export const INSTALL_HELP = `${CABLE_HINT} If that doesn't help: ${BOOT_HINT[0].toLowerCase()}${BOOT_HINT.slice(1)}`;
